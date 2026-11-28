const http = require("node:http");
const fs = require("node:fs");
const crypto = require("node:crypto");

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";
const DRIVE_FILES_URL = "https://www.googleapis.com/drive/v3/files";
const DRIVE_UPLOAD_URL =
  "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart";

const SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");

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

function parseGoogleOAuthJson(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const json = JSON.parse(raw);
  const block = json.installed || json.web || json;
  const clientId = String(block.client_id || "").trim();
  const clientSecret = String(block.client_secret || "").trim();
  if (!clientId) {
    throw new Error(
      "Could not find client_id in this JSON file. Download the 'Desktop app' OAuth Client JSON from Google Cloud Console."
    );
  }
  return { clientId, clientSecret };
}

function successHtml(email) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SpendTrace — Google Drive Connected</title>
  <style>
    body {
      margin: 0; height: 100vh; display: flex; align-items: center; justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
      background: #07080a; color: #f8fafc;
    }
    .card {
      max-width: 420px; padding: 32px; border-radius: 18px; text-align: center;
      background: #111318; border: 1px solid rgba(248,250,252,0.16);
      box-shadow: 0 24px 60px rgba(0,0,0,0.45);
    }
    .badge {
      display: inline-block; padding: 5px 12px; border-radius: 999px; font-size: 12px;
      font-weight: 700; background: #f8fafc; color: #090a0d; margin-bottom: 14px;
    }
    h1 { font-size: 20px; margin: 0 0 8px; }
    p { font-size: 13.5px; color: #94a3b8; margin: 0; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">SpendTrace Connected</div>
    <h1>Google Drive is now linked</h1>
    <p>${email ? `Signed in as <strong style="color:#f8fafc">${email}</strong>.<br/>` : ""}You can close this browser tab and return to SpendTrace.</p>
  </div>
</body>
</html>`;
}

function errorHtml(msg) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/><title>SpendTrace — Google Sign-In Cancelled</title>
<style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;font-family:-apple-system,Segoe UI,sans-serif;background:#07080a;color:#f8fafc}.card{max-width:420px;padding:30px;border-radius:16px;background:#111318;border:1px solid rgba(248,250,252,0.16);text-align:center}p{color:#94a3b8;font-size:13.5px}</style>
</head><body><div class="card"><h2>Google Drive connection not completed</h2><p>${msg}</p><p>You can close this tab and try again in SpendTrace.</p></div></body></html>`;
}

/**
 * Native RFC 8252 Loopback OAuth 2.0 + PKCE sign-in flow for Desktop Electron apps.
 * Opens the user's real browser to Google's sign-in consent screen and captures the redirect automatically.
 */
