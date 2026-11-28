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

function readJsonBody(req, maxBytes = 16 * 1024 * 1024) {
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
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

/**
 * Deterministic canonical vault hash (100% identical to lib/mobileBridge.ts computeVaultHash).
 * Captures every create, edit, delete, and preference change on both Windows & Android.
 */
function computeVaultHash(s) {
  const sortById = (arr) =>
    (Array.isArray(arr) ? [...arr] : [])
      .filter((x) => x && x.id)
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));

  const sortMap = (obj) => {
    const out = {};
    if (obj && typeof obj === "object") {
      for (const k of Object.keys(obj).sort()) out[k] = Number(obj[k] || 0);
    }
    return out;
  };

  const canonical = {
    currency: s.currency || "₹",
    default_monthly_budget: Number(s.default_monthly_budget || 0),
    tax_rate_pct: Number(s.tax_rate_pct || 0),
    business_profile: {
      name: s.business_profile?.name || "",
      email: s.business_profile?.email || "",
      tax_id: s.business_profile?.tax_id || "",
      address: s.business_profile?.address || "",
    },
    categories: sortById(s.categories).map((c) => ({
      id: c.id,
      name: c.name || "",
      color: c.color || "",
      monthly_limit: c.monthly_limit ?? null,
    })),
    accounts: sortById(s.accounts).map((a) => ({
      id: a.id,
      name: a.name || "",
      account_type: a.account_type || "Bank",
      opening_balance: Number(a.opening_balance || 0),
      notes: a.notes || "",
    })),
    expenses: sortById(s.expenses).map((e) => ({
      id: e.id,
      title: e.title || "",
      category_id: e.category_id || "",
      amount: Number(e.amount || 0),
      date: Number(e.date || 0),
      notes: e.notes || "",
      linked_item_id: e.linked_item_id ?? null,
      tax_deductible: Boolean(e.tax_deductible),
      account_id: e.account_id || "",
      project: e.project || "",
      reimbursable: Boolean(e.reimbursable),
    })),
    monthly_budgets: sortMap(s.monthly_budgets),
    collections: sortById(s.collections).map((c) => ({
      id: c.id,
      name: c.name || "",
      description: c.description || "",
      color: c.color || "",
      default_category_id: c.default_category_id || "",
      default_monthly_budget: Number(c.default_monthly_budget || 0),
      sector: c.sector || "General",
      wishlist_label: c.wishlist_label || "Wishlist",
      owned_label: c.owned_label || "Owned",
      status_options: Array.isArray(c.status_options) ? c.status_options : [],
    })),
    collection_items: sortById(s.collection_items).map((i) => ({
      id: i.id,
      collection_id: i.collection_id || "",
      name: i.name || "",
      price: Number(i.price || 0),
      subtitle: i.subtitle || "",
      notes: i.notes || "",
      status: i.status || "Wishlist",
      purchased_month: i.purchased_month ?? null,
      purchased_date: i.purchased_date ?? null,
    })),
    collection_month_budgets: sortMap(s.collection_month_budgets),
    goals: sortById(s.goals).map((g) => ({
      id: g.id,
      name: g.name || "",
      target_amount: Number(g.target_amount || 0),
      saved_amount: Number(g.saved_amount || 0),
      color: g.color || "",
      note: g.note || "",
    })),
    subscriptions: sortById(s.subscriptions).map((x) => ({
      id: x.id,
      name: x.name || "",
      amount: Number(x.amount || 0),
      category_id: x.category_id || "",
      billing_day: Number(x.billing_day || 1),
      active: Boolean(x.active),
      auto_pay: Boolean(x.auto_pay),
      paid_months: Array.isArray(x.paid_months) ? [...x.paid_months].sort() : [],
    })),
    invoices: sortById(s.invoices).map((inv) => ({
      id: inv.id,
      invoice_number: inv.invoice_number || "",
      client_name: inv.client_name || "",
      client_email: inv.client_email || "",
      client_address: inv.client_address || "",
      project: inv.project || "",
      amount: Number(inv.amount || 0),
      issue_date: Number(inv.issue_date || 0),
      due_date: Number(inv.due_date || 0),
      status: inv.status || "Draft",
      notes: inv.notes || "",
      linked_expense_id: inv.linked_expense_id ?? null,
      items: Array.isArray(inv.items)
        ? inv.items.map((it) => ({
            description: it.description || "",
            qty: Number(it.qty || 1),
            unit_price: Number(it.unit_price || 0),
          }))
        : [],
      tax_pct: Number(inv.tax_pct || 0),
      discount_pct: Number(inv.discount_pct || 0),
      payment_terms: inv.payment_terms || "",
    })),
    ious: sortById(s.ious).map((x) => ({
      id: x.id,
      person: x.person || "",
      direction: x.direction || "lent",
      amount: Number(x.amount || 0),
      paid_amount: Number(x.paid_amount || 0),
      date: Number(x.date || 0),
      due_date: x.due_date ?? null,
      note: x.note || "",
      settled: Boolean(x.settled),
      settled_expense_id: x.settled_expense_id ?? null,
    })),
  };

  const str = JSON.stringify(canonical);
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0xdeadbeef;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

