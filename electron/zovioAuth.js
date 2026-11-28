const crypto = require("node:crypto");

const ZOVIO_BASE_URL = "https://zovio.up.railway.app";

let activeCancelFn = null;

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
    avatar: raw?.avatar ? String(raw.avatar) : null,
  };
}

/**
 * Direct Email/Username + Password login against Zovio's live backend (PBKDF2 310k SHA-256).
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
    throw new Error(
      "No Zovio account found for that email or username. Use 'Continue with Zovio' in your browser to sign in with Google."
    );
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

function cancelZovioBrowserLogin() {
  if (typeof activeCancelFn === "function") {
    const fn = activeCancelFn;
    activeCancelFn = null;
    fn();
  }
}

/**
 * Browser SSO login through Zovio's hosted Firebase/Google desktop-auth page.
 * Opens https://zovio.up.railway.app/desktop-auth?session=<sid>&action=login
 * and polls /api/auth/desktop-session until the user completes sign-in.
 */
async function loginWithZovioBrowser(shell) {
  cancelZovioBrowserLogin();

  const sessionId = `spendtrace_${crypto.randomBytes(16).toString("hex")}`;
  const authUrl = `${ZOVIO_BASE_URL}/desktop-auth?session=${encodeURIComponent(
    sessionId
  )}&action=login`;

  await shell.openExternal(authUrl);

  const authData = await new Promise((resolve, reject) => {
    let settled = false;
    const deadline = Date.now() + 180_000;

    const cleanup = () => {
      if (timer) clearInterval(timer);
      if (activeCancelFn === cancelHandler) activeCancelFn = null;
    };

    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn(val);
    };

    const cancelHandler = () => {
      finish(reject, new Error("Zovio sign-in cancelled."));
    };
    activeCancelFn = cancelHandler;

    const pollOnce = async () => {
      if (settled) return;
      if (Date.now() > deadline) {
        finish(reject, new Error("Zovio sign-in timed out. Please try again."));
        return;
      }
      try {
        const resp = await fetch(
          `${ZOVIO_BASE_URL}/api/auth/desktop-session?session=${encodeURIComponent(sessionId)}`,
          { headers: { "User-Agent": "SpendTrace-Desktop" } }
        );
        if (!resp.ok) return;
        const json = await resp.json().catch(() => null);
        if (json && json.ready && json.authData) {
          finish(resolve, json.authData);
        }
      } catch {
        // transient network blip — keep polling until deadline
      }
    };

    const timer = setInterval(pollOnce, 1200);
  });

  // Exchange Firebase identity for the canonical Zovio account profile & session token
  try {
    const fbResp = await fetch(`${ZOVIO_BASE_URL}/api/auth/google/firebase`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "SpendTrace-Desktop",
      },
      body: JSON.stringify({
        email: authData.email,
        name: authData.name,
        avatar: authData.avatar || null,
        firebaseUid: authData.uid || null,
        idToken: authData.token || null,
      }),
    });
    const fbJson = await fbResp.json().catch(() => null);
    if (fbResp.ok && fbJson && fbJson.user) {
      return {
        token: String(fbJson.token || authData.token || ""),
        user: normalizeZovioUser(
          { ...fbJson.user, avatar: fbJson.user.avatar || authData.avatar || null },
          authData.email
        ),
      };
    }
  } catch {
    // Fallback cleanly to the verified Firebase authData if Zovio DB is temporarily busy
  }

  return {
    token: String(authData.token || ""),
    user: normalizeZovioUser(authData, authData.email),
  };
}

module.exports = {
  ZOVIO_BASE_URL,
  deriveZovioAuthKey,
  loginWithZovioEmail,
  loginWithZovioBrowser,
  cancelZovioBrowserLogin,
};
