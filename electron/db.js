const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const APP_DISPLAY_VERSION = "0.00.31";
const DEFAULT_UPDATE_REPO = "NotSubhan77/SpentTrace";

function getActiveDisplayVersion() {
  return (process.env.SPENDTRACE_ACTIVE_VERSION || "").trim() || APP_DISPLAY_VERSION;
}

let cachedPublisherConfig = null;
/** Loads publisher-bundled config (Gemini AI key & Google OAuth Desktop Client, gitignored from public repo). */
function getPublisherConfig() {
  if (cachedPublisherConfig) return cachedPublisherConfig;
  let geminiApiKey = (process.env.GEMINI_API_KEY || "").trim();
  let clientId = (
    process.env.SPENDTRACE_GDRIVE_CLIENT_ID ||
    process.env.GOOGLE_OAUTH_CLIENT_ID ||
    ""
  ).trim();
  let clientSecret = (
    process.env.SPENDTRACE_GDRIVE_CLIENT_SECRET ||
    process.env.GOOGLE_OAUTH_CLIENT_SECRET ||
    ""
  ).trim();

  const candidatePaths = [
    path.join(__dirname, "oauth.local.json"),
    process.env.SPENDTRACE_BUILTIN_ELECTRON_DIR
      ? path.join(process.env.SPENDTRACE_BUILTIN_ELECTRON_DIR, "oauth.local.json")
      : "",
  ].filter(Boolean);

  for (const localCfgPath of candidatePaths) {
    try {
      if (fs.existsSync(localCfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(localCfgPath, "utf8"));
        const block = parsed.installed || parsed.web || parsed;
        if (!geminiApiKey) geminiApiKey = String(parsed.geminiApiKey || "").trim();
        if (!clientId) clientId = String(block.googleClientId || block.client_id || "").trim();
        if (!clientSecret) {
          clientSecret = String(block.googleClientSecret || block.client_secret || "").trim();
        }
      }
    } catch {
      // ignore invalid config
    }
  }

  cachedPublisherConfig = { geminiApiKey, clientId, clientSecret };
  return cachedPublisherConfig;
}

const DEFAULT_GEMINI_KEY = getPublisherConfig().geminiApiKey;

function getPublisherGoogleOAuth() {
  const cfg = getPublisherConfig();
  return { clientId: cfg.clientId, clientSecret: cfg.clientSecret };
}

function defaultDbPath() {
  const localAppData =
    process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  return path.join(localAppData, "ActualRS", "Tracker", "data", "tracker-v2.sqlite");
}

function defaultBackupDir() {
  const localAppData =
    process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  return path.join(localAppData, "ActualRS", "Tracker", "backups");
}

let cachedGdriveFolder = null;
function detectGoogleDriveFolder() {
  if (cachedGdriveFolder !== null) return cachedGdriveFolder;
  const candidates = [
    "G:\\My Drive",
    "H:\\My Drive",
    path.join(os.homedir(), "Google Drive", "My Drive"),
    path.join(os.homedir(), "Google Drive"),
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isDirectory()) {
        cachedGdriveFolder = path.join(c, "SpendTrace Backups");
        return cachedGdriveFolder;
      }
    } catch {
      // ignore
    }
  }
  cachedGdriveFolder = "";
  return cachedGdriveFolder;
}

/** Detect default currency symbol from OS locale & timezone (e.g. India -> ₹). */
function detectLocationCurrency() {
  try {
    const opts = Intl.DateTimeFormat().resolvedOptions();
    const tz = (opts.timeZone || "").toLowerCase();
    const locale = (opts.locale || "").toUpperCase();

    if (tz.includes("kolkata") || tz.includes("calcutta") || locale.endsWith("-IN")) return "₹";
    if (tz.includes("london") || locale.endsWith("-GB")) return "£";
    if (tz.includes("tokyo") || locale.endsWith("-JP")) return "¥";
    if (tz.includes("dubai") || tz.includes("muscat") || locale.endsWith("-AE")) return "AED ";
    if (tz.includes("singapore") || locale.endsWith("-SG")) return "S$";
    if (tz.includes("zurich") || locale.endsWith("-CH")) return "CHF ";
    if (tz.includes("seoul") || locale.endsWith("-KR")) return "₩";
    if (tz.includes("shanghai") || tz.includes("beijing") || locale.endsWith("-CN")) return "CN¥";
    if (tz.includes("sao_paulo") || locale.endsWith("-BR")) return "R$";
    if (tz.includes("johannesburg") || locale.endsWith("-ZA")) return "R";
    if (tz.includes("sydney") || tz.includes("melbourne") || locale.endsWith("-AU")) return "A$";
    if (tz.includes("toronto") || tz.includes("vancouver") || locale.endsWith("-CA")) return "C$";
    if (tz.startsWith("europe/")) return "€";
  } catch {
    // ignore
  }
  return "$";
}

function todayIntDate() {
  const d = new Date();
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

function currentMonthKey() {
  const d = new Date();
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

function monthAsYm(mk) {
  return `${String(mk.year).padStart(4, "0")}-${String(mk.month).padStart(2, "0")}`;
}

function daysInMonth(mk) {
  return new Date(mk.year, mk.month, 0).getDate();
}

const DEFAULT_STATUS_OPTIONS = ["Wishlist", "Owned", "Purchased", "Gifted", "Refunded"];

function parseStatusOptions(raw) {
  if (!raw) return [...DEFAULT_STATUS_OPTIONS];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr) && arr.length > 0) {
      return arr.map((s) => String(s).trim()).filter(Boolean);
    }
  } catch {
    // ignore
  }
  return [...DEFAULT_STATUS_OPTIONS];
}

// Maps each preset key to its core collection IDs so deleting a collection accurately updates Active Pack state!
const PRESET_COLLECTION_MAP = {
  personal_gamer: ["col_games", "col_tech"],
  freelancer_creator: ["col_gear"],
  small_business: ["col_assets"],
  student: ["col_student"],
  retail_ecom: ["col_inventory"],
  family_home: ["col_home"],
  healthcare_clinic: ["col_clinic"],
  real_estate: ["col_property"],
  hospitality_food: ["col_kitchen"],
};

class SpendTraceDb {
  constructor(dbPath) {
    this.path = dbPath;
    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.conn = new DatabaseSync(dbPath);
    this.initSchema();
  }

