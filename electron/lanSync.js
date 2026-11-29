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
      default_gst_pct: Number(s.business_profile?.default_gst_pct ?? 18),
    },
    ai_state: {
      ai_enabled: s.ai_enabled !== false,
      ai_plan: s.ai_plan || "free",
      ai_plan_updated_at: Number(s.ai_plan_updated_at || 0),
      prefs_updated_at: Number(s.prefs_updated_at || 0),
      ai_plan_expires_at: s.ai_plan_expires_at || "",
      ai_owned_plans: {
        pro: s.ai_owned_plans?.pro?.expiresAt
          ? {
              expiresAt: String(s.ai_owned_plans.pro.expiresAt),
              paymentId: String(s.ai_owned_plans.pro.paymentId || ""),
              activatedAt: String(s.ai_owned_plans.pro.activatedAt || ""),
            }
          : null,
        business: s.ai_owned_plans?.business?.expiresAt
          ? {
              expiresAt: String(s.ai_owned_plans.business.expiresAt),
              paymentId: String(s.ai_owned_plans.business.paymentId || ""),
              activatedAt: String(s.ai_owned_plans.business.activatedAt || ""),
            }
          : null,
      },
      razorpay_last_payment_id: s.razorpay_last_payment_id || "",
      ai_daily_date: s.ai_daily_date || "",
      ai_daily_count: Number(s.ai_daily_count || 0),
      ai_monthly_ym: s.ai_monthly_ym || "",
      ai_monthly_count: Number(s.ai_monthly_count || 0),
      ai_usage_daily: sortMap(s.ai_usage_ledger?.daily?.byDevice),
      ai_usage_monthly: sortMap(s.ai_usage_ledger?.monthly?.byDevice),
    },
    deleted_ids: sortMap(s.deleted_ids),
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

function mergeOwnedPlansMaps(localMap, incomingMap) {
  const out = {};
  for (const pid of ["pro", "business"]) {
    const a = localMap && typeof localMap === "object" ? localMap[pid] : null;
    const b = incomingMap && typeof incomingMap === "object" ? incomingMap[pid] : null;
    const aMs = a && a.expiresAt ? Date.parse(a.expiresAt) : 0;
    const bMs = b && b.expiresAt ? Date.parse(b.expiresAt) : 0;
    if (bMs > 0 && bMs >= aMs) out[pid] = b;
    else if (aMs > 0) out[pid] = a;
  }
  return out;
}

function mergeDeletedIdsMap(localMap, incomingMap) {
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const out = {};
  for (const src of [localMap, incomingMap]) {
    if (!src || typeof src !== "object") continue;
    for (const [k, ts] of Object.entries(src)) {
      const n = Number(ts || 0);
      if (n >= cutoff) {
        out[k] = Math.max(out[k] || 0, n);
      }
    }
  }
  return out;
}