async function connectGoogleDrive({ clientId, clientSecret, shell }) {
  if (!clientId || !clientId.trim()) {
    throw new Error(
      "Direct Google Drive Sign-In isn't enabled in this build yet. Use OneDrive / Google Drive / Dropbox instant folder sync below — it syncs automatically with zero sign-in!"
    );
  }

  const { verifier, challenge } = createPkcePair();
  const stateToken = base64Url(crypto.randomBytes(16));

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      try {
        server.close();
      } catch {
        // ignore
      }
      fn(val);
    };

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
          finish(reject, new Error(`Google Sign-In cancelled (${errParam})`));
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
          const detail = tokenJson.error_description || tokenJson.error || `HTTP ${tokenResp.status}`;
          res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
          res.end(errorHtml(detail));
          finish(reject, new Error(`Google token exchange failed: ${detail}`));
          return;
        }

        let email = "";
        try {
          const uResp = await fetch(GOOGLE_USERINFO_URL, {
            headers: { Authorization: `Bearer ${tokenJson.access_token}` },
          });
          if (uResp.ok) {
            const uJson = await uResp.json();
            email = String(uJson.email || "");
          }
        } catch {
          // email display is optional
        }

        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(successHtml(email));

        const expiresInSec = Number(tokenJson.expires_in || 3500);
        finish(resolve, {
          access_token: tokenJson.access_token,
          refresh_token: tokenJson.refresh_token || "",
          expires_at: Date.now() + expiresInSec * 1000,
          email,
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
      finish(reject, new Error("Google Sign-In timed out after 3 minutes. Please try again."));
    }, 180_000);

    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      const redirectUri = `http://127.0.0.1:${port}/oauth2callback`;
      const params = new URLSearchParams({
        client_id: clientId.trim(),
        redirect_uri: redirectUri,
        response_type: "code",
        scope: SCOPES,
        access_type: "offline",
        prompt: "consent",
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

/**
 * Returns a valid Google Drive access token, automatically refreshing via refresh_token when expired.
 */
async function getValidAccessToken(db, publisherOAuth = null) {
  const accessToken = (db.getPref("gdrive_access_token") || "").trim();
  const refreshToken = (db.getPref("gdrive_refresh_token") || "").trim();
  const expiresAt = Number(db.getPref("gdrive_expires_at") || 0);

  if (!accessToken && !refreshToken) {
    throw new Error("Google Drive is not connected. Click 'Sign in with Google Drive' in Settings.");
  }

  // Still valid for at least 2 minutes
  if (accessToken && expiresAt > Date.now() + 120_000) {
    return accessToken;
  }

  if (!refreshToken) {
    if (accessToken) return accessToken;
    throw new Error("Google Drive session expired. Please reconnect Google Drive.");
  }

  const clientId = (
    (publisherOAuth && publisherOAuth.clientId) ||
    db.getPref("gdrive_client_id") ||
    process.env.SPENDTRACE_GDRIVE_CLIENT_ID ||
    process.env.GOOGLE_OAUTH_CLIENT_ID ||
    ""
  ).trim();
  const clientSecret = (
    (publisherOAuth && publisherOAuth.clientSecret) ||
    db.getPref("gdrive_client_secret") ||
    process.env.SPENDTRACE_GDRIVE_CLIENT_SECRET ||
    process.env.GOOGLE_OAUTH_CLIENT_SECRET ||
    ""
  ).trim();

  if (!clientId) {
    throw new Error("Google OAuth Client ID missing. Reconnect Google Drive in Settings.");
  }

  const form = new URLSearchParams({
    client_id: clientId,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  if (clientSecret) form.set("client_secret", clientSecret);

  const resp = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  const json = await resp.json();
  if (!resp.ok || !json.access_token) {
    throw new Error(
      `Google Drive session refresh failed (${json.error_description || json.error || resp.status}). Please reconnect Google Drive.`
    );
  }

  const nextExpires = Date.now() + Number(json.expires_in || 3500) * 1000;
  db.setPref("gdrive_access_token", json.access_token);
  db.setPref("gdrive_expires_at", String(nextExpires));
  return json.access_token;
}

/** Finds or creates a dedicated "SpendTrace Backups" folder on the user's Google Drive. */
async function ensureSpendTraceFolder(accessToken) {
  const q = encodeURIComponent(
    "name='SpendTrace Backups' and mimeType='application/vnd.google-apps.folder' and trashed=false"
  );
  const searchResp = await fetch(`${DRIVE_FILES_URL}?q=${q}&fields=files(id,name)&pageSize=1`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (searchResp.ok) {
    const data = await searchResp.json();
    if (data.files && data.files[0]?.id) {
      return data.files[0].id;
    }
  }

  const createResp = await fetch(DRIVE_FILES_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: "SpendTrace Backups",
      mimeType: "application/vnd.google-apps.folder",
    }),
  });
  if (!createResp.ok) {
    return null; // fallback to root Drive if folder creation fails
  }
  const created = await createResp.json();
  return created.id || null;
}

/** Uploads a SQLite backup file directly into the "SpendTrace Backups" folder on Google Drive. */
async function uploadBackupToDriveFolder(accessToken, filePath, fileName) {
  const folderId = await ensureSpendTraceFolder(accessToken);
  const fileBuf = fs.readFileSync(filePath);
  const boundary = "spendtrace_boundary_" + Date.now();
  const metadataObj = {
    name: fileName,
    mimeType: "application/x-sqlite3",
    description: "SpendTrace automated SQLite backup",
  };
  if (folderId) {
    metadataObj.parents = [folderId];
  }
  const meta = JSON.stringify(metadataObj);

  const head = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/x-sqlite3\r\n\r\n`,
    "utf8"
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
  const body = Buffer.concat([head, fileBuf, tail]);

  const resp = await fetch(DRIVE_UPLOAD_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Google Drive upload failed (HTTP ${resp.status}): ${errText.slice(0, 160)}`);
  }
  return resp.json();
}

/** Lists the latest SpendTrace SQLite backup in the user's Google Drive "SpendTrace Backups" folder and downloads it to destPath. */
async function downloadLatestBackupFromDrive(accessToken, destPath) {
  const folderId = await ensureSpendTraceFolder(accessToken);
  const query = folderId
    ? `'${folderId}' in parents and trashed=false`
    : "name contains 'spendtrace-backup-' and trashed=false";
  const listUrl = `${DRIVE_FILES_URL}?q=${encodeURIComponent(
    query
  )}&orderBy=modifiedTime desc&fields=files(id,name,modifiedTime,size)&pageSize=1`;

  const listResp = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!listResp.ok) {
    throw new Error(`Could not list Google Drive backups (HTTP ${listResp.status})`);
  }
  const listData = await listResp.json();
  const latest = listData.files && listData.files[0];
  if (!latest || !latest.id) {
    throw new Error("No SpendTrace backup found in your Google Drive yet.");
  }

  const dlResp = await fetch(`${DRIVE_FILES_URL}/${latest.id}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!dlResp.ok) {
    throw new Error(`Failed to download backup from Google Drive (HTTP ${dlResp.status})`);
  }
  const buf = Buffer.from(await dlResp.arrayBuffer());
  fs.writeFileSync(destPath, buf);
  return {
    fileId: latest.id,
    fileName: latest.name,
    modifiedTime: latest.modifiedTime || "",
  };
}

module.exports = {
  connectGoogleDrive,
  getValidAccessToken,
  uploadBackupToDriveFolder,
  downloadLatestBackupFromDrive,
  parseGoogleOAuthJson,
};