  initSchema() {
    this.conn.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS v2_preferences (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS v2_categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        color TEXT NOT NULL,
        monthly_limit INTEGER
      );

      CREATE TABLE IF NOT EXISTS v2_expenses (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category_id TEXT NOT NULL,
        amount INTEGER NOT NULL,
        date INTEGER NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        linked_item_id TEXT,
        tax_deductible INTEGER NOT NULL DEFAULT 0,
        account_id TEXT NOT NULL DEFAULT '',
        project TEXT NOT NULL DEFAULT '',
        reimbursable INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS v2_monthly_budgets (
        month TEXT PRIMARY KEY,
        amount INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS v2_collections (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL,
        default_category_id TEXT NOT NULL,
        default_monthly_budget INTEGER NOT NULL DEFAULT 0,
        sector TEXT NOT NULL DEFAULT 'General',
        wishlist_label TEXT NOT NULL DEFAULT 'Wishlist',
        owned_label TEXT NOT NULL DEFAULT 'Owned',
        status_options TEXT NOT NULL DEFAULT '["Wishlist","Owned","Purchased","Gifted","Refunded"]'
      );

      CREATE TABLE IF NOT EXISTS v2_collection_items (
        id TEXT PRIMARY KEY,
        collection_id TEXT NOT NULL,
        name TEXT NOT NULL,
        price INTEGER NOT NULL,
        subtitle TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Wishlist',
        purchased_month TEXT,
        purchased_date INTEGER
      );

      CREATE TABLE IF NOT EXISTS v2_collection_month_budgets (
        collection_id TEXT NOT NULL,
        month TEXT NOT NULL,
        amount INTEGER NOT NULL,
        PRIMARY KEY (collection_id, month)
      );

      CREATE TABLE IF NOT EXISTS v2_goals (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        target_amount INTEGER NOT NULL,
        saved_amount INTEGER NOT NULL DEFAULT 0,
        color TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS v2_subscriptions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        amount INTEGER NOT NULL,
        category_id TEXT NOT NULL,
        billing_day INTEGER NOT NULL DEFAULT 1,
        active INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS v2_accounts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        account_type TEXT NOT NULL DEFAULT 'Bank',
        opening_balance INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS v2_invoices (
        id TEXT PRIMARY KEY,
        invoice_number TEXT NOT NULL,
        client_name TEXT NOT NULL,
        project TEXT NOT NULL DEFAULT '',
        amount INTEGER NOT NULL,
        due_date INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'Draft',
        notes TEXT NOT NULL DEFAULT '',
        linked_expense_id TEXT
      );

      CREATE TABLE IF NOT EXISTS v2_ious (
        id TEXT PRIMARY KEY,
        person TEXT NOT NULL,
        direction TEXT NOT NULL DEFAULT 'lent',
        amount INTEGER NOT NULL,
        paid_amount INTEGER NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT '',
        date INTEGER NOT NULL,
        due_date INTEGER,
        settled INTEGER NOT NULL DEFAULT 0,
        settled_expense_id TEXT
      );
    `);

    const addColIfMissing = (sql) => {
      try {
        this.conn.exec(sql);
      } catch {
        // column already exists
      }
    };
    addColIfMissing("ALTER TABLE v2_expenses ADD COLUMN tax_deductible INTEGER NOT NULL DEFAULT 0");
    addColIfMissing("ALTER TABLE v2_expenses ADD COLUMN account_id TEXT NOT NULL DEFAULT ''");
    addColIfMissing("ALTER TABLE v2_expenses ADD COLUMN project TEXT NOT NULL DEFAULT ''");
    addColIfMissing("ALTER TABLE v2_expenses ADD COLUMN reimbursable INTEGER NOT NULL DEFAULT 0");
    addColIfMissing("ALTER TABLE v2_expenses ADD COLUMN receipt_path TEXT NOT NULL DEFAULT ''");
    addColIfMissing("ALTER TABLE v2_subscriptions ADD COLUMN auto_pay INTEGER NOT NULL DEFAULT 0");
    addColIfMissing("ALTER TABLE v2_subscriptions ADD COLUMN paid_months TEXT NOT NULL DEFAULT '[]'");
    addColIfMissing("ALTER TABLE v2_invoices ADD COLUMN issue_date INTEGER NOT NULL DEFAULT 0");
    addColIfMissing("ALTER TABLE v2_invoices ADD COLUMN client_email TEXT NOT NULL DEFAULT ''");
    addColIfMissing("ALTER TABLE v2_invoices ADD COLUMN client_address TEXT NOT NULL DEFAULT ''");
    addColIfMissing("ALTER TABLE v2_invoices ADD COLUMN items_json TEXT NOT NULL DEFAULT '[]'");
    addColIfMissing("ALTER TABLE v2_invoices ADD COLUMN tax_pct REAL NOT NULL DEFAULT 0");
    addColIfMissing("ALTER TABLE v2_invoices ADD COLUMN discount_pct REAL NOT NULL DEFAULT 0");
    addColIfMissing("ALTER TABLE v2_invoices ADD COLUMN payment_terms TEXT NOT NULL DEFAULT ''");
    addColIfMissing("ALTER TABLE v2_categories ADD COLUMN monthly_limit INTEGER");
    addColIfMissing("ALTER TABLE v2_collections ADD COLUMN sector TEXT NOT NULL DEFAULT 'General'");
    addColIfMissing("ALTER TABLE v2_collections ADD COLUMN wishlist_label TEXT NOT NULL DEFAULT 'Wishlist'");
    addColIfMissing("ALTER TABLE v2_collections ADD COLUMN owned_label TEXT NOT NULL DEFAULT 'Owned'");
    addColIfMissing(
      "ALTER TABLE v2_collections ADD COLUMN status_options TEXT NOT NULL DEFAULT '[\"Wishlist\",\"Owned\",\"Purchased\",\"Gifted\",\"Refunded\"]'"
    );

    const accCnt = Number(this.conn.prepare("SELECT COUNT(*) AS cnt FROM v2_accounts").get()?.cnt ?? 0);
    if (accCnt === 0) {
      this.upsertAccount({
        id: "acc_main",
        name: "Primary Account",
        account_type: "Bank",
        opening_balance: 0,
        notes: "Default operating account",
      });
    }
  }

  isEmpty() {
    const row = this.conn.prepare("SELECT COUNT(*) AS cnt FROM v2_categories").get();
    return Number(row?.cnt ?? 0) === 0;
  }

  getPref(key) {
    const row = this.conn.prepare("SELECT value FROM v2_preferences WHERE key = ?").get(key);
    return row ? String(row.value) : null;
  }

  setPref(key, value) {
    this.conn
      .prepare(
        "INSERT INTO v2_preferences(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      )
      .run(key, String(value));
  }

  /**
   * Dynamically validates installed presets against existing collections so
   * if a user deletes a preset's collection(s), it NO LONGER falsely shows "Active Pack"!
   */
  getInstalledPresets() {
    const raw = this.getPref("installed_presets") || "";
    const stored = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const existingColIds = new Set(this.getCollections().map((c) => c.id));
    const active = stored.filter((key) => {
      const expectedCols = PRESET_COLLECTION_MAP[key];
      if (!expectedCols || expectedCols.length === 0) return true;
      return expectedCols.some((cid) => existingColIds.has(cid));
    });
    if (active.length !== stored.length) {
      this.setPref("installed_presets", active.join(","));
    }
    return active;
  }

  markPresetInstalled(key) {
    const list = this.getInstalledPresets();
    if (!list.includes(key)) list.push(key);
    this.setPref("installed_presets", list.join(","));
  }

  getCategories() {
    return this.conn
      .prepare("SELECT id, name, color, monthly_limit FROM v2_categories ORDER BY name ASC")
      .all()
      .map((r) => ({
        id: r.id,
        name: r.name,
        color: r.color,
        monthly_limit: r.monthly_limit == null ? null : Number(r.monthly_limit),
      }));
  }

  upsertCategory(c) {
    this.conn
      .prepare(
        `INSERT INTO v2_categories(id, name, color, monthly_limit) VALUES(?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, color=excluded.color, monthly_limit=excluded.monthly_limit`
      )
      .run(c.id, c.name, c.color, c.monthly_limit == null ? null : Math.trunc(c.monthly_limit));
  }

  deleteCategory(id) {
    this.conn.prepare("DELETE FROM v2_categories WHERE id = ?").run(id);
  }

  getExpenses() {
    return this.conn
      .prepare(
        "SELECT id, title, category_id, amount, date, notes, linked_item_id, tax_deductible, account_id, project, reimbursable FROM v2_expenses ORDER BY date DESC, rowid DESC"
      )
      .all()
      .map((r) => ({
        id: r.id,
        title: r.title,
        category_id: r.category_id,
        amount: Number(r.amount),
        date: Number(r.date),
        notes: r.notes || "",
        linked_item_id: r.linked_item_id ?? null,
        tax_deductible: Number(r.tax_deductible) !== 0,
        account_id: r.account_id || "acc_main",
        project: r.project || "",
        reimbursable: Number(r.reimbursable) !== 0,
      }));
  }

  upsertExpense(e) {
    this.conn
      .prepare(
        `INSERT INTO v2_expenses(id, title, category_id, amount, date, notes, linked_item_id, tax_deductible, account_id, project, reimbursable)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title=excluded.title, category_id=excluded.category_id, amount=excluded.amount,
           date=excluded.date, notes=excluded.notes, linked_item_id=excluded.linked_item_id,
           tax_deductible=excluded.tax_deductible, account_id=excluded.account_id,
           project=excluded.project, reimbursable=excluded.reimbursable`
      )
      .run(
        e.id,
        e.title,
        e.category_id,
        Math.trunc(e.amount),
        Math.trunc(e.date),
        e.notes || "",
        e.linked_item_id ?? null,
        e.tax_deductible ? 1 : 0,
        e.account_id || "acc_main",
        e.project || "",
        e.reimbursable ? 1 : 0
      );
  }

  deleteExpense(id) {
    this.conn.prepare("DELETE FROM v2_expenses WHERE id = ?").run(id);
  }

  deleteExpenseForItem(itemId, itemHint = null, colNameHint = null) {
    const linkedRows = this.conn
      .prepare("SELECT id FROM v2_expenses WHERE linked_item_id = ?")
      .all(itemId);
    for (const r of linkedRows) {
      this.conn.prepare("DELETE FROM v2_expenses WHERE id = ?").run(r.id);
      this.recordDeletedId(r.id);
    }
    // Also clean up any legacy unlinked transaction matching exact collection item title + price + collection note
    if (linkedRows.length === 0 && itemHint && itemHint.name && Number(itemHint.price || 0) > 0) {
      const negPrice = -Math.abs(Math.trunc(Number(itemHint.price)));
      const legacyRows = this.conn
        .prepare(
          "SELECT id, notes FROM v2_expenses WHERE (linked_item_id IS NULL OR linked_item_id = '') AND lower(title) = lower(?) AND amount = ?"
        )
        .all(String(itemHint.name).trim(), negPrice);
      const colLow = String(colNameHint || "").trim().toLowerCase();
      for (const r of legacyRows) {
        const noteLow = String(r.notes || "").toLowerCase();
        if (!colLow || noteLow.includes(colLow)) {
          this.conn.prepare("DELETE FROM v2_expenses WHERE id = ?").run(r.id);
          this.recordDeletedId(r.id);
        }
      }
    }
  }

  getMonthlyBudgets() {
    const out = {};
    for (const r of this.conn.prepare("SELECT month, amount FROM v2_monthly_budgets").all()) {
      out[r.month] = Number(r.amount);
    }
    return out;
  }

  setMonthlyBudget(ym, amount) {
    this.conn
      .prepare(
        "INSERT INTO v2_monthly_budgets(month, amount) VALUES(?, ?) ON CONFLICT(month) DO UPDATE SET amount=excluded.amount"
      )
      .run(ym, Math.trunc(amount));
  }

  getCollections() {
    return this.conn
      .prepare(
        "SELECT id, name, description, color, default_category_id, default_monthly_budget, sector, wishlist_label, owned_label, status_options FROM v2_collections ORDER BY rowid ASC"
      )
      .all()
      .map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description || "",
        color: r.color,
        default_category_id: r.default_category_id,
        default_monthly_budget: Number(r.default_monthly_budget),
        sector: r.sector || "General",
        wishlist_label: r.wishlist_label || "Wishlist",
        owned_label: r.owned_label || "Owned",
        status_options: parseStatusOptions(r.status_options),
      }));
  }

  upsertCollection(c) {
    const opts = Array.isArray(c.status_options) && c.status_options.length > 0
      ? c.status_options
      : DEFAULT_STATUS_OPTIONS;
    this.conn
      .prepare(
        `INSERT INTO v2_collections(id, name, description, color, default_category_id, default_monthly_budget, sector, wishlist_label, owned_label, status_options)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name=excluded.name, description=excluded.description, color=excluded.color,
           default_category_id=excluded.default_category_id, default_monthly_budget=excluded.default_monthly_budget,
           sector=excluded.sector, wishlist_label=excluded.wishlist_label, owned_label=excluded.owned_label,
           status_options=excluded.status_options`
      )
      .run(
        c.id,
        c.name,
        c.description || "",
        c.color,
        c.default_category_id,
        Math.trunc(c.default_monthly_budget || 0),
        c.sector || "General",
        c.wishlist_label || opts[0] || "Wishlist",
        c.owned_label || opts[1] || "Owned",
        JSON.stringify(opts)
      );
  }

  deleteCollection(id) {
    const col = this.conn.prepare("SELECT name FROM v2_collections WHERE id = ?").get(id);
    const items = this.conn
      .prepare("SELECT id, name, price FROM v2_collection_items WHERE collection_id = ?")
      .all(id);
    for (const it of items) {
      this.deleteExpenseForItem(it.id, it, col?.name || "");
      this.recordDeletedId(it.id);
    }
    this.conn.prepare("DELETE FROM v2_collection_items WHERE collection_id = ?").run(id);
    this.conn.prepare("DELETE FROM v2_collection_month_budgets WHERE collection_id = ?").run(id);
    this.conn.prepare("DELETE FROM v2_collections WHERE id = ?").run(id);
    this.recordDeletedId(id);
    // Re-sync installed presets immediately
    this.getInstalledPresets();
  }

  getCollectionItems() {
    const normalizeStatus = (s) => {
      const low = String(s || "Wishlist").trim();
      if (low.toLowerCase() === "wishlist") return "Wishlist";
      if (low.toLowerCase() === "purchased") return "Purchased";
      if (low.toLowerCase() === "owned") return "Owned";
      if (low.toLowerCase() === "gifted") return "Gifted";
      if (low.toLowerCase() === "refunded") return "Refunded";
      return low;
    };
    return this.conn
      .prepare(
        "SELECT id, collection_id, name, price, subtitle, notes, status, purchased_month, purchased_date FROM v2_collection_items ORDER BY rowid DESC"
      )
      .all()
      .map((r) => ({
        id: r.id,
        collection_id: r.collection_id,
        name: r.name,
        price: Number(r.price),
        subtitle: r.subtitle || "",
        notes: r.notes || "",
        status: normalizeStatus(r.status),
        purchased_month: r.purchased_month ?? null,
        purchased_date: r.purchased_date == null ? null : Number(r.purchased_date),
      }));
  }

  resolvePurchaseDate(purchasedMonth, existingDate) {
    if (existingDate && Number(existingDate) > 19000101) {
      return Math.trunc(Number(existingDate));
    }
    const cur = currentMonthKey();
    const curYm = monthAsYm(cur);
    if (purchasedMonth && /^\d{4}-\d{2}$/.test(purchasedMonth)) {
      if (purchasedMonth === curYm) return todayIntDate();
      const [yStr, mStr] = purchasedMonth.split("-");
      const y = Number(yStr);
      const m = Number(mStr);
      const day = Math.min(15, daysInMonth({ year: y, month: m }));
      return y * 10000 + m * 100 + day;
    }
    return todayIntDate();
  }

  syncLinkedExpenseForItem(it) {
    const statusLow = String(it.status || "").trim().toLowerCase();
    const priceCents = Math.abs(Math.trunc(Number(it.price || 0)));

    if (statusLow !== "purchased" || priceCents <= 0) {
      this.deleteExpenseForItem(it.id);
      return;
    }

    const col = this.getCollections().find((c) => c.id === it.collection_id);
    const cats = this.getCategories();
    const validCatId =
      (col && cats.some((c) => c.id === col.default_category_id)
        ? col.default_category_id
        : null) ||
      cats.find((c) => c.name.toLowerCase() !== "income")?.id ||
      cats[0]?.id ||
      "cat_general";

    const date = this.resolvePurchaseDate(it.purchased_month, it.purchased_date);
    const colName = col ? col.name : "Collection";
    const notes = it.subtitle ? `${colName} • ${it.subtitle}` : colName;
    const project = col && col.sector && col.sector !== "General" ? col.sector : "";

    const existing = this.conn
      .prepare(
        "SELECT id, tax_deductible, account_id, reimbursable FROM v2_expenses WHERE linked_item_id = ? LIMIT 1"
      )
      .get(it.id);

    this.upsertExpense({
      id: existing ? existing.id : crypto.randomUUID(),
      title: it.name,
      category_id: validCatId,
      amount: -priceCents,
      date,
      notes,
      linked_item_id: it.id,
      tax_deductible: existing ? Boolean(existing.tax_deductible) : false,
      account_id: (existing && existing.account_id) || "acc_main",
      project,
      reimbursable: existing ? Boolean(existing.reimbursable) : false,
    });
  }

  /** Backfill any existing Purchased collection items that are missing their linked debit in v2_expenses. */
  syncAllPurchasedCollectionItems() {
    const items = this.getCollectionItems();
    for (const it of items) {
      if (String(it.status || "").toLowerCase() === "purchased" && it.price > 0) {
        const pm = it.purchased_month || monthAsYm(currentMonthKey());
        const pd = this.resolvePurchaseDate(pm, it.purchased_date);
        if (!it.purchased_month || !it.purchased_date) {
          this.conn
            .prepare(
              "UPDATE v2_collection_items SET purchased_month = ?, purchased_date = ? WHERE id = ?"
            )
            .run(pm, pd, it.id);
        }
        this.syncLinkedExpenseForItem({ ...it, purchased_month: pm, purchased_date: pd });
      }
    }
  }

  upsertCollectionItem(it) {
    const statusStr = String(it.status || "Wishlist").trim();
    const low = statusStr.toLowerCase();
    const isPurchased = low === "purchased";
    const isReverted = [
      "refunded",
      "wishlist",
      "returned",
      "cancelled",
      "planned",
    ].includes(low);

    const purchasedMonth = isPurchased
      ? it.purchased_month || monthAsYm(currentMonthKey())
      : isReverted
      ? null
      : it.purchased_month ?? null;
    const purchasedDate = isPurchased
      ? this.resolvePurchaseDate(purchasedMonth, it.purchased_date)
      : isReverted
      ? null
      : it.purchased_date == null
      ? null
      : Math.trunc(it.purchased_date);

    this.conn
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
        statusStr,
        purchasedMonth,
        purchasedDate
      );

    // Keep v2_expenses 100% synchronized so all Dashboard/Analytics charts reflect collection purchases immediately!
    this.syncLinkedExpenseForItem({
      ...it,
      status: statusStr,
      purchased_month: purchasedMonth,
      purchased_date: purchasedDate,
    });
  }

  deleteCollectionItem(id) {
    const item = this.conn
      .prepare("SELECT id, collection_id, name, price FROM v2_collection_items WHERE id = ?")
      .get(id);
    const col = item
      ? this.conn.prepare("SELECT name FROM v2_collections WHERE id = ?").get(item.collection_id)
      : null;
    this.deleteExpenseForItem(id, item || null, col?.name || "");
    this.conn.prepare("DELETE FROM v2_collection_items WHERE id = ?").run(id);
    this.recordDeletedId(id);
  }

  getCollectionMonthBudgets() {
    const out = {};
    for (const r of this.conn
      .prepare("SELECT collection_id, month, amount FROM v2_collection_month_budgets")
      .all()) {
      out[`${r.collection_id}|${r.month}`] = Number(r.amount);
    }
    return out;
  }

  setCollectionMonthBudget(collectionId, ym, amount) {
    this.conn
      .prepare(
        `INSERT INTO v2_collection_month_budgets(collection_id, month, amount) VALUES(?, ?, ?)
         ON CONFLICT(collection_id, month) DO UPDATE SET amount=excluded.amount`
      )
      .run(collectionId, ym, Math.trunc(amount));
  }

  purchaseItemInMonth(itemId, collectionId, year, month) {
    const item = this.getCollectionItems().find((i) => i.id === itemId);
    const col = this.getCollections().find((c) => c.id === collectionId);
    if (!item || !col) throw new Error("Item or collection not found");

    const mk = { year, month };
    const ym = monthAsYm(mk);
    const cur = currentMonthKey();
    const date =
      year === cur.year && month === cur.month
        ? todayIntDate()
        : year * 10000 + month * 100 + Math.min(15, daysInMonth(mk));

    this.upsertCollectionItem({
      ...item,
      status: "Purchased",
      purchased_month: ym,
      purchased_date: date,
    });
  }

  unpurchaseItem(itemId) {
    const item = this.getCollectionItems().find((i) => i.id === itemId);
    if (!item) throw new Error("Item not found");
    this.upsertCollectionItem({
      ...item,
      status: "Wishlist",
      purchased_month: null,
      purchased_date: null,
    });
    this.deleteExpenseForItem(item.id);
  }

  getGoals() {
    return this.conn
      .prepare("SELECT id, name, target_amount, saved_amount, color, note FROM v2_goals ORDER BY rowid ASC")
      .all()
      .map((r) => ({
        id: r.id,
        name: r.name,
        target_amount: Number(r.target_amount),
        saved_amount: Number(r.saved_amount),
        color: r.color,
        note: r.note || "",
      }));
  }

  upsertGoal(g) {
    this.conn
      .prepare(
        `INSERT INTO v2_goals(id, name, target_amount, saved_amount, color, note) VALUES(?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name=excluded.name, target_amount=excluded.target_amount, saved_amount=excluded.saved_amount,
           color=excluded.color, note=excluded.note`
      )
      .run(
        g.id,
        g.name,
        Math.trunc(g.target_amount),
        Math.trunc(g.saved_amount || 0),
        g.color,
        g.note || ""
      );
  }

  deleteGoal(id) {
    this.conn.prepare("DELETE FROM v2_goals WHERE id = ?").run(id);
  }

  getSubscriptions() {
    return this.conn
      .prepare(
        "SELECT id, name, amount, category_id, billing_day, active, auto_pay, paid_months FROM v2_subscriptions ORDER BY billing_day ASC"
      )
      .all()
      .map((r) => {
        let paidMonths = [];
        try {
          const parsed = JSON.parse(r.paid_months || "[]");
          if (Array.isArray(parsed)) paidMonths = parsed.map(String);
        } catch {
          paidMonths = [];
        }
        return {
          id: r.id,
          name: r.name,
          amount: Number(r.amount),
          category_id: r.category_id,
          billing_day: Number(r.billing_day),
          active: Number(r.active) !== 0,
          auto_pay: Number(r.auto_pay || 0) !== 0,
          paid_months: paidMonths,
        };
      });
  }

  upsertSubscription(s) {
    const paidMonths = Array.isArray(s.paid_months) ? s.paid_months : [];
    this.conn
      .prepare(
        `INSERT INTO v2_subscriptions(id, name, amount, category_id, billing_day, active, auto_pay, paid_months)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name=excluded.name, amount=excluded.amount, category_id=excluded.category_id,
           billing_day=excluded.billing_day, active=excluded.active,
           auto_pay=excluded.auto_pay, paid_months=excluded.paid_months`
      )
      .run(
        s.id,
        s.name,
        Math.trunc(s.amount),
        s.category_id,
        Math.trunc(s.billing_day || 1),
        s.active ? 1 : 0,
        s.auto_pay ? 1 : 0,
        JSON.stringify(paidMonths)
      );
  }

  paySubscriptionForMonth(subId, year, month) {
    const sub = this.getSubscriptions().find((x) => x.id === subId);
    if (!sub) throw new Error("Recurring bill not found");
    const mk = { year, month };
    const ym = monthAsYm(mk);
    if (sub.paid_months.includes(ym)) {
      return false; // Already paid for this month — prevent double payment!
    }
    const day = Math.min(sub.billing_day, daysInMonth(mk));
    const date = year * 10000 + month * 100 + day;
    const accId = this.getAccounts()[0]?.id || "acc_main";

    this.upsertExpense({
      id: crypto.randomUUID(),
      title: sub.name,
      category_id: sub.category_id,
      amount: -Math.abs(sub.amount),
      date,
      notes: sub.auto_pay ? `Auto-paid recurring bill (${ym})` : `Recurring bill paid (${ym})`,
      linked_item_id: null,
      tax_deductible: false,
      account_id: accId,
      project: "",
      reimbursable: false,
    });

    const nextPaid = Array.from(new Set([...sub.paid_months, ym]));
    this.upsertSubscription({ ...sub, paid_months: nextPaid });
    return true;
  }

  /** Automatically pays due recurring bills that have Auto-Pay enabled for the current month. */
  processAutoPaySubscriptions() {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const todayDay = now.getDate();
    const ym = monthAsYm({ year, month });
    for (const sub of this.getSubscriptions()) {
      if (sub.active && sub.auto_pay && todayDay >= sub.billing_day && !sub.paid_months.includes(ym)) {
        this.paySubscriptionForMonth(sub.id, year, month);
      }
    }
  }

  deleteSubscription(id) {
    this.conn.prepare("DELETE FROM v2_subscriptions WHERE id = ?").run(id);
  }

  getAccounts() {
    return this.conn
      .prepare("SELECT id, name, account_type, opening_balance, notes FROM v2_accounts ORDER BY rowid ASC")
      .all()
      .map((r) => ({
        id: r.id,
        name: r.name,
        account_type: r.account_type || "Bank",
        opening_balance: Number(r.opening_balance),
        notes: r.notes || "",
      }));
  }

  upsertAccount(a) {
    this.conn
      .prepare(
        `INSERT INTO v2_accounts(id, name, account_type, opening_balance, notes) VALUES(?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name=excluded.name, account_type=excluded.account_type,
           opening_balance=excluded.opening_balance, notes=excluded.notes`
      )
      .run(a.id, a.name, a.account_type || "Bank", Math.trunc(a.opening_balance || 0), a.notes || "");
  }

  deleteAccount(id) {
    if (id === "acc_main") return;
    this.conn.prepare("UPDATE v2_expenses SET account_id = 'acc_main' WHERE account_id = ?").run(id);
    this.conn.prepare("DELETE FROM v2_accounts WHERE id = ?").run(id);
  }

  getInvoices() {
    return this.conn
      .prepare(
        `SELECT id, invoice_number, client_name, client_email, client_address, project,
                amount, issue_date, due_date, status, notes, linked_expense_id,
                items_json, tax_pct, discount_pct, payment_terms
         FROM v2_invoices ORDER BY due_date DESC, rowid DESC`
      )
      .all()
      .map((r) => {
        let items = [];
        try {
          const parsed = JSON.parse(r.items_json || "[]");
          if (Array.isArray(parsed)) items = parsed;
        } catch {
          items = [];
        }
        return {
          id: r.id,
          invoice_number: r.invoice_number,
          client_name: r.client_name,
          client_email: r.client_email || "",
          client_address: r.client_address || "",
          project: r.project || "",
          amount: Number(r.amount),
          issue_date: Number(r.issue_date || r.due_date || todayIntDate()),
          due_date: Number(r.due_date),
          status: r.status || "Draft",
          notes: r.notes || "",
          linked_expense_id: r.linked_expense_id ?? null,
          items,
          tax_pct: Number(r.tax_pct || 0),
          discount_pct: Number(r.discount_pct || 0),
          payment_terms: r.payment_terms || "",
        };
      });
  }

  upsertInvoice(inv) {
    const itemsJson = JSON.stringify(Array.isArray(inv.items) ? inv.items : []);
    this.conn
      .prepare(
        `INSERT INTO v2_invoices(
           id, invoice_number, client_name, client_email, client_address, project,
           amount, issue_date, due_date, status, notes, linked_expense_id,
           items_json, tax_pct, discount_pct, payment_terms
         )
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           invoice_number=excluded.invoice_number, client_name=excluded.client_name,
           client_email=excluded.client_email, client_address=excluded.client_address,
           project=excluded.project, amount=excluded.amount,
           issue_date=excluded.issue_date, due_date=excluded.due_date,
           status=excluded.status, notes=excluded.notes, linked_expense_id=excluded.linked_expense_id,
           items_json=excluded.items_json, tax_pct=excluded.tax_pct,
           discount_pct=excluded.discount_pct, payment_terms=excluded.payment_terms`
      )
      .run(
        inv.id,
        inv.invoice_number,
        inv.client_name,
        inv.client_email || "",
        inv.client_address || "",
        inv.project || "",
        Math.trunc(inv.amount),
        inv.issue_date ? Math.trunc(inv.issue_date) : todayIntDate(),
        inv.due_date ? Math.trunc(inv.due_date) : 0,
        inv.status || "Draft",
        inv.notes || "",
        inv.linked_expense_id ?? null,
        itemsJson,
        Number(inv.tax_pct || 0),
        Number(inv.discount_pct || 0),
        inv.payment_terms || ""
      );
  }

  deleteInvoice(id) {
    const existing = this.getInvoices().find((i) => i.id === id);
    if (existing && existing.linked_expense_id) {
      this.deleteExpense(existing.linked_expense_id);
    }
    this.conn.prepare("DELETE FROM v2_invoices WHERE id = ?").run(id);
  }

  markInvoicePaid(id) {
    const inv = this.getInvoices().find((i) => i.id === id);
    if (!inv) throw new Error("Invoice not found");
    if (inv.status === "Paid") return;

    const cats = this.getCategories();
    const incomeCat =
      cats.find(
        (c) =>
          c.name.toLowerCase().includes("income") ||
          c.name.toLowerCase().includes("revenue") ||
          c.name.toLowerCase().includes("sales")
      )?.id ||
      cats[0]?.id ||
      "cat_income";

    const expId = crypto.randomUUID();
    this.upsertExpense({
      id: expId,
      title: `Invoice ${inv.invoice_number} — ${inv.client_name}`,
      category_id: incomeCat,
      amount: Math.abs(inv.amount),
      date: todayIntDate(),
      notes: inv.notes || "Invoice payment received",
      linked_item_id: null,
      tax_deductible: false,
      account_id: "acc_main",
      project: inv.project || "",
      reimbursable: false,
    });
    this.upsertInvoice({ ...inv, status: "Paid", linked_expense_id: expId });
  }

  unmarkInvoicePaid(id) {
    const inv = this.getInvoices().find((i) => i.id === id);
    if (!inv) throw new Error("Invoice not found");
    if (inv.linked_expense_id) {
      this.deleteExpense(inv.linked_expense_id);
    }
    this.upsertInvoice({ ...inv, status: "Sent", linked_expense_id: null });
  }

  clearAll() {
    this.conn.exec(`
      DELETE FROM v2_expenses;
      DELETE FROM v2_collection_items;
      DELETE FROM v2_collection_month_budgets;
      DELETE FROM v2_collections;
      DELETE FROM v2_monthly_budgets;
      DELETE FROM v2_categories;
      DELETE FROM v2_goals;
      DELETE FROM v2_subscriptions;
      DELETE FROM v2_invoices;
    `);
  }

  backupTo(destPath) {
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    this.conn.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    fs.copyFileSync(this.path, destPath);
  }

  restoreFrom(srcPath) {
    this.conn.close();
    fs.copyFileSync(srcPath, this.path);
    for (const suffix of ["-wal", "-shm"]) {
      const p = this.path + suffix;
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    this.conn = new DatabaseSync(this.path);
    this.initSchema();
  }

  /**
   * 9 Universal Industry & Sector Presets (Non-destructive additive packs, ZERO fake transactions!)
   */
  applyPreset(presetKey) {
    if (!this.getPref("gemini_api_key")) {
      this.setPref("gemini_api_key", DEFAULT_GEMINI_KEY);
    }

    if (presetKey === "personal_gamer") {
      for (const [id, name, color, lim] of [
        ["cat_games", "Games", "#F8FAFC", 15000],
        ["cat_food", "Food & Coffee", "#CBD5E1", 45000],
        ["cat_bills", "Rent & Bills", "#94A3B8", 125000],
        ["cat_tech", "Tech & Gear", "#64748B", 25000],
        ["cat_shop", "Shopping", "#475569", 20000],
        ["cat_subs", "Subscriptions", "#E2E8F0", 8000],
        ["cat_income", "Income", "#F1F5F9", null],
      ]) {
        this.upsertCategory({ id, name, color, monthly_limit: lim });
      }
      this.upsertCollection({
        id: "col_games",
        name: "Game Library",
        description: "Track games with prices — plan & buy out of your monthly allowance",
        color: "#F8FAFC",
        default_category_id: "cat_games",
        default_monthly_budget: 15000,
        sector: "Gaming & Entertainment",
        wishlist_label: "Wishlist",
        owned_label: "Owned",
        status_options: ["Wishlist", "Owned", "Purchased", "Gifted", "Refunded", "Pre-Ordered"],
      });
      this.upsertCollection({
        id: "col_tech",
        name: "Tech & Desk Setup",
        description: "Hardware wishlist & upgrades planned across months",
        color: "#94A3B8",
        default_category_id: "cat_tech",
        default_monthly_budget: 25000,
        sector: "Hardware & Tech",
        wishlist_label: "Wishlist",
        owned_label: "Owned",
        status_options: ["Wishlist", "Owned", "Purchased", "Gifted", "Refunded", "Sold"],
      });
    } else if (presetKey === "freelancer_creator") {
      for (const [id, name, color, lim] of [
        ["cat_clients", "Client Income", "#F8FAFC", null],
        ["cat_saas", "Software & SaaS", "#CBD5E1", 35000],
        ["cat_gear", "Studio & Gear", "#94A3B8", 60000],
        ["cat_tax", "Tax Reserve", "#64748B", 80000],
        ["cat_living", "Living & Food", "#475569", 110000],
      ]) {
        this.upsertCategory({ id, name, color, monthly_limit: lim });
      }
      this.upsertCollection({
        id: "col_gear",
        name: "Studio Gear & Tools",
        description: "Camera, audio & production upgrades funded month by month",
        color: "#CBD5E1",
        default_category_id: "cat_gear",
        default_monthly_budget: 50000,
        sector: "Creator & Media Studio",
        wishlist_label: "Planned",
        owned_label: "In Studio",
        status_options: ["Planned", "In Studio", "Purchased", "Rented", "Gifted", "Refunded"],
      });
    } else if (presetKey === "small_business") {
      for (const [id, name, color, lim] of [
        ["cat_rev", "Revenue", "#F8FAFC", null],
        ["cat_cloud", "Cloud & Infra", "#CBD5E1", 150000],
        ["cat_mkt", "Marketing & Ads", "#94A3B8", 200000],
        ["cat_ops", "Operations", "#64748B", 180000],
        ["cat_equip", "Equipment", "#475569", 250000],
      ]) {
        this.upsertCategory({ id, name, color, monthly_limit: lim });
      }
      this.upsertCollection({
        id: "col_assets",
        name: "Equipment & Procurement",
        description: "Planned hardware, licenses & vendor assets by month",
        color: "#94A3B8",
        default_category_id: "cat_equip",
        default_monthly_budget: 250000,
        sector: "Business Operations",
        wishlist_label: "To Procure",
        owned_label: "Deployed",
        status_options: ["To Procure", "Deployed", "Purchased", "Leased", "Returned", "Retired"],
      });
    } else if (presetKey === "student") {
      for (const [id, name, color, lim] of [
        ["cat_allow", "Allowance / Job", "#F8FAFC", null],
        ["cat_food_stu", "Food & Snacks", "#CBD5E1", 28000],
        ["cat_books", "Books & Courses", "#94A3B8", 12000],
        ["cat_fun", "Campus & Hangouts", "#64748B", 15000],
        ["cat_transit", "Transit & Dorm", "#475569", 20000],
      ]) {
        this.upsertCategory({ id, name, color, monthly_limit: lim });
      }
      this.upsertCollection({
        id: "col_student",
        name: "Books & Courses",
        description: "Track study materials, textbooks & courses within allowance",
        color: "#CBD5E1",
        default_category_id: "cat_books",
        default_monthly_budget: 10000,
        sector: "Education & Study",
        wishlist_label: "Wishlist",
        owned_label: "Owned",
        status_options: ["Wishlist", "Owned", "Purchased", "Borrowed", "Gifted", "Refunded"],
      });
    } else if (presetKey === "retail_ecom") {
      for (const [id, name, color, lim] of [
        ["cat_sales", "Store Sales", "#F8FAFC", null],
        ["cat_cogs", "Inventory & COGS", "#CBD5E1", 300000],
        ["cat_ship", "Shipping & Logistics", "#94A3B8", 80000],
        ["cat_ads", "Paid Ads & Promo", "#64748B", 120000],
        ["cat_pack", "Packaging & Store", "#475569", 50000],
      ]) {
        this.upsertCategory({ id, name, color, monthly_limit: lim });
      }
      this.upsertCollection({
        id: "col_inventory",
        name: "Inventory & Supplier Orders",
        description: "Plan SKU restocks & supplier batches against monthly capital",
        color: "#E2E8F0",
        default_category_id: "cat_cogs",
        default_monthly_budget: 300000,
        sector: "Retail & E-Commerce",
        wishlist_label: "To Restock",
        owned_label: "In Stock",
        status_options: ["To Restock", "In Stock", "Purchased", "Sample", "Returned", "Sold Out"],
      });
    } else if (presetKey === "family_home") {
      for (const [id, name, color, lim] of [
        ["cat_hh_inc", "Household Income", "#F8FAFC", null],
        ["cat_groceries", "Groceries & Market", "#CBD5E1", 70000],
        ["cat_utilities", "Home & Utilities", "#94A3B8", 140000],
        ["cat_health", "Healthcare & Wellness", "#64748B", 35000],
        ["cat_edu", "Family & Education", "#475569", 45000],
      ]) {
        this.upsertCategory({ id, name, color, monthly_limit: lim });
      }
      this.upsertCollection({
        id: "col_home",
        name: "Home Upgrades & Appliances",
        description: "Plan furniture, repairs & home projects month by month",
        color: "#CBD5E1",
        default_category_id: "cat_utilities",
        default_monthly_budget: 60000,
        sector: "Household & Real Estate",
        wishlist_label: "Planned",
        owned_label: "Owned",
        status_options: ["Planned", "Owned", "Purchased", "Gifted", "Refunded", "Warranty"],
      });
    } else if (presetKey === "healthcare_clinic") {
      for (const [id, name, color, lim] of [
        ["cat_med_inc", "Patient & Clinic Fees", "#F8FAFC", null],
        ["cat_med_sup", "Medical Supplies", "#CBD5E1", 180000],
        ["cat_med_lab", "Lab & Diagnostics", "#94A3B8", 120000],
        ["cat_med_ins", "Compliance & Insurance", "#64748B", 90000],
      ]) {
        this.upsertCategory({ id, name, color, monthly_limit: lim });
      }
      this.upsertCollection({
        id: "col_clinic",
        name: "Clinical Equipment & Stock",
        description: "Track diagnostic gear, consumables & vendor replenishments",
        color: "#CBD5E1",
        default_category_id: "cat_med_sup",
        default_monthly_budget: 150000,
        sector: "Healthcare & Clinic",
        wishlist_label: "Requisition",
        owned_label: "On Hand",
        status_options: ["Requisition", "On Hand", "Purchased", "Loaned", "Returned", "Expired"],
      });
    } else if (presetKey === "real_estate") {
      for (const [id, name, color, lim] of [
        ["cat_re_rent", "Rental Income", "#F8FAFC", null],
        ["cat_re_maint", "Repairs & Maintenance", "#CBD5E1", 100000],
        ["cat_re_tax", "Property Tax & HOA", "#94A3B8", 150000],
        ["cat_re_reno", "Renovations", "#64748B", 250000],
      ]) {
        this.upsertCategory({ id, name, color, monthly_limit: lim });
      }
      this.upsertCollection({
        id: "col_property",
        name: "Property Renovations & Fixtures",
        description: "Track unit upgrades, appliances & contractor materials",
        color: "#94A3B8",
        default_category_id: "cat_re_reno",
        default_monthly_budget: 200000,
        sector: "Real Estate & Property",
        wishlist_label: "Planned",
        owned_label: "Installed",
        status_options: ["Planned", "Installed", "Purchased", "Warranty", "Refunded", "Pending Quote"],
      });
    } else if (presetKey === "hospitality_food") {
      for (const [id, name, color, lim] of [
        ["cat_fb_sales", "Cafe / Restaurant Sales", "#F8FAFC", null],
        ["cat_fb_ing", "Ingredients & Produce", "#CBD5E1", 220000],
        ["cat_fb_eq", "Kitchen Equipment", "#94A3B8", 120000],
        ["cat_fb_staff", "Staff & Operations", "#64748B", 300000],
      ]) {
        this.upsertCategory({ id, name, color, monthly_limit: lim });
      }
      this.upsertCollection({
        id: "col_kitchen",
        name: "Kitchen & Bar Equipment",
        description: "Plan appliances, tableware & supplier bulk orders",
        color: "#E2E8F0",
        default_category_id: "cat_fb_eq",
        default_monthly_budget: 120000,
        sector: "Food & Hospitality",
        wishlist_label: "To Order",
        owned_label: "In Kitchen",
        status_options: ["To Order", "In Kitchen", "Purchased", "Leased", "Returned", "Spares"],
      });
    } else {
      throw new Error(`Unknown preset: ${presetKey}`);
    }

    this.markPresetInstalled(presetKey);
  }

  seedCleanDefaults() {
    this.clearAll();
    this.setPref("default_monthly_budget", "250000");
    this.setPref("currency", detectLocationCurrency());
    this.setPref("theme", "dark");
    this.setPref("tax_rate_pct", "20");
    this.setPref("installed_presets", "");
    this.setPref("auto_backup_days", "7");
    const detectedDrive = detectGoogleDriveFolder();
    if (detectedDrive) {
      this.setPref("auto_backup_dir", detectedDrive);
    }
    if (!this.getPref("gemini_api_key")) {
      this.setPref("gemini_api_key", DEFAULT_GEMINI_KEY);
    }
    this.applyPreset("personal_gamer");
  }

  seedBlank() {
    this.clearAll();
    this.setPref("default_monthly_budget", "200000");
    this.setPref("installed_presets", "");
    for (const [id, name, color] of [
      ["cat_general", "General", "#F8FAFC"],
      ["cat_food", "Food", "#CBD5E1"],
      ["cat_bills", "Bills", "#94A3B8"],
      ["cat_work", "Work & Business", "#64748B"],
      ["cat_income", "Income", "#E2E8F0"],
    ]) {
      this.upsertCategory({ id, name, color, monthly_limit: null });
    }
  }

  buildStatePayload() {
    const geminiKey = getPublisherConfig().geminiApiKey || this.getPref("gemini_api_key") || "";
    const theme = this.getPref("theme") === "light" ? "light" : "dark";
    let currency = this.getPref("currency");
    if (!currency) {
      currency = detectLocationCurrency();
      this.setPref("currency", currency);
    }
    const privacyMode = this.getPref("privacy_mode") === "1";
    const defaultMonthlyBudget = Number(this.getPref("default_monthly_budget") || 250000);
    const taxRatePct = Number(this.getPref("tax_rate_pct") || 20);
    const autoBackupDays = Number(this.getPref("auto_backup_days") || 0);
    const autoBackupDir =
      this.getPref("auto_backup_dir") || detectGoogleDriveFolder() || defaultBackupDir();
    const lastBackupAt = this.getPref("last_backup_at") || "";
    const gdriveToken = this.getPref("gdrive_access_token") || "";
    const gdriveRefresh = this.getPref("gdrive_refresh_token") || "";
    const gdriveEmail = this.getPref("gdrive_email") || "";
    const pubOAuth = getPublisherGoogleOAuth();
    const gdriveClientId = pubOAuth.clientId || this.getPref("gdrive_client_id") || "";
    const gdriveConnected = Boolean(gdriveRefresh || gdriveToken);
    let authUser = null;
    try {
      const rawAuth = this.getPref("auth_user_json");
      if (rawAuth) authUser = JSON.parse(rawAuth);
    } catch {
      authUser = null;
    }
    const updateRepo = DEFAULT_UPDATE_REPO;
    let dbSizeBytes = 0;
    try {
      dbSizeBytes = fs.statSync(this.path).size;
    } catch {
      dbSizeBytes = 0;
    }

    const linkedPhoneId = this.getPref("linked_phone_id") || "";
    const linkedPhone = linkedPhoneId
      ? {
          id: linkedPhoneId,
          name: this.getPref("linked_phone_name") || "Android Phone",
          linkedAt: this.getPref("linked_phone_at") || "",
          lastSync: this.getPref("linked_phone_last_sync") || "",
        }
      : null;

    return {
      app_version: getActiveDisplayVersion(),
      update_repo: updateRepo,
      db_path: this.path,
      db_size_bytes: dbSizeBytes,
      theme,
      currency,
      detected_currency: detectLocationCurrency(),
      privacy_mode: privacyMode,
      default_monthly_budget: defaultMonthlyBudget,
      tax_rate_pct: taxRatePct,
      auto_backup_days: autoBackupDays,
      auto_backup_dir: autoBackupDir,
      detected_gdrive_dir: detectGoogleDriveFolder(),
      business_profile: {
        name: this.getPref("business_name") || "",
        email: this.getPref("business_email") || "",
        tax_id: this.getPref("business_tax_id") || "",
        address: this.getPref("business_address") || "",
        default_gst_pct:
          this.getPref("business_gst_pct") !== "" && this.getPref("business_gst_pct") !== null
            ? Number(this.getPref("business_gst_pct"))
            : 18,
      },
      last_backup_at: lastBackupAt,
      gdrive_token_configured: gdriveConnected,
      gdrive_connected: gdriveConnected,
      gdrive_email: gdriveEmail,
      gdrive_client_configured: Boolean(gdriveClientId),
      gdrive_client_id: gdriveClientId,
      auth_user: authUser,
      pin_enabled: Boolean(this.getPref("app_pin_hash")),
      pin_idle_minutes: Number(this.getPref("pin_idle_minutes") || 0),
      pin_lock_on_blur: this.getPref("pin_lock_on_blur") === "1",
      privacy_on_launch: this.getPref("privacy_on_launch") === "1",
      notifications_enabled: this.getPref("notifications_enabled") !== "0",
      linked_phone: linkedPhone,
      gemini_api_key: geminiKey,
      ai_enabled: this.getPref("ai_enabled") !== "0",
      ai_byok_enabled: false,
      ai_plan: ["free", "pro", "business"].includes(this.getPref("ai_plan")) ? this.getPref("ai_plan") : "free",
      ai_plan_billing: "monthly",
      ai_plan_expires_at: this.getPref("ai_plan_expires_at") || "",
      ai_owned_plans: (() => {
        try {
          const parsed = JSON.parse(this.getPref("ai_owned_plans") || "{}");
          return parsed && typeof parsed === "object" ? parsed : {};
        } catch {
          return {};
        }
      })(),
      ai_plan_updated_at: Number(this.getPref("ai_plan_updated_at") || 0),
      prefs_updated_at: Number(this.getPref("prefs_updated_at") || 0),
      ai_usage_ledger: (() => {
        try {
          const parsed = JSON.parse(this.getPref("ai_usage_ledger") || "null");
          if (parsed && parsed.daily && parsed.monthly) return parsed;
        } catch {
          // ignore
        }
        const dDate = this.getPref("ai_daily_date") || "";
        const dCount = Number(this.getPref("ai_daily_count") || 0);
        const mYm = this.getPref("ai_monthly_ym") || "";
        const mCount = Number(this.getPref("ai_monthly_count") || 0);
        return {
          daily: { date: dDate, byDevice: dDate && dCount > 0 ? { desktop: dCount } : {} },
          monthly: { ym: mYm, byDevice: mYm && mCount > 0 ? { desktop: mCount } : {} },
        };
      })(),
      deleted_ids: (() => {
        try {
          const parsed = JSON.parse(this.getPref("deleted_ids") || "{}");
          return parsed && typeof parsed === "object" ? parsed : {};
        } catch {
          return {};
        }
      })(),
      ai_daily_count: Number(this.getPref("ai_daily_count") || 0),
      ai_daily_date: this.getPref("ai_daily_date") || "",
      ai_monthly_count: Number(this.getPref("ai_monthly_count") || 0),
      ai_monthly_ym: this.getPref("ai_monthly_ym") || "",
      razorpay_key_id: this.getPref("razorpay_key_id") || "",
      razorpay_last_payment_id: this.getPref("razorpay_last_payment_id") || "",
      installed_presets: this.getInstalledPresets(),
      categories: this.getCategories(),
      expenses: this.getExpenses(),
      monthly_budgets: this.getMonthlyBudgets(),
      collections: this.getCollections(),
      collection_items: this.getCollectionItems(),
      collection_month_budgets: this.getCollectionMonthBudgets(),
      goals: this.getGoals(),
      subscriptions: this.getSubscriptions(),
      accounts: this.getAccounts(),
      invoices: this.getInvoices(),
      ious: this.getIous(),
    };
  }

  // ---- People & Split Expenses (IOUs) ----
  getIous() {
    return this.conn
      .prepare(
        "SELECT id, person, direction, amount, paid_amount, note, date, due_date, settled, settled_expense_id FROM v2_ious ORDER BY settled ASC, date DESC, rowid DESC"
      )
      .all()
      .map((r) => ({
        id: r.id,
        person: r.person,
        direction: r.direction === "borrowed" ? "borrowed" : "lent",
        amount: Number(r.amount || 0),
        paid_amount: Number(r.paid_amount || 0),
        note: r.note || "",
        date: Number(r.date || todayIntDate()),
        due_date: r.due_date ? Number(r.due_date) : null,
        settled: Number(r.settled || 0) !== 0,
        settled_expense_id: r.settled_expense_id || null,
      }));
  }

  upsertIou(iou) {
    this.conn
      .prepare(
        `INSERT INTO v2_ious(id, person, direction, amount, paid_amount, note, date, due_date, settled, settled_expense_id)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           person=excluded.person, direction=excluded.direction, amount=excluded.amount,
           paid_amount=excluded.paid_amount, note=excluded.note, date=excluded.date,
           due_date=excluded.due_date, settled=excluded.settled, settled_expense_id=excluded.settled_expense_id`
      )
      .run(
        iou.id || crypto.randomUUID(),
        String(iou.person || "").trim() || "Friend",
        iou.direction === "borrowed" ? "borrowed" : "lent",
        Math.max(0, Math.trunc(Number(iou.amount || 0))),
        Math.max(0, Math.trunc(Number(iou.paid_amount || 0))),
        String(iou.note || ""),
        Number(iou.date || todayIntDate()),
        iou.due_date ? Number(iou.due_date) : null,
        iou.settled ? 1 : 0,
        iou.settled_expense_id || null
      );
  }

  deleteIou(id) {
    this.conn.prepare("DELETE FROM v2_ious WHERE id = ?").run(id);
  }

  settleIou(id, payCents) {
    const iou = this.getIous().find((x) => x.id === id);
    if (!iou) throw new Error("IOU record not found.");
    const remaining = Math.max(0, iou.amount - iou.paid_amount);
    const delta = payCents && payCents > 0 ? Math.min(remaining, Math.trunc(payCents)) : remaining;
    if (delta <= 0) return;

    const nextPaid = iou.paid_amount + delta;
    const isNowSettled = nextPaid >= iou.amount;
    const cats = this.getCategories();
    const incomeCat = cats.find((c) => c.name.toLowerCase() === "income")?.id || cats[0]?.id || "cat_general";
    const generalCat = cats.find((c) => c.name.toLowerCase() !== "income")?.id || cats[0]?.id || "cat_general";

    const expId = crypto.randomUUID();
    const isLent = iou.direction === "lent";
    this.upsertExpense({
      id: expId,
      title: isLent ? `Repayment from ${iou.person}` : `Paid back ${iou.person}`,
      category_id: isLent ? incomeCat : generalCat,
      amount: isLent ? delta : -delta,
      date: todayIntDate(),
      notes: iou.note ? `IOU settlement • ${iou.note}` : "IOU settlement",
      linked_item_id: null,
      tax_deductible: false,
      account_id: this.getAccounts()[0]?.id || "acc_main",
      project: "",
      reimbursable: false,
    });

    this.upsertIou({
      ...iou,
      paid_amount: nextPaid,
      settled: isNowSettled,
      settled_expense_id: expId,
    });
  }

  // ---- App Lock PIN (Salted SHA-256) ----
  setAppPin(pin) {
    const clean = String(pin || "").trim();
    if (!/^\d{4,6}$/.test(clean)) {
      throw new Error("PIN must be 4 to 6 digits.");
    }
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.createHash("sha256").update(`${salt}:${clean}`).digest("hex");
    this.setPref("app_pin_hash", `${salt}:${hash}`);
  }

  verifyAppPin(pin) {
    const stored = this.getPref("app_pin_hash") || "";
    if (!stored || !stored.includes(":")) return true;
    const [salt, expected] = stored.split(":");
    const actual = crypto.createHash("sha256").update(`${salt}:${String(pin || "").trim()}`).digest("hex");
    return actual === expected;
  }

  clearAppPin() {
    this.setPref("app_pin_hash", "");
  }

  recordDeletedId(id) {
    if (!id) return;
    let map = {};
    try {
      const parsed = JSON.parse(this.getPref("deleted_ids") || "{}");
      if (parsed && typeof parsed === "object") map = parsed;
    } catch {
      map = {};
    }
    const now = Date.now();
    const cutoff = now - 30 * 24 * 60 * 60 * 1000;
    const pruned = {};
    for (const [k, ts] of Object.entries(map)) {
      if (Number(ts) >= cutoff) pruned[k] = Number(ts);
    }
    pruned[String(id)] = now;
    this.setPref("deleted_ids", JSON.stringify(pruned));
  }
}

module.exports = {
  SpendTraceDb,
  APP_DISPLAY_VERSION,
  DEFAULT_UPDATE_REPO,
  DEFAULT_GEMINI_KEY,
  defaultDbPath,
  defaultBackupDir,
  detectGoogleDriveFolder,
  getPublisherConfig,
  getPublisherGoogleOAuth,
  detectLocationCurrency,
  todayIntDate,
  currentMonthKey,
  monthAsYm,
  daysInMonth,
};
