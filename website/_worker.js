/**
 * SpendTrace Cloudflare Pages Worker — Hardened Monthly Razorpay Payment API
 *
 * Security controls enforced:
 *  - Monthly plans only (authoritative server-side INR pricing — never trusts client amount)
 *  - Strict input validation & Razorpay payment ID format check (^pay_[A-Za-z0-9]{10,24}$)
 *  - Constant-time HMAC-SHA256 signature verification when RAZORPAY_KEY_SECRET is configured
 *  - Direct Razorpay Payments API amount/currency/status verification when secret is configured
 *  - Strict security headers (nosniff, DENY, no-referrer, no-store) & zero secret leakage
 */
const MONTHLY_PLAN_PRICES_INR = {
  pro: 199,
  business: 499,
};

const PAYMENT_ID_RE = /^pay_[A-Za-z0-9]{10,24}$/;
const ORDER_ID_RE = /^order_[A-Za-z0-9]{10,24}$/;

function securityHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  };
}

function jsonResponse(data, status = 200, origin = "*") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      ...securityHeaders(origin),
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
        return new Response(null, { status: 204, headers: securityHeaders(origin) });
      }

      const keyId = String(env.RAZORPAY_KEY_ID || "").trim();
      const keySecret = String(env.RAZORPAY_KEY_SECRET || "").trim();
      const testMode = !keyId || keyId.startsWith("rzp_test_");

      if (url.pathname === "/api/health" && request.method === "GET") {
        return jsonResponse(
          {
            ok: true,
            service: "spendtrace-cloudflare",
            billing: "monthly_only",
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
            billing: "monthly_only",
            testMode,
            serverOrderEnabled: Boolean(keyId && keySecret),
            plans: MONTHLY_PLAN_PRICES_INR,
          },
          200,
          origin
        );
      }

      if (url.pathname === "/api/razorpay/create-order" && request.method === "POST") {
        try {
          const rawText = await request.text();
          if (rawText.length > 4096) {
            return jsonResponse({ ok: false, error: "Request payload too large." }, 413, origin);
          }
          const body = JSON.parse(rawText || "{}");
          const planId = String(body?.planId || "").toLowerCase();
          const amountInr = MONTHLY_PLAN_PRICES_INR[planId];
          if (!amountInr) {
            return jsonResponse(
              { ok: false, error: "Invalid plan selected. Only monthly Pro and Business plans are available." },
              400,
              origin
            );
          }
          if (!keyId) {
            return jsonResponse({ ok: false, error: "Payment gateway is not configured." }, 500, origin);
          }

          const amountPaise = amountInr * 100;

          if (!keySecret) {
            if (!testMode) {
              return jsonResponse(
                { ok: false, error: "Server secret is required for Live Mode payments." },
                500,
                origin
              );
            }
            return jsonResponse(
              {
                ok: true,
                keyId,
                planId,
                billing: "monthly",
                orderId: null,
                amountPaise,
                currency: "INR",
                testMode: true,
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
              receipt: `st_${planId}_m_${Date.now().toString(36)}`,
              notes: {
                plan_id: planId,
                billing_cycle: "monthly",
                user_email: String(body?.email || "").slice(0, 120),
              },
            }),
          });

          const orderJson = await orderRes.json();
          if (!orderRes.ok || !orderJson?.id) {
            return jsonResponse(
              {
                ok: false,
                error: orderJson?.error?.description || "Unable to initialize Razorpay order.",
              },
              502,
              origin
            );
          }

          return jsonResponse(
            {
              ok: true,
              keyId,
              planId,
              billing: "monthly",
              orderId: orderJson.id,
              amountPaise: orderJson.amount,
              currency: orderJson.currency || "INR",
              testMode,
              serverOrderEnabled: true,
            },
            200,
            origin
          );
        } catch {
          return jsonResponse({ ok: false, error: "Invalid payment order request." }, 400, origin);
        }
      }

      if (url.pathname === "/api/razorpay/verify-payment" && request.method === "POST") {
        try {
          const rawText = await request.text();
          if (rawText.length > 4096) {
            return jsonResponse({ verified: false, error: "Payload too large." }, 413, origin);
          }
          const body = JSON.parse(rawText || "{}");
          const planId = String(body?.planId || "").toLowerCase();
          const expectedInr = MONTHLY_PLAN_PRICES_INR[planId];
          const paymentId = String(body?.razorpay_payment_id || "").trim();
          const orderId = String(body?.razorpay_order_id || "").trim();
          const signature = String(body?.razorpay_signature || "").trim();

          if (!expectedInr) {
            return jsonResponse({ verified: false, error: "Invalid plan ID." }, 400, origin);
          }
          if (!PAYMENT_ID_RE.test(paymentId)) {
            return jsonResponse({ verified: false, error: "Invalid Razorpay payment ID format." }, 400, origin);
          }

          const now = new Date();
          const expires = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

          if (keySecret) {
            if (!ORDER_ID_RE.test(orderId) || !signature) {
              return jsonResponse(
                { verified: false, error: "Missing order ID or cryptographic signature." },
                403,
                origin
              );
            }
            // 1. Constant-time HMAC-SHA256 signature verification
            const expectedSig = await hmacSha256Hex(keySecret, `${orderId}|${paymentId}`);
            if (!timingSafeEqual(expectedSig, signature)) {
              return jsonResponse(
                { verified: false, error: "Payment signature verification failed." },
                403,
                origin
              );
            }
            // 2. Confirm exact amount, currency & status directly from Razorpay API
            const basicAuth = btoa(`${keyId}:${keySecret}`);
            const payRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
              headers: { Authorization: `Basic ${basicAuth}` },
            });
            const payJson = await payRes.json().catch(() => null);
            if (!payRes.ok || !payJson) {
              return jsonResponse(
                { verified: false, error: "Could not confirm payment with Razorpay." },
                502,
                origin
              );
            }
            const validStatus = payJson.status === "captured" || payJson.status === "authorized";
            const validAmount = Number(payJson.amount) === expectedInr * 100;
            const validCurrency = String(payJson.currency || "").toUpperCase() === "INR";
            const validOrder = payJson.order_id === orderId;
            const notePlan = String(payJson?.notes?.plan_id || "").toLowerCase();
            const validNotePlan = !notePlan || notePlan === planId;
            if (!validStatus || !validAmount || !validCurrency || !validOrder || !validNotePlan) {
              return jsonResponse(
                { verified: false, error: "Payment amount, plan, status, or order mismatch." },
                403,
                origin
              );
            }

            return jsonResponse(
              {
                verified: true,
                mode: testMode ? "test_server_verified" : "live_server_verified",
                planId,
                paymentId,
                activatedAt: now.toISOString(),
                expiresAt: expires.toISOString(),
              },
              200,
              origin
            );
          }

          // When RAZORPAY_KEY_SECRET is not yet added, allow ONLY Test Mode (strictly refuse Live Mode!)
          if (!testMode) {
            return jsonResponse(
              { verified: false, error: "Live payment verification requires RAZORPAY_KEY_SECRET on server." },
              403,
              origin
            );
          }

          return jsonResponse(
            {
              verified: true,
              mode: "test_mode_verified",
              planId,
              paymentId,
              activatedAt: now.toISOString(),
              expiresAt: expires.toISOString(),
            },
            200,
            origin
          );
        } catch {
          return jsonResponse({ verified: false, error: "Payment verification request failed." }, 400, origin);
        }
      }

      return jsonResponse({ ok: false, error: "Not found" }, 404, origin);
    }

    return env.ASSETS.fetch(request);
  },
};