function mergeAiUsageLedgers(
  localLedger,
  localDailyDate,
  localDailyCount,
  localMonthlyYm,
  localMonthlyCount,
  incomingLedger,
  incDailyDate,
  incDailyCount,
  incMonthlyYm,
  incMonthlyCount
) {
  const extractDaily = (ledger, dateStr, scalarCount, fallbackDevice) => {
    if (ledger && ledger.daily && ledger.daily.date) {
      const byDev = {};
      if (ledger.daily.byDevice && typeof ledger.daily.byDevice === "object") {
        for (const [k, v] of Object.entries(ledger.daily.byDevice)) {
          const n = Math.max(0, Number(v || 0));
          if (n > 0) byDev[k] = n;
        }
      }
      if (Object.keys(byDev).length === 0 && scalarCount > 0) {
        byDev[fallbackDevice] = scalarCount;
      }
      return { date: String(ledger.daily.date), byDevice: byDev };
    }
    return {
      date: String(dateStr || ""),
      byDevice: dateStr && scalarCount > 0 ? { [fallbackDevice]: scalarCount } : {},
    };
  };

  const extractMonthly = (ledger, ymStr, scalarCount, fallbackDevice) => {
    if (ledger && ledger.monthly && ledger.monthly.ym) {
      const byDev = {};
      if (ledger.monthly.byDevice && typeof ledger.monthly.byDevice === "object") {
        for (const [k, v] of Object.entries(ledger.monthly.byDevice)) {
          const n = Math.max(0, Number(v || 0));
          if (n > 0) byDev[k] = n;
        }
      }
      if (Object.keys(byDev).length === 0 && scalarCount > 0) {
        byDev[fallbackDevice] = scalarCount;
      }
      return { ym: String(ledger.monthly.ym), byDevice: byDev };
    }
    return {
      ym: String(ymStr || ""),
      byDevice: ymStr && scalarCount > 0 ? { [fallbackDevice]: scalarCount } : {},
    };
  };

  const aD = extractDaily(localLedger, localDailyDate, localDailyCount, "desktop");
  const bD = extractDaily(incomingLedger, incDailyDate, incDailyCount, "mobile");
  let dailyDate = "";
  let dailyByDevice = {};
  if (aD.date > bD.date) {
    dailyDate = aD.date;
    dailyByDevice = aD.byDevice;
  } else if (bD.date > aD.date) {
    dailyDate = bD.date;
    dailyByDevice = bD.byDevice;
  } else if (aD.date) {
    dailyDate = aD.date;
    const keys = new Set([...Object.keys(aD.byDevice), ...Object.keys(bD.byDevice)]);
    for (const k of keys) {
      dailyByDevice[k] = Math.max(aD.byDevice[k] || 0, bD.byDevice[k] || 0);
    }
  }
  const dailyTotal = Object.values(dailyByDevice).reduce((acc, v) => acc + v, 0);

  const aM = extractMonthly(localLedger, localMonthlyYm, localMonthlyCount, "desktop");
  const bM = extractMonthly(incomingLedger, incMonthlyYm, incMonthlyCount, "mobile");
  let monthlyYm = "";
  let monthlyByDevice = {};
  if (aM.ym > bM.ym) {
    monthlyYm = aM.ym;
    monthlyByDevice = aM.byDevice;
  } else if (bM.ym > aM.ym) {
    monthlyYm = bM.ym;
    monthlyByDevice = bM.byDevice;
  } else if (aM.ym) {
    monthlyYm = aM.ym;
    const keys = new Set([...Object.keys(aM.byDevice), ...Object.keys(bM.byDevice)]);
    for (const k of keys) {
      monthlyByDevice[k] = Math.max(aM.byDevice[k] || 0, bM.byDevice[k] || 0);
    }
  }
  const monthlyTotal = Object.values(monthlyByDevice).reduce((acc, v) => acc + v, 0);

  return {
    ledger: {
      daily: { date: dailyDate, byDevice: dailyByDevice },
      monthly: { ym: monthlyYm, byDevice: monthlyByDevice },
    },
    dailyDate,
    dailyTotal,
    monthlyYm,
    monthlyTotal,
  };
}