function applyPrefsFromIncoming(db, incoming) {
  if (incoming.currency) db.setPref("currency", String(incoming.currency));
  if (typeof incoming.default_monthly_budget === "number") {
    db.setPref("default_monthly_budget", String(Math.max(0, Math.trunc(incoming.default_monthly_budget))));
  }
  if (typeof incoming.tax_rate_pct === "number") {
    db.setPref("tax_rate_pct", String(Math.max(0, Number(incoming.tax_rate_pct))));
  }
  if (incoming.business_profile && typeof incoming.business_profile === "object") {
    db.setPref("business_name", String(incoming.business_profile.name || ""));
    db.setPref("business_email", String(incoming.business_profile.email || ""));
    db.setPref("business_tax_id", String(incoming.business_profile.tax_id || ""));
    db.setPref("business_address", String(incoming.business_profile.address || ""));
  }
}

/**
 * Authoritative snapshot push (used when Phone mutated strictly after last sync, so creates + edits + deletes all sync!).
 */
function replaceVaultInDb(db, incoming) {
  if (!incoming || typeof incoming !== "object") return;
  db.conn.exec("BEGIN");
  try {
    applyPrefsFromIncoming(db, incoming);

    const syncTable = (incomingArr, getCurrent, upsertFn, deleteFn) => {
      if (!Array.isArray(incomingArr)) return;
      const keepIds = new Set(incomingArr.filter((x) => x && x.id).map((x) => x.id));
      for (const curItem of getCurrent()) {
        if (!keepIds.has(curItem.id)) {
          try { deleteFn(curItem.id); } catch { /* ignore */ }
        }
      }
      for (const item of incomingArr) {
        if (item && item.id) {
          try { upsertFn(item); } catch { /* ignore */ }
        }
      }
    };

    if (Array.isArray(incoming.categories) && incoming.categories.length > 0) {
      syncTable(
        incoming.categories,
        () => db.getCategories(),
        (c) => db.upsertCategory(c),
        (id) => db.conn.prepare("DELETE FROM v2_categories WHERE id = ?").run(id)
      );
    }

    if (Array.isArray(incoming.accounts) && incoming.accounts.length > 0) {
      syncTable(
        incoming.accounts,
        () => db.getAccounts(),
        (a) => db.upsertAccount(a),
        (id) => db.conn.prepare("DELETE FROM v2_accounts WHERE id = ?").run(id)
      );
    }

    syncTable(
      incoming.collections,
      () => db.getCollections(),
      (c) => db.upsertCollection(c),
      (id) => db.conn.prepare("DELETE FROM v2_collections WHERE id = ?").run(id)
    );

    syncTable(
      incoming.collection_items,
      () => db.getCollectionItems(),
      (i) => db.upsertCollectionItem(i),
      (id) => db.conn.prepare("DELETE FROM v2_collection_items WHERE id = ?").run(id)
    );

    syncTable(
      incoming.expenses,
      () => db.getExpenses(),
      (e) => db.upsertExpense(e),
      (id) => db.conn.prepare("DELETE FROM v2_expenses WHERE id = ?").run(id)
    );

    syncTable(
      incoming.goals,
      () => db.getGoals(),
      (g) => db.upsertGoal(g),
      (id) => db.conn.prepare("DELETE FROM v2_goals WHERE id = ?").run(id)
    );

    syncTable(
      incoming.subscriptions,
      () => db.getSubscriptions(),
      (s) => db.upsertSubscription(s),
      (id) => db.conn.prepare("DELETE FROM v2_subscriptions WHERE id = ?").run(id)
    );

    syncTable(
      incoming.invoices,
      () => db.getInvoices(),
      (inv) => db.upsertInvoice(inv),
      (id) => db.conn.prepare("DELETE FROM v2_invoices WHERE id = ?").run(id)
    );

    syncTable(
      incoming.ious,
      () => db.getIous(),
      (x) => db.upsertIou(x),
      (id) => db.conn.prepare("DELETE FROM v2_ious WHERE id = ?").run(id)
    );

    if (incoming.monthly_budgets && typeof incoming.monthly_budgets === "object") {
      db.conn.prepare("DELETE FROM v2_monthly_budgets").run();
      for (const [ym, cents] of Object.entries(incoming.monthly_budgets)) {
        if (typeof cents === "number" && cents >= 0) {
          db.setMonthlyBudget(ym, cents);
        }
      }
    }

    if (incoming.collection_month_budgets && typeof incoming.collection_month_budgets === "object") {
      db.conn.prepare("DELETE FROM v2_collection_month_budgets").run();
      for (const [key, cents] of Object.entries(incoming.collection_month_budgets)) {
        const [colId, ym] = String(key).split("|");
        if (colId && ym && typeof cents === "number" && cents >= 0) {
          db.setCollectionMonthBudget(colId, ym, cents);
        }
      }
    }

    db.conn.exec("COMMIT");
  } catch (err) {
    try { db.conn.exec("ROLLBACK"); } catch { /* ignore */ }
    throw err;
  }
}

