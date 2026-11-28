const http = require("node:http");
const crypto = require("node:crypto");

const ZOVIO_BASE_URL = "https://zovio.up.railway.app";
const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";

const ZOVIO_SSO_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/drive.file",
].join(" ");

let activeCancelFn = null;

function base64Url(buf) {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function createPkcePair() {
  const verifier = base64Url(crypto.randomBytes(32));
  const challenge = base64Url(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

function deriveZovioAuthKey(password, saltB64) {
  const saltBuf = Buffer.from(String(saltB64 || ""), "base64");
  const derived = crypto.pbkdf2Sync(String(password), saltBuf, 310000, 64, "sha256");
  return derived.subarray(0, 32).toString("hex");
}

function normalizeZovioUser(raw, fallbackIdent = "") {
  const email = String(raw?.email || fallbackIdent || "").trim().toLowerCase();
  const fallbackName = email.includes("@") ? email.split("@")[0] : email || "Zovio User";
  return {
    id: String(raw?.id || raw?.uid || email || crypto.randomUUID()),
    name: String(raw?.name || raw?.displayName || fallbackName).trim(),
    username: String(raw?.username || fallbackName).trim(),
    email,
    avatar: raw?.avatar || raw?.picture ? String(raw.avatar || raw.picture) : null,
  };
}

function spendTraceSuccessHtml(name, email) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SpendTrace — Signed in with Zovio</title>
  <style>
    body {
      margin: 0; height: 100vh; display: flex; align-items: center; justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
      background: radial-gradient(circle at 30% 20%, #0b2942 0%, #06131f 55%, #040911 100%);
      color: #f8fafc;
    }
    .card {
      max-width: 430px; padding: 36px 32px; border-radius: 22px; text-align: center;
      background: rgba(11, 22, 36, 0.78);
      border: 1px solid rgba(56, 189, 248, 0.28);
      box-shadow: 0 24px 64px rgba(0,0,0,0.55);
      backdrop-filter: blur(20px);
    }
    .badge {
      display: inline-block; padding: 6px 14px; border-radius: 999px; font-size: 12px;
      font-weight: 700;
      background: linear-gradient(135deg, #2563eb 0%, #0ea5e9 52%, #10b981 100%);
      color: #ffffff; margin-bottom: 16px;
    }
    h1 { font-size: 21px; margin: 0 0 10px; letter-spacing: -0.02em; }
    p { font-size: 13.5px; color: #94a3b8; margin: 0; line-height: 1.55; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">SpendTrace &times; Zovio</div>
    <h1>Signed in as ${name || email}</h1>
    <p>Your Zovio account${email ? ` (<strong style="color:#e2e8f0">${email}</strong>)` : ""} and Google Drive backup are ready in SpendTrace.<br/>You can close this browser tab now.</p>
  </div>
  <script>setTimeout(() => { try { window.close(); } catch (_) {} }, 2500);</script>
</body>
</html>`;
}

function spendTraceErrorHtml(msg) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/><title>SpendTrace — Sign-In Cancelled</title>
<style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;font-family:-apple-system,Segoe UI,sans-serif;background:#050b14;color:#f8fafc}.card{max-width:420px;padding:30px;border-radius:18px;background:rgba(13,22,36,0.9);border:1px solid rgba(56,189,248,0.25);text-align:center}p{color:#94a3b8;font-size:13.5px}</style>
</head><body><div class="card"><h2>Sign-in not completed</h2><p>${msg}</p><p>Close this tab and return to SpendTrace.</p></div></body></html>`;
}

function cancelZovioBrowserLogin() {
  if (typeof activeCancelFn === "function") {
    const fn = activeCancelFn;
    activeCancelFn = null;
    fn();
  }
}

/**
 * Native SpendTrace Loopback SSO for "Sign in with Zovio":
 * - Runs SpendTrace's OWN localhost callback server (NEVER triggers zovio:// or opens Zovio Desktop!)
 * - Authenticates the user via Google OAuth (also granting drive.file for 1-click Google Drive backup)
 * - Resolves their real Zovio account profile (name, @username, avatar, token) from zovio.up.railway.app
 */
async function loginWithZovioBrowser({ clientId, clientSecret, shell }) {
  cancelZovioBrowserLogin();

  if (!clientId || !clientId.trim()) {
    throw new Error("SpendTrace OAuth client is not configured in this build.");
  }

  const { verifier, challenge } = createPkcePair();
  const stateToken = base64Url(crypto.randomBytes(16));

  const oauthResult = await new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      if (activeCancelFn === cancelHandler) activeCancelFn = null;
      try {
        server.close();
      } catch {
        // ignore
      }
      fn(val);
    };

    const cancelHandler = () => {
      finish(reject, new Error("Sign in with Zovio was cancelled."));
    };
    activeCancelFn = cancelHandler;

    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
        if (reqUrl.pathname !== "/oauth2callback") {
          res.writeHead(404);
          res.end("Not found");
          return;
        }

        const errParam = reqUrl.searchParams.get("error");
        const code = reqUrl.searchParams.get("code");
        const returnedState = reqUrl.searchParams.get("state");

        if (errParam) {
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(spendTraceErrorHtml(`Sign-in cancelled (${errParam})`));
          finish(reject, new Error(`Sign-in cancelled (${errParam})`));
          return;
        }

        if (!code || returnedState !== stateToken) {
          res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
          res.end(spendTraceErrorHtml("Invalid OAuth state or missing authorization code."));
          finish(reject, new Error("Invalid OAuth callback state."));
          return;
        }

        const port = server.address().port;
        const redirectUri = `http://127.0.0.1:${port}/oauth2callback`;

        const form = new URLSearchParams({
          code,
          client_id: clientId.trim(),
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
          code_verifier: verifier,
        });
        if (clientSecret && clientSecret.trim()) {
          form.set("client_secret", clientSecret.trim());
        }

        const tokenResp = await fetch(GOOGLE_TOKEN_URL, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: form.toString(),
        });
        const tokenJson = await tokenResp.json();
        if (!tokenResp.ok || !tokenJson.access_token) {
          const detail = tokenJson.error_description || tokenJson.error || `HTTP ${tokenResp.status}`;
          res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
          res.end(spendTraceErrorHtml(detail));
          finish(reject, new Error(`Sign-in token exchange failed: ${detail}`));
          return;
        }

        const uResp = await fetch(GOOGLE_USERINFO_URL, {
          headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        });
        const uJson = uResp.ok ? await uResp.json() : {};
        const email = String(uJson.email || "").trim().toLowerCase();
        const name = String(uJson.name || (email ? email.split("@")[0] : "Zovio User")).trim();
        const avatar = uJson.picture ? String(uJson.picture) : null;
        const sub = String(uJson.id || uJson.sub || "");

        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(spendTraceSuccessHtml(name, email));

        const expiresInSec = Number(tokenJson.expires_in || 3500);
        finish(resolve, {
          email,
          name,
          avatar,
          sub,
          idToken: tokenJson.id_token || "",
          access_token: tokenJson.access_token,
          refresh_token: tokenJson.refresh_token || "",
          expires_at: Date.now() + expiresInSec * 1000,
        });
      } catch (err) {
        try {
          res.writeHead(500, { "Content-Type": "text/html; charset=utf-8" });
          res.end(spendTraceErrorHtml(String(err)));
        } catch {
          // ignore
        }
        finish(reject, err);
      }
    });

    const timeoutId = setTimeout(() => {
      finish(reject, new Error("Sign in with Zovio timed out. Please try again."));
    }, 180_000);

    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      const redirectUri = `http://127.0.0.1:${port}/oauth2callback`;
      const params = new URLSearchParams({
        client_id: clientId.trim(),
        redirect_uri: redirectUri,
        response_type: "code",
        scope: ZOVIO_SSO_SCOPES,
        access_type: "offline",
        prompt: "select_account consent",
        state: stateToken,
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      const authUrl = `${GOOGLE_AUTH_URL}?${params.toString()}`;
      shell.openExternal(authUrl).catch((err) => finish(reject, err));
    });

    server.on("error", (err) => finish(reject, err));
  });

  // Resolve their canonical Zovio account profile from Zovio's live backend
  let zovioToken = "";
  let zovioUser = normalizeZovioUser(
    {
      id: oauthResult.sub || oauthResult.email,
      name: oauthResult.name,
      email: oauthResult.email,
      avatar: oauthResult.avatar,
    },
    oauthResult.email
  );

  if (oauthResult.email) {
    try {
      const fbResp = await fetch(`${ZOVIO_BASE_URL}/api/auth/google/firebase`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "SpendTrace-Desktop",
        },
        body: JSON.stringify({
          email: oauthResult.email,
          name: oauthResult.name,
          avatar: oauthResult.avatar || null,
          firebaseUid: oauthResult.sub || null,
          idToken: oauthResult.idToken || null,
        }),
      });
      const fbJson = await fbResp.json().catch(() => null);
      if (fbResp.ok && fbJson && fbJson.user) {
        zovioToken = String(fbJson.token || "");
        zovioUser = normalizeZovioUser(
          { ...fbJson.user, avatar: fbJson.user.avatar || oauthResult.avatar || null },
          oauthResult.email
        );
      }
    } catch {
      // Offline/quota fallback cleanly keeps the authenticated Google identity
    }
  }

  return {
    token: zovioToken,
    user: zovioUser,
    gdrive: {
      access_token: oauthResult.access_token,
      refresh_token: oauthResult.refresh_token,
      expires_at: oauthResult.expires_at,
      email: oauthResult.email,
    },
  };
}