function applyPrefsFromIncoming(db, incoming, isAuthoritative = false) {
  // 1. General Preferences (Last-Write-Wins via prefs_updated_at)
  const localPrefsTs = Number(db.getPref("prefs_updated_at", "0") || 0);
  const incPrefsTs = Number(incoming.prefs_updated_at || 0);
  const acceptGeneralPrefs = isAuthoritative || incPrefsTs >= localPrefsTs;
  if (acceptGeneralPrefs) {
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
      if (incoming.business_profile.default_gst_pct !== undefined) {
        db.setPref("business_gst_pct", String(Math.max(0, Math.min(100, Number(incoming.business_profile.default_gst_pct) || 0))));
      }
    }
    if (incPrefsTs > localPrefsTs) {
      db.setPref("prefs_updated_at", String(incPrefsTs));
    }
  }

  // 2. Owned Monthly Paid Plans (Union-Merge — never lose any paid plan from either device!)
  let localOwned = {};
  try {
    localOwned = JSON.parse(db.getPref("ai_owned_plans", "{}") || "{}") || {};
  } catch {
    localOwned = {};
  }
  const incomingOwned = incoming.ai_owned_plans && typeof incoming.ai_owned_plans === "object"
    ? { ...incoming.ai_owned_plans }
    : {};
  if (
    (incoming.ai_plan === "pro" || incoming.ai_plan === "business") &&
    incoming.ai_plan_expires_at &&
    !incomingOwned[incoming.ai_plan]
  ) {
    incomingOwned[incoming.ai_plan] = {
      expiresAt: String(incoming.ai_plan_expires_at),
      paymentId: String(incoming.razorpay_last_payment_id || ""),
      activatedAt: "",
    };
  }
  const mergedOwned = mergeOwnedPlansMaps(localOwned, incomingOwned);
  db.setPref("ai_owned_plans", JSON.stringify(mergedOwned));
  db.setPref("ai_plan_billing", "monthly");

  // 3. Active Selected AI Plan & AI Enabled (Last-Write-Wins via ai_plan_updated_at!)
  const nowMs = Date.now();
  const isUnexpired = (pid) => {
    const entry = mergedOwned[pid];
    const ms = entry && entry.expiresAt ? Date.parse(entry.expiresAt) : NaN;
    return Number.isFinite(ms) && ms > nowMs;
  };
  const localPlanTs = Number(db.getPref("ai_plan_updated_at", "0") || 0);
  const incPlanTs = Number(incoming.ai_plan_updated_at || 0);
  const incPlan = ["free", "pro", "business"].includes(incoming.ai_plan) ? incoming.ai_plan : null;
  const curPlan = db.getPref("ai_plan", "free");

  let nextPlan = curPlan;
  if (isAuthoritative && incPlan) {
    nextPlan = incPlan;
    if (typeof incoming.ai_enabled === "boolean") {
      db.setPref("ai_enabled", incoming.ai_enabled ? "1" : "0");
    }
    if (incPlanTs > localPlanTs) db.setPref("ai_plan_updated_at", String(incPlanTs));
  } else if (incPlanTs > localPlanTs && incPlan) {
    nextPlan = incPlan;
    if (typeof incoming.ai_enabled === "boolean") {
      db.setPref("ai_enabled", incoming.ai_enabled ? "1" : "0");
    }
    db.setPref("ai_plan_updated_at", String(incPlanTs));
  } else if (incPlanTs === localPlanTs && curPlan === "free" && incPlan && incPlan !== "free" && isUnexpired(incPlan)) {
    nextPlan = incPlan;
  }

  // Strictly prevent Free while any paid monthly plan is active
  if (!isUnexpired(nextPlan)) {
    if (isUnexpired("business")) nextPlan = "business";
    else if (isUnexpired("pro")) nextPlan = "pro";
    else nextPlan = "free";
  }
  db.setPref("ai_plan", nextPlan);

  const activeExp =
    (nextPlan === "pro" || nextPlan === "business") && mergedOwned[nextPlan]?.expiresAt
      ? mergedOwned[nextPlan].expiresAt
      : incoming.ai_plan_expires_at || db.getPref("ai_plan_expires_at", "");
  if (activeExp) db.setPref("ai_plan_expires_at", String(activeExp));

  if (incoming.razorpay_last_payment_id) {
    db.setPref("razorpay_last_payment_id", String(incoming.razorpay_last_payment_id));
  }

  // 4. CRDT G-Counter Merge for Offline-Safe AI Daily & Monthly Usage
  let localLedger = null;
  try {
    localLedger = JSON.parse(db.getPref("ai_usage_ledger", "null") || "null");
  } catch {
    localLedger = null;
  }
  const usageMerged = mergeAiUsageLedgers(
    localLedger,
    db.getPref("ai_daily_date", ""),
    Math.max(0, Number(db.getPref("ai_daily_count", "0") || 0)),
    db.getPref("ai_monthly_ym", ""),
    Math.max(0, Number(db.getPref("ai_monthly_count", "0") || 0)),
    incoming.ai_usage_ledger || null,
    String(incoming.ai_daily_date || ""),
    Math.max(0, Number(incoming.ai_daily_count || 0)),
    String(incoming.ai_monthly_ym || ""),
    Math.max(0, Number(incoming.ai_monthly_count || 0))
  );
  db.setPref("ai_usage_ledger", JSON.stringify(usageMerged.ledger));
  if (usageMerged.dailyDate) {
    db.setPref("ai_daily_date", usageMerged.dailyDate);
    db.setPref("ai_daily_count", String(usageMerged.dailyTotal));
  }
  if (usageMerged.monthlyYm) {
    db.setPref("ai_monthly_ym", usageMerged.monthlyYm);
    db.setPref("ai_monthly_count", String(usageMerged.monthlyTotal));
  }

  // 5. Merge Deletion Tombstones
  let localDeleted = {};
  try {
    localDeleted = JSON.parse(db.getPref("deleted_ids", "{}") || "{}") || {};
  } catch {
    localDeleted = {};
  }
  const mergedDeleted = mergeDeletedIdsMap(localDeleted, incoming.deleted_ids);
  db.setPref("deleted_ids", JSON.stringify(mergedDeleted));
  return mergedDeleted;
}

