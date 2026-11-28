const http = require("node:http");
const os = require("node:os");
const crypto = require("node:crypto");

const DEFAULT_LAN_PORT = 47821;

function detectLanIp() {
  const ifaces = os.networkInterfaces();
  let fallback = "127.0.0.1";
  for (const [name, entries] of Object.entries(ifaces)) {
    const low = name.toLowerCase();
    if (
      low.includes("vethernet") ||
      low.includes("wsl") ||
      low.includes("docker") ||
      low.includes("vmware") ||
      low.includes("virtualbox") ||
      low.includes("loopback")
    ) {
      continue;
    }
    for (const info of entries || []) {
      if (info.family === "IPv4" && !info.internal) {
        if (info.address.startsWith("192.168.") || info.address.startsWith("10.")) {
          return info.address;
        }
        fallback = info.address;
      }
    }
  }
  return fallback;
}

function readJsonBody(req, maxBytes = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8").trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function mergeVaultIntoDb(db, incoming) {
  if (!incoming || typeof incoming !== "object") return;
  const cur = db.buildStatePayload();

  if (Array.isArray(incoming.categories)) {
    const existingIds = new Set(cur.categories.map((c) => c.id));
    const existingNames = new Set(cur.categories.map((c) => c.name.toLowerCase()));
    for (const c of incoming.categories) {
      if (c && c.id && c.name && !existingIds.has(c.id) && !existingNames.has(c.name.toLowerCase())) {
        try { db.upsertCategory(c); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.accounts)) {
    const existingIds = new Set(cur.accounts.map((a) => a.id));
    for (const a of incoming.accounts) {
      if (a && a.id && a.name && !existingIds.has(a.id)) {
        try { db.upsertAccount(a); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.expenses)) {
    const existingIds = new Set(cur.expenses.map((e) => e.id));
    for (const e of incoming.expenses) {
      if (e && e.id && e.title && !existingIds.has(e.id)) {
        try { db.upsertExpense(e); } catch { /* ignore */ }
      }
    }
  }

  if (incoming.monthly_budgets && typeof incoming.monthly_budgets === "object") {
    for (const [ym, cents] of Object.entries(incoming.monthly_budgets)) {
      if (!(ym in cur.monthly_budgets) && typeof cents === "number" && cents >= 0) {
        try { db.setMonthlyBudget(ym, cents); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.collections)) {
    const existingIds = new Set(cur.collections.map((c) => c.id));
    for (const c of incoming.collections) {
      if (c && c.id && c.name && !existingIds.has(c.id)) {
        try { db.upsertCollection(c); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.collection_items)) {
    const existingIds = new Set(cur.collection_items.map((i) => i.id));
    for (const i of incoming.collection_items) {
      if (i && i.id && i.name && !existingIds.has(i.id)) {
        try { db.upsertCollectionItem(i); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.goals)) {
    const existingIds = new Set(cur.goals.map((g) => g.id));
    for (const g of incoming.goals) {
      if (g && g.id && g.name && !existingIds.has(g.id)) {
        try { db.upsertGoal(g); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.subscriptions)) {
    const existingIds = new Set(cur.subscriptions.map((s) => s.id));
    for (const s of incoming.subscriptions) {
      if (s && s.id && s.name && !existingIds.has(s.id)) {
        try { db.upsertSubscription(s); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.invoices)) {
    const existingIds = new Set(cur.invoices.map((inv) => inv.id));
    for (const inv of incoming.invoices) {
      if (inv && inv.id && !existingIds.has(inv.id)) {
        try { db.upsertInvoice(inv); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.ious)) {
    const existingIds = new Set(cur.ious.map((x) => x.id));
    for (const x of incoming.ious) {
      if (x && x.id && x.person && !existingIds.has(x.id)) {
        try { db.upsertIou(x); } catch { /* ignore */ }
      }
    }
  }
}

class LanSyncServer {
  constructor(db, onStateChanged, getGeminiKey) {
    this.db = db;
    this.onStateChanged = onStateChanged;
    this.getGeminiKey = getGeminiKey;
    this.server = null;
    this.port = DEFAULT_LAN_PORT;
    this.pairCode = this.generateCode();
    this.pairToken = crypto.randomBytes(16).toString("hex");
  }

  generateCode() {
    return String(crypto.randomInt(100000, 999999));
  }

  rotatePairingSession() {
    this.pairCode = this.generateCode();
    this.pairToken = crypto.randomBytes(16).toString("hex");
    return this.getPairInfo();
  }

  getPairInfo() {
    const ip = detectLanIp();
    const deviceName = os.hostname() || "Windows PC";
    const qrPayload = JSON.stringify({
      app: "SpendTrace",
      v: 1,
      host: ip,
      port: this.port,
      code: this.pairCode,
      token: this.pairToken,
      name: deviceName,
    });
    return {
      ip,
      port: this.port,
      code: this.pairCode,
      token: this.pairToken,
      deviceName,
      qrPayload,
      url: `http://${ip}:${this.port}`,
    };
  }

  start() {
    if (this.server) return Promise.resolve(this.getPairInfo());

    return new Promise((resolve) => {
      const server = http.createServer(async (req, res) => {
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-SpendTrace-Token");
        res.setHeader("Content-Type", "application/json; charset=utf-8");

        if (req.method === "OPTIONS") {
          res.writeHead(204);
          res.end();
          return;
        }

        const urlPath = (req.url || "/").split("?")[0];

        try {
          if (req.method === "GET" && urlPath === "/ping") {
            const linkedId = this.db.getPref("linked_phone_id", "");
            res.writeHead(200);
            res.end(
              JSON.stringify({
                ok: true,
                app: "SpendTrace",
                deviceName: os.hostname() || "Windows PC",
                linked: Boolean(linkedId),
              })
            );
            return;
          }

          if (req.method === "GET" && urlPath === "/status") {
            const parsedUrl = new URL(req.url || "/status", "http://localhost");
            const givenToken = String(
              req.headers["x-spendtrace-token"] || parsedUrl.searchParams.get("token") || ""
            ).trim();
            const linkedId = this.db.getPref("linked_phone_id", "");
            const expectedToken = this.db.getPref("linked_phone_token", "");
            const linked = Boolean(linkedId && expectedToken);
            const tokenValid = Boolean(linked && givenToken && givenToken === expectedToken);
            res.writeHead(200);
            res.end(
              JSON.stringify({
                ok: true,
                app: "SpendTrace",
                deviceName: os.hostname() || "Windows PC",
                linked,
                tokenValid,
                lastSync: this.db.getPref("linked_phone_last_sync", ""),
              })
            );
            return;
          }

          if (req.method === "POST" && urlPath === "/pair") {
            const body = await readJsonBody(req);
            const code = String(body.code || "").trim();
            const token = String(body.token || "").trim();
            const validCode = code === this.pairCode;
            const validToken = !token || token === this.pairToken;
            if (!validCode || !validToken) {
              res.writeHead(403);
              res.end(JSON.stringify({ ok: false, error: "Invalid pairing code. Refresh QR on Windows and try again." }));
              return;
            }

            const phoneId = String(body.phoneId || crypto.randomUUID()).trim();
            const phoneName = String(body.phoneName || "Android Phone").trim();
            const sessionToken = crypto.randomBytes(24).toString("hex");
            const nowIso = new Date().toISOString();

            if (body.vault) {
              mergeVaultIntoDb(this.db, body.vault);
            }
            if (body.authUser && body.authUser.email) {
              try {
                this.db.setPref("auth_user_json", JSON.stringify(body.authUser));
              } catch {
                // ignore
              }
            }

            this.db.setPref("linked_phone_id", phoneId);
            this.db.setPref("linked_phone_name", phoneName);
            this.db.setPref("linked_phone_token", sessionToken);
            this.db.setPref("linked_phone_at", nowIso);
            this.db.setPref("linked_phone_last_sync", nowIso);

            // Rotate one-time pair code after successful link
            this.pairCode = this.generateCode();
            this.pairToken = crypto.randomBytes(16).toString("hex");

            const mergedState = this.db.buildStatePayload();
            if (this.onStateChanged) this.onStateChanged(mergedState);

            res.writeHead(200);
            res.end(
              JSON.stringify({
                ok: true,
                sessionToken,
                desktopName: os.hostname() || "Windows PC",
                syncedAt: nowIso,
                mergedState,
                geminiApiKey: this.getGeminiKey ? this.getGeminiKey() : "",
              })
            );
            return;
          }

          if (req.method === "POST" && urlPath === "/sync") {
            const body = await readJsonBody(req);
            const expectedToken = this.db.getPref("linked_phone_token", "");
            const givenToken = String(
              req.headers["x-spendtrace-token"] || body.sessionToken || ""
            ).trim();
            if (!expectedToken || givenToken !== expectedToken) {
              res.writeHead(401);
              res.end(JSON.stringify({ ok: false, error: "Device is not linked. Please re-scan QR on Windows." }));
              return;
            }

            if (body.vault) {
              mergeVaultIntoDb(this.db, body.vault);
            }
            if (body.authUser && body.authUser.email) {
              try {
                this.db.setPref("auth_user_json", JSON.stringify(body.authUser));
              } catch {
                // ignore
              }
            }
            const nowIso = new Date().toISOString();
            this.db.setPref("linked_phone_last_sync", nowIso);
            const mergedState = this.db.buildStatePayload();
            if (this.onStateChanged) this.onStateChanged(mergedState);

            res.writeHead(200);
            res.end(
              JSON.stringify({
                ok: true,
                syncedAt: nowIso,
                mergedState,
                geminiApiKey: this.getGeminiKey ? this.getGeminiKey() : "",
              })
            );
            return;
          }

          if (req.method === "POST" && urlPath === "/unlink") {
            const body = await readJsonBody(req);
            const expectedToken = this.db.getPref("linked_phone_token", "");
            const givenToken = String(
              req.headers["x-spendtrace-token"] || body.sessionToken || ""
            ).trim();
            if (expectedToken && givenToken !== expectedToken) {
              res.writeHead(401);
              res.end(JSON.stringify({ ok: false, error: "Unauthorized unlink request." }));
              return;
            }

            this.db.setPref("linked_phone_id", "");
            this.db.setPref("linked_phone_name", "");
            this.db.setPref("linked_phone_token", "");
            this.db.setPref("linked_phone_at", "");
            this.db.setPref("linked_phone_last_sync", "");
            this.rotatePairingSession();

            const nextState = this.db.buildStatePayload();
            if (this.onStateChanged) this.onStateChanged(nextState);

            res.writeHead(200);
            res.end(JSON.stringify({ ok: true, unlinked: true }));
            return;
          }

          res.writeHead(404);
          res.end(JSON.stringify({ ok: false, error: "Not found" }));
        } catch (err) {
          res.writeHead(500);
          res.end(JSON.stringify({ ok: false, error: err.message || String(err) }));
        }
      });

      server.on("error", () => {
        // Fallback to any free port if 47821 is busy
        server.listen(0, "0.0.0.0", () => {
          const addr = server.address();
          this.port = addr && typeof addr === "object" ? addr.port : DEFAULT_LAN_PORT;
          this.server = server;
          resolve(this.getPairInfo());
        });
      });

      server.listen(DEFAULT_LAN_PORT, "0.0.0.0", () => {
        this.port = DEFAULT_LAN_PORT;
        this.server = server;
        resolve(this.getPairInfo());
      });
    });
  }

  stop() {
    if (this.server) {
      try { this.server.close(); } catch { /* ignore */ }
      this.server = null;
    }
  }
}

module.exports = { LanSyncServer, detectLanIp };