/**
 * Direct Email/Username + Password login against Zovio's live backend (kept for compatibility).
 */
async function loginWithZovioEmail(emailOrUser, password) {
  const cleanIdent = String(emailOrUser || "").trim().toLowerCase();
  const rawPass = String(password || "");
  if (!cleanIdent) throw new Error("Enter your Zovio email or username.");
  if (!rawPass) throw new Error("Enter your Zovio password.");

  const saltResp = await fetch(
    `${ZOVIO_BASE_URL}/api/auth/salt?email=${encodeURIComponent(cleanIdent)}`,
    { headers: { "User-Agent": "SpendTrace-Desktop" } }
  );
  const saltData = await saltResp.json().catch(() => ({}));
  if (!saltResp.ok) {
    throw new Error(saltData.error || `Could not reach Zovio server (HTTP ${saltResp.status}).`);
  }
  if (!saltData.exists || !saltData.kdfSalt) {
    throw new Error("No Zovio account found for that email or username.");
  }

  const authKey = deriveZovioAuthKey(rawPass, saltData.kdfSalt);
  const loginResp = await fetch(`${ZOVIO_BASE_URL}/api/auth/login-email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "SpendTrace-Desktop",
    },
    body: JSON.stringify({ emailOrUser: cleanIdent, authKey }),
  });
  const loginData = await loginResp.json().catch(() => ({}));
  if (!loginResp.ok || !loginData.user) {
    throw new Error(loginData.error || `Zovio sign-in failed (HTTP ${loginResp.status}).`);
  }

  return {
    token: String(loginData.token || ""),
    user: normalizeZovioUser(loginData.user, cleanIdent),
  };
}

module.exports = {
  ZOVIO_BASE_URL,
  deriveZovioAuthKey,
  loginWithZovioEmail,
  loginWithZovioBrowser,
  cancelZovioBrowserLogin,
};