/**
 * Direct SQL upsert for v2_collection_items WITHOUT triggering syncLinkedExpenseForItem(),
 * so LAN sync never spawns duplicate expenses with fresh random UUIDs!
 */
function rawUpsertCollectionItem(db, it) {
  db.conn
    .prepare(
      `INSERT INTO v2_collection_items(id, collection_id, name, price, subtitle, notes, status, purchased_month, purchased_date)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         collection_id=excluded.collection_id, name=excluded.name, price=excluded.price,
         subtitle=excluded.subtitle, notes=excluded.notes, status=excluded.status,
         purchased_month=excluded.purchased_month, purchased_date=excluded.purchased_date`
    )
    .run(
      it.id,
      it.collection_id,
      it.name,
      Math.trunc(it.price || 0),
      it.subtitle || "",
      it.notes || "",
      String(it.status || "Wishlist").trim(),
      it.purchased_month ?? null,
      it.purchased_date == null ? null : Math.trunc(it.purchased_date)
    );
}

/**
 * Removes accidental sync duplicates in SQLite (e.g. duplicate linked_item_id expenses,
 * duplicate invoices with same number+client+amount, duplicate collections/accounts by name).
 */
function dedupeDb(db) {
  try {
    // 1. Only 1 expense allowed per linked_item_id
    const exps = db.getExpenses();
    const seenLinked = new Set();
    for (const e of exps) {
      if (e.linked_item_id) {
        if (seenLinked.has(e.linked_item_id)) {
          db.conn.prepare("DELETE FROM v2_expenses WHERE id = ?").run(e.id);
        } else {
          seenLinked.add(e.linked_item_id);
        }
      }
    }

    // 2. Deduplicate invoices with identical invoice_number + client_name + amount
    const invs = db.getInvoices();
    const seenInv = new Set();
    for (const inv of invs) {
      const k = `${String(inv.invoice_number || "").trim().toLowerCase()}|${String(inv.client_name || "").trim().toLowerCase()}|${Number(inv.amount || 0)}`;
      if (seenInv.has(k)) {
        db.conn.prepare("DELETE FROM v2_invoices WHERE id = ?").run(inv.id);
      } else {
        seenInv.add(k);
      }
    }

    // 3. Deduplicate collection items with identical collection_id + name + price
    const items = db.getCollectionItems();
    const seenItem = new Set();
    for (const it of items) {
      const k = `${it.collection_id}|${String(it.name || "").trim().toLowerCase()}|${Number(it.price || 0)}`;
      if (seenItem.has(k)) {
        db.conn.prepare("DELETE FROM v2_collection_items WHERE id = ?").run(it.id);
      } else {
        seenItem.add(k);
      }
    }

    // 4. Deduplicate collections by lowercase name (remap items before deleting dup)
    const cols = db.getCollections();
    const seenCols = new Map();
    for (const c of cols) {
      const k = String(c.name || "").trim().toLowerCase();
      if (seenCols.has(k)) {
        const keepId = seenCols.get(k);
        db.conn.prepare("UPDATE v2_collection_items SET collection_id = ? WHERE collection_id = ?").run(keepId, c.id);
        db.conn.prepare("DELETE FROM v2_collections WHERE id = ?").run(c.id);
      } else {
        seenCols.set(k, c.id);
      }
    }

    // 5. Deduplicate accounts by lowercase name (remap expenses before deleting dup)
    const accs = db.getAccounts();
    const seenAccs = new Map();
    for (const a of accs) {
      const k = String(a.name || "").trim().toLowerCase();
      if (seenAccs.has(k)) {
        const keepId = seenAccs.get(k);
        db.conn.prepare("UPDATE v2_expenses SET account_id = ? WHERE account_id = ?").run(keepId, a.id);
        db.conn.prepare("DELETE FROM v2_accounts WHERE id = ?").run(a.id);
      } else {
        seenAccs.set(k, a.id);
      }
    }
  } catch {
    // ignore cleanup errors
  }
}

