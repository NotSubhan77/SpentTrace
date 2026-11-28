const http = require("node:http");
const crypto = require("node:crypto");

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";

const GOOGLE_AUTH_SCOPES = [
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

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function successHtml(name, email) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SpendTrace — Signed in with Google</title>
  <style>
    body {
      margin: 0; height: 100vh; display: flex; align-items: center; justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
      background: radial-gradient(circle at 30% 20%, #0b2942 0%, #06131f 55%, #040911 100%);
      color: #f8fafc;
    }
    .card {
      max-width: 430px; padding: 36px 32px; border-radius: 22px; text-align: center;
      background: rgba(11, 22, 36, 0.80);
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
    <div class="badge">SpendTrace Account Ready</div>
    <h1>Welcome, ${escapeHtml(name || email)}</h1>
    <p>Signed in as <strong style="color:#e2e8f0">${escapeHtml(email)}</strong>.<br/>Google Drive cloud backup is linked automatically. You can close this tab now.</p>
  </div>
  <script>setTimeout(() => { try { window.close(); } catch (_) {} }, 2200);</script>
</body>
</html>`;
}

function errorHtml(msg) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/><title>SpendTrace — Sign-In Cancelled</title>
<style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;font-family:-apple-system,Segoe UI,sans-serif;background:#050b14;color:#f8fafc}.card{max-width:420px;padding:30px;border-radius:18px;background:rgba(13,22,36,0.9);border:1px solid rgba(56,189,248,0.25);text-align:center}p{color:#94a3b8;font-size:13.5px}</style>
</head><body><div class="card"><h2>Sign-in not completed</h2><p>${escapeHtml(msg)}</p><p>Close this tab and return to SpendTrace.</p></div></body></html>`;
}

function cancelGoogleLogin() {
  if (typeof activeCancelFn === "function") {
    const fn = activeCancelFn;
    activeCancelFn = null;
    fn();
  }
}

/**
 * Standalone RFC 8252 Loopback Google OAuth 2.0 + PKCE authentication for SpendTrace.
 * Completely independent of any external app — authenticates the user's Google account
 * and links Google Drive backup in a single click.
 */
async function loginWithGoogle({ clientId, clientSecret, shell }) {
  cancelGoogleLogin();

  if (!clientId || !clientId.trim()) {
    throw new Error("SpendTrace Google OAuth is not configured in this build.");
  }

  const { verifier, challenge } = createPkcePair();
  const stateToken = base64Url(crypto.randomBytes(16));

  return new Promise((resolve, reject) => {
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
      finish(reject, new Error("Google sign-in was cancelled."));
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
          res.end(errorHtml(`Google returned: ${errParam}`));
          finish(reject, new Error(`Google sign-in cancelled (${errParam})`));
          return;
        }

        if (!code || returnedState !== stateToken) {
          res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
          res.end(errorHtml("Invalid OAuth state or missing authorization code."));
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
          const detail =
            tokenJson.error_description || tokenJson.error || `HTTP ${tokenResp.status}`;
          res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
          res.end(errorHtml(detail));
          finish(reject, new Error(`Google sign-in failed: ${detail}`));
          return;
        }

        const uResp = await fetch(GOOGLE_USERINFO_URL, {
          headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        });
        const uJson = uResp.ok ? await uResp.json() : {};
        const email = String(uJson.email || "").trim().toLowerCase();
        const name = String(
          uJson.name || (email ? email.split("@")[0] : "SpendTrace User")
        ).trim();
        const avatar = uJson.picture ? String(uJson.picture) : null;
        const id = String(uJson.id || uJson.sub || email || crypto.randomUUID());

        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(successHtml(name, email));

        const expiresInSec = Number(tokenJson.expires_in || 3500);
        finish(resolve, {
          user: {
            id,
            name,
            email,
            avatar,
            provider: "google",
          },
          gdrive: {
            access_token: tokenJson.access_token,
            refresh_token: tokenJson.refresh_token || "",
            expires_at: Date.now() + expiresInSec * 1000,
            email,
          },
        });
      } catch (err) {
        try {
          res.writeHead(500, { "Content-Type": "text/html; charset=utf-8" });
          res.end(errorHtml(String(err)));
        } catch {
          // ignore
        }
        finish(reject, err);
      }
    });

    const timeoutId = setTimeout(() => {
      finish(reject, new Error("Google sign-in timed out. Please try again."));
    }, 180_000);

    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      const redirectUri = `http://127.0.0.1:${port}/oauth2callback`;
      const params = new URLSearchParams({
        client_id: clientId.trim(),
        redirect_uri: redirectUri,
        response_type: "code",
        scope: GOOGLE_AUTH_SCOPES,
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
}

module.exports = {
  loginWithGoogle,
  cancelGoogleLogin,
};
