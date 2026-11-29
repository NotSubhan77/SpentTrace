const PLAN_PRICES_INR = {
  pro: { monthly: 199, yearly: 1999 },
  business: { monthly: 499, yearly: 4999 },
};

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin",
  };
}

function jsonResponse(data, status = 200, origin = "*") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders(origin),
    },
  });
}

async function hmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "*";

    if (url.pathname.startsWith("/api/")) {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders(origin) });
      }

      const keyId = String(env.RAZORPAY_KEY_ID || "").trim();
      const keySecret = String(env.RAZORPAY_KEY_SECRET || "").trim();
      const testMode = !keyId || keyId.startsWith("rzp_test_");

      if (url.pathname === "/api/health" && request.method === "GET") {
        return jsonResponse(
          {
            ok: true,
            service: "spendtrace-cloudflare",
            razorpayConfigured: Boolean(keyId),
            serverOrderEnabled: Boolean(keyId && keySecret),
            testMode,
          },
          200,
          origin
        );
      }

      if (url.pathname === "/api/razorpay/config" && request.method === "GET") {
        return jsonResponse(
          {
            keyId,
            testMode,
            serverOrderEnabled: Boolean(keyId && keySecret),
          },
          200,
          origin
        );
      }

      if (url.pathname === "/api/razorpay/create-order" && request.method === "POST") {
        try {
          const body = await request.json();
          const planId = String(body?.planId || "").toLowerCase();
          const billingCycle = body?.billingCycle === "yearly" ? "yearly" : "monthly";
          const planPricing = PLAN_PRICES_INR[planId];
          if (!planPricing) {
            return jsonResponse({ ok: false, error: "Invalid plan selected." }, 400, origin);
          }
          if (!keyId) {
            return jsonResponse({ ok: false, error: "RAZORPAY_KEY_ID not configured." }, 500, origin);
          }

          const amountInr = planPricing[billingCycle];
          const amountPaise = amountInr * 100;

          if (!keySecret) {
            // Test Key ID configured without server secret yet — allow immediate Test Mode Checkout
            return jsonResponse(
              {
                ok: true,
                keyId,
                orderId: null,
                amountPaise,
                currency: "INR",
                testMode,
                serverOrderEnabled: false,
              },
              200,
              origin
            );
          }

          const basicAuth = btoa(`${keyId}:${keySecret}`);
          const orderRes = await fetch("https://api.razorpay.com/v1/orders", {
            method: "POST",
            headers: {
              Authorization: `Basic ${basicAuth}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              amount: amountPaise,
              currency: "INR",
              receipt: `st_${planId}_${Date.now().toString(36)}`,
              notes: {
                plan_id: planId,
                billing_cycle: billingCycle,
                user_email: String(body?.email || "").slice(0, 120),
              },
            }),
          });

          const orderJson = await orderRes.json();
          if (!orderRes.ok || !orderJson?.id) {
            return jsonResponse(
              {
                ok: false,
                error: orderJson?.error?.description || "Failed to create Razorpay order.",
              },
              502,
              origin
            );
          }

          return jsonResponse(
            {
              ok: true,
              keyId,
              orderId: orderJson.id,
              amountPaise: orderJson.amount,
              currency: orderJson.currency || "INR",
              testMode,
              serverOrderEnabled: true,
            },
            200,
            origin
          );
        } catch (err) {
          return jsonResponse(
            { ok: false, error: err instanceof Error ? err.message : "Order creation error." },
            400,
            origin
          );
        }
      }

      if (url.pathname === "/api/razorpay/verify-payment" && request.method === "POST") {
        try {
          const body = await request.json();
          const paymentId = String(body?.razorpay_payment_id || "").trim();
          const orderId = String(body?.razorpay_order_id || "").trim();
          const signature = String(body?.razorpay_signature || "").trim();

          if (!paymentId) {
            return jsonResponse({ verified: false, error: "Missing payment ID." }, 400, origin);
          }

          if (keySecret && orderId && signature) {
            const expected = await hmacSha256Hex(keySecret, `${orderId}|${paymentId}`);
            const valid = timingSafeEqual(expected, signature);
            if (!valid) {
              return jsonResponse(
                { verified: false, error: "Invalid Razorpay payment signature." },
                403,
                origin
              );
            }
            return jsonResponse(
              { verified: true, mode: testMode ? "test_verified" : "live_verified", paymentId },
              200,
              origin
            );
          }

          if (testMode && paymentId.startsWith("pay_")) {
            return jsonResponse(
              { verified: true, mode: "test_client", paymentId },
              200,
              origin
            );
          }

          return jsonResponse(
            { verified: false, error: "Server secret required for Live payment verification." },
            403,
            origin
          );
        } catch (err) {
          return jsonResponse(
            { verified: false, error: err instanceof Error ? err.message : "Verification error." },
            400,
            origin
          );
        }
      }

      return jsonResponse({ ok: false, error: "Not found" }, 404, origin);
    }

    return env.ASSETS.fetch(request);
  },
};