/**
 * Authoritative snapshot push (used when Phone mutated strictly after last sync, so creates + edits + deletes all sync!).
 */
function replaceVaultInDb(db, incoming) {
  if (!incoming || typeof incoming !== "object") return;
  db.conn.exec("BEGIN");
  try {
    applyPrefsFromIncoming(db, incoming, true);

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
      (i) => rawUpsertCollectionItem(db, i),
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

    dedupeDb(db);
    db.conn.exec("COMMIT");
  } catch (err) {
    try { db.conn.exec("ROLLBACK"); } catch { /* ignore */ }
    throw err;
  }
}

/**
 * Smart deduplicating union-upsert merge (used on initial QR pairing or when both devices edited offline).
 * Prevents duplicate categories, accounts, collections, items, invoices, and linked expenses across UUIDs!
 */
function mergeVaultIntoDb(db, incoming) {
  if (!incoming || typeof incoming !== "object") return;
  const mergedDeleted = applyPrefsFromIncoming(db, incoming, false) || {};
  const cur = db.buildStatePayload();

  // Categories: map by lowercase name to prevent duplicates
  const catIdRemap = new Map();
  if (Array.isArray(incoming.categories)) {
    const byName = new Map(cur.categories.map((c) => [c.name.trim().toLowerCase(), c.id]));
    const byId = new Set(cur.categories.map((c) => c.id));
    for (const c of incoming.categories) {
      if (!c || !c.id || !c.name) continue;
      const k = c.name.trim().toLowerCase();
      if (byId.has(c.id)) {
        try { db.upsertCategory(c); } catch { /* ignore */ }
      } else if (byName.has(k)) {
        catIdRemap.set(c.id, byName.get(k));
      } else {
        try { db.upsertCategory(c); byName.set(k, c.id); } catch { /* ignore */ }
      }
    }
  }

  // Accounts: map by lowercase name
  const accIdRemap = new Map();
  if (Array.isArray(incoming.accounts)) {
    const byName = new Map(cur.accounts.map((a) => [a.name.trim().toLowerCase(), a.id]));
    const byId = new Set(cur.accounts.map((a) => a.id));
    for (const a of incoming.accounts) {
      if (!a || !a.id || !a.name) continue;
      const k = a.name.trim().toLowerCase();
      if (byId.has(a.id)) {
        try { db.upsertAccount(a); } catch { /* ignore */ }
      } else if (byName.has(k)) {
        accIdRemap.set(a.id, byName.get(k));
      } else {
        try { db.upsertAccount(a); byName.set(k, a.id); } catch { /* ignore */ }
      }
    }
  }

  // Collections: map by lowercase name (prevents duplicate Game Library / Studio Equipment across presets!)
  const colIdRemap = new Map();
  if (Array.isArray(incoming.collections)) {
    const byName = new Map(cur.collections.map((c) => [c.name.trim().toLowerCase(), c.id]));
    const byId = new Set(cur.collections.map((c) => c.id));
    for (const c of incoming.collections) {
      if (!c || !c.id || !c.name) continue;
      const k = c.name.trim().toLowerCase();
      const remappedCat = catIdRemap.get(c.default_category_id) || c.default_category_id;
      if (byId.has(c.id)) {
        try { db.upsertCollection({ ...c, default_category_id: remappedCat }); } catch { /* ignore */ }
      } else if (byName.has(k)) {
        colIdRemap.set(c.id, byName.get(k));
      } else {
        try {
          db.upsertCollection({ ...c, default_category_id: remappedCat });
          byName.set(k, c.id);
        } catch { /* ignore */ }
      }
    }
  }

  // Collection items: raw SQL upsert (NO side-effect duplicate expense!) + dedupe by (collection_id, name, price)
  if (Array.isArray(incoming.collection_items)) {
    const existingKeys = new Set(
      cur.collection_items.map((i) => `${i.collection_id}|${i.name.trim().toLowerCase()}|${Number(i.price || 0)}`)
    );
    const byId = new Set(cur.collection_items.map((i) => i.id));
    for (const i of incoming.collection_items) {
      if (!i || !i.id || !i.name) continue;
      const cid = colIdRemap.get(i.collection_id) || i.collection_id;
      const k = `${cid}|${i.name.trim().toLowerCase()}|${Number(i.price || 0)}`;
      if (byId.has(i.id) || !existingKeys.has(k)) {
        try {
          rawUpsertCollectionItem(db, { ...i, collection_id: cid });
          existingKeys.add(k);
        } catch { /* ignore */ }
      }
    }
  }

  // Expenses: dedupe by linked_item_id AND exact (date, amount, title, notes)
  if (Array.isArray(incoming.expenses)) {
    const byId = new Set(cur.expenses.map((e) => e.id));
    const existingLinked = new Set(cur.expenses.filter((e) => e.linked_item_id).map((e) => e.linked_item_id));
    const existingSigs = new Set(
      cur.expenses.map(
        (e) => `${Number(e.date)}|${Number(e.amount)}|${String(e.title || "").trim().toLowerCase()}|${String(e.notes || "").trim().toLowerCase()}`
      )
    );
    for (const e of incoming.expenses) {
      if (!e || !e.id || !e.title) continue;
      const remapped = {
        ...e,
        category_id: catIdRemap.get(e.category_id) || e.category_id,
        account_id: accIdRemap.get(e.account_id) || e.account_id,
      };
      if (byId.has(remapped.id)) {
        try { db.upsertExpense(remapped); } catch { /* ignore */ }
        continue;
      }
      if (remapped.linked_item_id && existingLinked.has(remapped.linked_item_id)) {
        continue;
      }
      const sig = `${Number(remapped.date)}|${Number(remapped.amount)}|${String(remapped.title || "").trim().toLowerCase()}|${String(remapped.notes || "").trim().toLowerCase()}`;
      if (existingSigs.has(sig)) {
        continue;
      }
      try {
        db.upsertExpense(remapped);
        if (remapped.linked_item_id) existingLinked.add(remapped.linked_item_id);
        existingSigs.add(sig);
      } catch { /* ignore */ }
    }
  }

  if (incoming.monthly_budgets && typeof incoming.monthly_budgets === "object") {
    for (const [ym, cents] of Object.entries(incoming.monthly_budgets)) {
      if (typeof cents === "number" && cents >= 0) {
        try { db.setMonthlyBudget(ym, cents); } catch { /* ignore */ }
      }
    }
  }

  if (incoming.collection_month_budgets && typeof incoming.collection_month_budgets === "object") {
    for (const [key, cents] of Object.entries(incoming.collection_month_budgets)) {
      const [rawColId, ym] = String(key).split("|");
      const colId = colIdRemap.get(rawColId) || rawColId;
      if (colId && ym && typeof cents === "number" && cents >= 0) {
        try { db.setCollectionMonthBudget(colId, ym, cents); } catch { /* ignore */ }
      }
    }
  }

  // Goals: dedupe by lowercase name
  if (Array.isArray(incoming.goals)) {
    const byId = new Set(cur.goals.map((g) => g.id));
    const byName = new Set(cur.goals.map((g) => g.name.trim().toLowerCase()));
    for (const g of incoming.goals) {
      if (!g || !g.id || !g.name) continue;
      const k = g.name.trim().toLowerCase();
      if (byId.has(g.id) || !byName.has(k)) {
        try { db.upsertGoal(g); byName.add(k); } catch { /* ignore */ }
      }
    }
  }

  // Subscriptions: dedupe by (name, amount, billing_day)
  if (Array.isArray(incoming.subscriptions)) {
    const byId = new Set(cur.subscriptions.map((s) => s.id));
    const sigs = new Set(cur.subscriptions.map((s) => `${s.name.trim().toLowerCase()}|${Number(s.amount)}|${Number(s.billing_day)}`));
    for (const s of incoming.subscriptions) {
      if (!s || !s.id || !s.name) continue;
      const k = `${s.name.trim().toLowerCase()}|${Number(s.amount)}|${Number(s.billing_day)}`;
      if (byId.has(s.id) || !sigs.has(k)) {
        try {
          db.upsertSubscription({ ...s, category_id: catIdRemap.get(s.category_id) || s.category_id });
          sigs.add(k);
        } catch { /* ignore */ }
      }
    }
  }

  // Invoices: dedupe by (invoice_number, client_name, amount)
  if (Array.isArray(incoming.invoices)) {
    const byId = new Set(cur.invoices.map((inv) => inv.id));
    const sigs = new Set(
      cur.invoices.map(
        (inv) => `${String(inv.invoice_number || "").trim().toLowerCase()}|${String(inv.client_name || "").trim().toLowerCase()}|${Number(inv.amount || 0)}`
      )
    );
    for (const inv of incoming.invoices) {
      if (!inv || !inv.id) continue;
      const k = `${String(inv.invoice_number || "").trim().toLowerCase()}|${String(inv.client_name || "").trim().toLowerCase()}|${Number(inv.amount || 0)}`;
      if (byId.has(inv.id) || !sigs.has(k)) {
        try { db.upsertInvoice(inv); sigs.add(k); } catch { /* ignore */ }
      }
    }
  }

  // IOUs: dedupe by (person, direction, amount, date)
  if (Array.isArray(incoming.ious)) {
    const byId = new Set(cur.ious.map((x) => x.id));
    const sigs = new Set(cur.ious.map((x) => `${x.person.trim().toLowerCase()}|${x.direction}|${Number(x.amount)}|${Number(x.date)}`));
    for (const x of incoming.ious) {
      if (!x || !x.id || !x.person) continue;
      const k = `${x.person.trim().toLowerCase()}|${x.direction}|${Number(x.amount)}|${Number(x.date)}`;
      if (byId.has(x.id) || !sigs.has(k)) {
        try { db.upsertIou(x); sigs.add(k); } catch { /* ignore */ }
      }
    }
  }

  // Purge any offline-deleted IDs across all tables so deletes on either device stick cleanly
  const deletedKeys = Object.keys(mergedDeleted || {});
  if (deletedKeys.length > 0) {
    const tables = [
      "v2_expenses",
      "v2_collection_items",
      "v2_collections",
      "v2_goals",
      "v2_subscriptions",
      "v2_invoices",
      "v2_ious",
      "v2_accounts",
      "v2_categories",
    ];
    for (const delId of deletedKeys) {
      for (const tbl of tables) {
        try {
          db.conn.prepare(`DELETE FROM ${tbl} WHERE id = ?`).run(delId);
        } catch {
          // ignore
        }
      }
    }
  }

  dedupeDb(db);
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