/**
 * Union-upsert merge (used on initial QR pairing or when both devices edited while offline).
 */
function mergeVaultIntoDb(db, incoming) {
  if (!incoming || typeof incoming !== "object") return;
  const cur = db.buildStatePayload();

  if (Array.isArray(incoming.categories)) {
    const existingNames = new Set(cur.categories.map((c) => c.name.toLowerCase()));
    const existingIds = new Set(cur.categories.map((c) => c.id));
    for (const c of incoming.categories) {
      if (c && c.id && c.name && (existingIds.has(c.id) || !existingNames.has(c.name.toLowerCase()))) {
        try { db.upsertCategory(c); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.accounts)) {
    for (const a of incoming.accounts) {
      if (a && a.id && a.name) {
        try { db.upsertAccount(a); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.expenses)) {
    for (const e of incoming.expenses) {
      if (e && e.id && e.title) {
        try { db.upsertExpense(e); } catch { /* ignore */ }
      }
    }
  }

  if (incoming.monthly_budgets && typeof incoming.monthly_budgets === "object") {
    for (const [ym, cents] of Object.entries(incoming.monthly_budgets)) {
      if (typeof cents === "number" && cents >= 0) {
        try { db.setMonthlyBudget(ym, cents); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.collections)) {
    for (const c of incoming.collections) {
      if (c && c.id && c.name) {
        try { db.upsertCollection(c); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.collection_items)) {
    for (const i of incoming.collection_items) {
      if (i && i.id && i.name) {
        try { db.upsertCollectionItem(i); } catch { /* ignore */ }
      }
    }
  }

  if (incoming.collection_month_budgets && typeof incoming.collection_month_budgets === "object") {
    for (const [key, cents] of Object.entries(incoming.collection_month_budgets)) {
      const [colId, ym] = String(key).split("|");
      if (colId && ym && typeof cents === "number" && cents >= 0) {
        try { db.setCollectionMonthBudget(colId, ym, cents); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.goals)) {
    for (const g of incoming.goals) {
      if (g && g.id && g.name) {
        try { db.upsertGoal(g); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.subscriptions)) {
    for (const s of incoming.subscriptions) {
      if (s && s.id && s.name) {
        try { db.upsertSubscription(s); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.invoices)) {
    for (const inv of incoming.invoices) {
      if (inv && inv.id) {
        try { db.upsertInvoice(inv); } catch { /* ignore */ }
      }
    }
  }

  if (Array.isArray(incoming.ious)) {
    for (const x of incoming.ious) {
      if (x && x.id && x.person) {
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
        res.setHeader("Cache-Control", "no-store");

        if (req.method === "OPTIONS") {
          res.writeHead(204);
          res.end();
          return;
        }

        const parsedUrl = new URL(req.url || "/", "http://localhost");
        const urlPath = parsedUrl.pathname;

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
            const givenToken = String(
              req.headers["x-spendtrace-token"] || parsedUrl.searchParams.get("token") || ""
            ).trim();
            const linkedId = this.db.getPref("linked_phone_id", "");
            const expectedToken = this.db.getPref("linked_phone_token", "");
            const linked = Boolean(linkedId && expectedToken);
            const tokenValid = Boolean(linked && givenToken && givenToken === expectedToken);
            let vaultHash = "";
            if (tokenValid) {
              vaultHash = computeVaultHash(this.db.buildStatePayload());
            }
            res.writeHead(200);
            res.end(
              JSON.stringify({
                ok: true,
                app: "SpendTrace",
                deviceName: os.hostname() || "Windows PC",
                linked,
                tokenValid,
                vaultHash,
                lastSync: this.db.getPref("linked_phone_last_sync", ""),
              })
            );
            return;
          }

          if (req.method === "GET" && urlPath === "/vault") {
            const expectedToken = this.db.getPref("linked_phone_token", "");
            const givenToken = String(
              req.headers["x-spendtrace-token"] || parsedUrl.searchParams.get("token") || ""
            ).trim();
            if (!expectedToken || givenToken !== expectedToken) {
              res.writeHead(401);
              res.end(JSON.stringify({ ok: false, error: "Device is not linked. Please re-scan QR on Windows." }));
              return;
            }
            const nowIso = new Date().toISOString();
            this.db.setPref("linked_phone_last_sync", nowIso);
            const mergedState = this.db.buildStatePayload();
            const vaultHash = computeVaultHash(mergedState);
            res.writeHead(200);
            res.end(
              JSON.stringify({
                ok: true,
                syncedAt: nowIso,
                vaultHash,
                mergedState,
                geminiApiKey: this.getGeminiKey ? this.getGeminiKey() : "",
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
            const vaultHash = computeVaultHash(mergedState);
            if (this.onStateChanged) this.onStateChanged(mergedState);

            res.writeHead(200);
            res.end(
              JSON.stringify({
                ok: true,
                sessionToken,
                desktopName: os.hostname() || "Windows PC",
                syncedAt: nowIso,
                vaultHash,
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

            const currentPcHash = computeVaultHash(this.db.buildStatePayload());
            const mode = String(body.mode || "merge");
            const baseHash = String(body.baseHash || "");

            if (body.vault) {
              if (mode === "push" && baseHash && baseHash === currentPcHash) {
                replaceVaultInDb(this.db, body.vault);
              } else {
                mergeVaultIntoDb(this.db, body.vault);
              }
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
            const vaultHash = computeVaultHash(mergedState);
            if (this.onStateChanged) this.onStateChanged(mergedState);

            res.writeHead(200);
            res.end(
              JSON.stringify({
                ok: true,
                syncedAt: nowIso,
                vaultHash,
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

module.exports = { LanSyncServer, detectLanIp, computeVaultHash };
