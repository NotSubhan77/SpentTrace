import {
  getAiQuotaStatus,
  todayIsoDate,
  currentYmStr,
} from "./aiPlans";
import {
  Account,
  AppStatePayload,
  AuthUser,
  Category,
  Cents,
  Collection,
  CollectionItem,
  ExchangeRateResult,
  Expense,
  Invoice,
  IouRecord,
  MONTHS_FULL,
  SavingsGoal,
  ScannedReceipt,
  SmartImportRow,
  Subscription,
  UpdateCheckResult,
  WorkspacePresetKey,
  monthAsYm,
  monthEndDate,
  monthStartDate,
  todayIntDate,
} from "./types";

const STORAGE_KEY = "spendtrace_mobile_vault_v1";
const PIN_HASH_KEY = "spendtrace_mobile_pin_hash_v1";
const GDRIVE_TOKEN_KEY = "spendtrace_mobile_gdrive_tokens_v1";
const LAST_SYNCED_HASH_KEY = "spendtrace_last_synced_hash_v1";
const LAST_ACCOUNT_EMAIL_KEY = "spendtrace_last_account_email_v1";
const IDB_NAME = "SpendTraceMobileDB";
const IDB_STORE = "vault";
const APP_VERSION = "0.00.31";

let liveSyncInFlight = false;
let liveSyncQueued = false;

function readLastSyncedHash(): string {
  try {
    return typeof localStorage !== "undefined" ? localStorage.getItem(LAST_SYNCED_HASH_KEY) || "" : "";
  } catch {
    return "";
  }
}

function saveLastSyncedHash(hash: string) {
  try {
    if (typeof localStorage !== "undefined") {
      if (!hash) localStorage.removeItem(LAST_SYNCED_HASH_KEY);
      else localStorage.setItem(LAST_SYNCED_HASH_KEY, hash);
    }
  } catch {
    // ignore
  }
}

/**
 * Deterministic canonical vault hash (100% identical to electron/lanSync.js computeVaultHash).
 */
function computeVaultHash(s: AppStatePayload): string {
  const sortById = <T extends { id: string }>(arr: T[] | undefined) =>
    (Array.isArray(arr) ? [...arr] : [])
      .filter((x) => x && x.id)
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));

  const sortMap = (obj: Record<string, number> | undefined) => {
    const out: Record<string, number> = {};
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

function dedupeStateArrays(s: AppStatePayload): AppStatePayload {
  const seenExpId = new Set<string>();
  const seenLinked = new Set<string>();
  const expenses = (Array.isArray(s.expenses) ? s.expenses : []).filter((e) => {
    if (!e || !e.id || seenExpId.has(e.id)) return false;
    if (e.linked_item_id) {
      if (seenLinked.has(e.linked_item_id)) return false;
      seenLinked.add(e.linked_item_id);
    }
    seenExpId.add(e.id);
    return true;
  });

  const seenInvId = new Set<string>();
  const seenInvSig = new Set<string>();
  const invoices = (Array.isArray(s.invoices) ? s.invoices : []).filter((inv) => {
    if (!inv || !inv.id || seenInvId.has(inv.id)) return false;
    const sig = `${String(inv.invoice_number || "").trim().toLowerCase()}|${String(inv.client_name || "").trim().toLowerCase()}|${Number(inv.amount || 0)}`;
    if (seenInvSig.has(sig)) return false;
    seenInvId.add(inv.id);
    seenInvSig.add(sig);
    return true;
  });

  const seenItemId = new Set<string>();
  const seenItemSig = new Set<string>();
  const collection_items = (Array.isArray(s.collection_items) ? s.collection_items : []).filter((it) => {
    if (!it || !it.id || seenItemId.has(it.id)) return false;
    const sig = `${it.collection_id}|${String(it.name || "").trim().toLowerCase()}|${Number(it.price || 0)}`;
    if (seenItemSig.has(sig)) return false;
    seenItemId.add(it.id);
    seenItemSig.add(sig);
    return true;
  });

  return { ...s, expenses, invoices, collection_items };
}

function withTombstones(s: AppStatePayload, ids: string[]): Record<string, number> {
  const now = Date.now();
  const cutoff = now - 30 * 24 * 60 * 60 * 1000;
  const out: Record<string, number> = {};
  if (s.deleted_ids && typeof s.deleted_ids === "object") {
    for (const [k, ts] of Object.entries(s.deleted_ids)) {
      if (Number(ts) >= cutoff) out[k] = Number(ts);
    }
  }
  for (const id of ids) {
    if (id) out[id] = now;
  }
  return out;
}

function withTombstone(s: AppStatePayload, id: string): Record<string, number> {
  return withTombstones(s, id ? [id] : []);
}

function mergeMobileDeletedIds(
  a?: Record<string, number>,
  b?: Record<string, number>
): Record<string, number> {
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const out: Record<string, number> = {};
  for (const src of [a, b]) {
    if (!src || typeof src !== "object") continue;
    for (const [k, ts] of Object.entries(src)) {
      const n = Number(ts || 0);
      if (n >= cutoff) out[k] = Math.max(out[k] || 0, n);
    }
  }
  return out;
}

function mergeMobileAiLedgers(local: AppStatePayload, remote: AppStatePayload) {
  const extractDaily = (s: AppStatePayload, fallbackDev: string) => {
    const leg = s.ai_usage_ledger?.daily;
    if (leg && leg.date) {
      const byDev: Record<string, number> = {};
      if (leg.byDevice) {
        for (const [k, v] of Object.entries(leg.byDevice)) {
          const n = Math.max(0, Number(v || 0));
          if (n > 0) byDev[k] = n;
        }
      }
      if (Object.keys(byDev).length === 0 && Number(s.ai_daily_count || 0) > 0) {
        byDev[fallbackDev] = Math.max(0, Number(s.ai_daily_count || 0));
      }
      return { date: String(leg.date), byDevice: byDev };
    }
    const d = String(s.ai_daily_date || "");
    const c = Math.max(0, Number(s.ai_daily_count || 0));
    return { date: d, byDevice: d && c > 0 ? { [fallbackDev]: c } : {} };
  };

  const extractMonthly = (s: AppStatePayload, fallbackDev: string) => {
    const leg = s.ai_usage_ledger?.monthly;
    if (leg && leg.ym) {
      const byDev: Record<string, number> = {};
      if (leg.byDevice) {
        for (const [k, v] of Object.entries(leg.byDevice)) {
          const n = Math.max(0, Number(v || 0));
          if (n > 0) byDev[k] = n;
        }
      }
      if (Object.keys(byDev).length === 0 && Number(s.ai_monthly_count || 0) > 0) {
        byDev[fallbackDev] = Math.max(0, Number(s.ai_monthly_count || 0));
      }
      return { ym: String(leg.ym), byDevice: byDev };
    }
    const ym = String(s.ai_monthly_ym || "");
    const c = Math.max(0, Number(s.ai_monthly_count || 0));
    return { ym, byDevice: ym && c > 0 ? { [fallbackDev]: c } : {} };
  };

  const aD = extractDaily(local, "mobile");
  const bD = extractDaily(remote, "desktop");
  let dailyDate = "";
  let dailyByDevice: Record<string, number> = {};
  if (aD.date > bD.date) {
    dailyDate = aD.date;
    dailyByDevice = aD.byDevice;
  } else if (bD.date > aD.date) {
    dailyDate = bD.date;
    dailyByDevice = bD.byDevice;
  } else if (aD.date) {
    dailyDate = aD.date;
    for (const k of new Set([...Object.keys(aD.byDevice), ...Object.keys(bD.byDevice)])) {
      dailyByDevice[k] = Math.max(aD.byDevice[k] || 0, bD.byDevice[k] || 0);
    }
  }
  const dailyTotal = Object.values(dailyByDevice).reduce((acc, v) => acc + v, 0);

  const aM = extractMonthly(local, "mobile");
  const bM = extractMonthly(remote, "desktop");
  let monthlyYm = "";
  let monthlyByDevice: Record<string, number> = {};
  if (aM.ym > bM.ym) {
    monthlyYm = aM.ym;
    monthlyByDevice = aM.byDevice;
  } else if (bM.ym > aM.ym) {
    monthlyYm = bM.ym;
    monthlyByDevice = bM.byDevice;
  } else if (aM.ym) {
    monthlyYm = aM.ym;
    for (const k of new Set([...Object.keys(aM.byDevice), ...Object.keys(bM.byDevice)])) {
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

function applyRemoteSnapshot(
  local: AppStatePayload,
  remote: AppStatePayload,
  nowIso: string,
  geminiApiKey?: string
): AppStatePayload {
  const mergedOwned: NonNullable<AppStatePayload["ai_owned_plans"]> = {};
  for (const pid of ["pro", "business"] as const) {
    const a = local.ai_owned_plans?.[pid];
    const b = remote.ai_owned_plans?.[pid];
    const aMs = a?.expiresAt ? Date.parse(a.expiresAt) : 0;
    const bMs = b?.expiresAt ? Date.parse(b.expiresAt) : 0;
    if (b && bMs > 0 && bMs >= aMs) mergedOwned[pid] = b;
    else if (a && aMs > 0) mergedOwned[pid] = a;
  }

  const nowMs = Date.now();
  const isUnexpired = (pid?: string) => {
    if (pid !== "pro" && pid !== "business") return false;
    const exp = mergedOwned[pid]?.expiresAt;
    const ms = exp ? Date.parse(exp) : NaN;
    return Number.isFinite(ms) && ms > nowMs;
  };

  // LWW for AI plan & enabled
  const localPlanTs = Number(local.ai_plan_updated_at || 0);
  const remPlanTs = Number(remote.ai_plan_updated_at || 0);
  const remoteWinsPlan = remPlanTs >= localPlanTs;
  let nextPlan = (remoteWinsPlan ? remote.ai_plan : local.ai_plan) || local.ai_plan || "free";
  if (!isUnexpired(nextPlan)) {
    if (isUnexpired("business")) nextPlan = "business";
    else if (isUnexpired("pro")) nextPlan = "pro";
    else nextPlan = "free";
  }
  const nextPlanUpdatedAt = Math.max(localPlanTs, remPlanTs);
  const nextAiEnabled = remoteWinsPlan
    ? remote.ai_enabled !== undefined
      ? remote.ai_enabled
      : local.ai_enabled
    : local.ai_enabled;
  const nextPlanExpiresAt =
    (nextPlan === "pro" || nextPlan === "business") && mergedOwned[nextPlan]?.expiresAt
      ? mergedOwned[nextPlan]!.expiresAt
      : remote.ai_plan_expires_at || local.ai_plan_expires_at;

  // LWW for general preferences
  const localPrefsTs = Number(local.prefs_updated_at || 0);
  const remPrefsTs = Number(remote.prefs_updated_at || 0);
  const remoteWinsPrefs = remPrefsTs >= localPrefsTs;
  const nextPrefsUpdatedAt = Math.max(localPrefsTs, remPrefsTs);

  // CRDT G-Counter merge for AI usage across offline devices
  const usageMerged = mergeMobileAiLedgers(local, remote);
  const mergedDeleted = mergeMobileDeletedIds(local.deleted_ids, remote.deleted_ids);
  const delSet = new Set(Object.keys(mergedDeleted));
  const filterAlive = <T extends { id: string }>(arr: T[]) => arr.filter((x) => x && !delSet.has(x.id));

  return dedupeStateArrays({
    ...local,
    currency: remoteWinsPrefs ? remote.currency || local.currency : local.currency,
    default_monthly_budget: remoteWinsPrefs
      ? remote.default_monthly_budget ?? local.default_monthly_budget
      : local.default_monthly_budget,
    tax_rate_pct: remoteWinsPrefs
      ? remote.tax_rate_pct ?? local.tax_rate_pct
      : local.tax_rate_pct,
    business_profile: remoteWinsPrefs && remote.business_profile
      ? { ...local.business_profile, ...remote.business_profile }
      : local.business_profile,
    prefs_updated_at: nextPrefsUpdatedAt,
    ai_enabled: nextAiEnabled,
    ai_plan: nextPlan,
    ai_plan_updated_at: nextPlanUpdatedAt,
    ai_plan_billing: "monthly",
    ai_plan_expires_at: nextPlanExpiresAt,
    ai_owned_plans: mergedOwned,
    razorpay_last_payment_id: remote.razorpay_last_payment_id || local.razorpay_last_payment_id,
    ai_usage_ledger: usageMerged.ledger,
    ai_daily_date: usageMerged.dailyDate,
    ai_daily_count: usageMerged.dailyTotal,
    ai_monthly_ym: usageMerged.monthlyYm,
    ai_monthly_count: usageMerged.monthlyTotal,
    deleted_ids: mergedDeleted,
    gemini_api_key: geminiApiKey || local.gemini_api_key,
    categories: filterAlive(
      Array.isArray(remote.categories) && remote.categories.length > 0 ? remote.categories : local.categories
    ),
    accounts: filterAlive(
      Array.isArray(remote.accounts) && remote.accounts.length > 0 ? remote.accounts : local.accounts
    ),
    expenses: filterAlive(Array.isArray(remote.expenses) ? remote.expenses : local.expenses),
    monthly_budgets: remote.monthly_budgets || {},
    collections: filterAlive(Array.isArray(remote.collections) ? remote.collections : []),
    collection_items: filterAlive(Array.isArray(remote.collection_items) ? remote.collection_items : []),
    collection_month_budgets: remote.collection_month_budgets || {},
    goals: filterAlive(Array.isArray(remote.goals) ? remote.goals : []),
    subscriptions: filterAlive(Array.isArray(remote.subscriptions) ? remote.subscriptions : []),
    invoices: filterAlive(Array.isArray(remote.invoices) ? remote.invoices : []),
    ious: filterAlive(Array.isArray(remote.ious) ? remote.ious : []),
    linked_desktop: local.linked_desktop
      ? { ...local.linked_desktop, lastSync: nowIso }
      : local.linked_desktop,
  });
}

type OtaProgressCb = (data: { percent: number; receivedBytes: number; totalBytes: number }) => void;
const otaProgressListeners = new Set<OtaProgressCb>();

interface CapacitorOtaPlugin {
  getActiveVersion: () => Promise<{ version: string; builtinVersion: string }>;
  applyOtaBundle: (opts: { bundleUrl: string }) => Promise<{ version: string; path: string }>;
  addListener?: (
    eventName: string,
    cb: (data: { percent: number; receivedBytes: number; totalBytes: number }) => void
  ) => Promise<{ remove: () => void }>;
}

interface CapacitorNativePlugin {
  googleAuthLogin: () => Promise<{
    accessToken: string;
    refreshToken: string;
    expiresAt: number;
    id: string;
    email: string;
    name: string;
    avatar: string;
  }>;
  cancelGoogleAuth: () => Promise<void>;
  refreshGoogleToken: (opts: { refreshToken: string }) => Promise<{ accessToken: string; expiresAt: number }>;
  printHtmlToPdf: (opts: { html: string; jobName: string }) => Promise<{ ok: boolean; jobName: string }>;
  saveAndShareFile: (opts: {
    fileName: string;
    content: string;
    mimeType: string;
    share?: boolean;
  }) => Promise<{ ok: boolean; path: string }>;
  getDefaultAiKey?: () => Promise<{ key: string }>;
}

function getNativeOtaPlugin(): CapacitorOtaPlugin | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as {
    Capacitor?: { Plugins?: { SpendTraceOta?: CapacitorOtaPlugin } };
  }).Capacitor;
  return cap?.Plugins?.SpendTraceOta || null;
}

function getNativeHelperPlugin(): CapacitorNativePlugin | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as {
    Capacitor?: { Plugins?: { SpendTraceNative?: CapacitorNativePlugin } };
  }).Capacitor;
  return cap?.Plugins?.SpendTraceNative || null;
}

interface MobileGoogleTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  email: string;
}

function readGoogleTokens(): MobileGoogleTokens | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(GDRIVE_TOKEN_KEY);
    return raw ? (JSON.parse(raw) as MobileGoogleTokens) : null;
  } catch {
    return null;
  }
}

function saveGoogleTokens(t: MobileGoogleTokens | null) {
  try {
    if (typeof localStorage === "undefined") return;
    if (!t) localStorage.removeItem(GDRIVE_TOKEN_KEY);
    else localStorage.setItem(GDRIVE_TOKEN_KEY, JSON.stringify(t));
  } catch {
    // ignore
  }
}

async function getValidMobileAccessToken(): Promise<string> {
  const tokens = readGoogleTokens();
  if (!tokens || (!tokens.accessToken && !tokens.refreshToken)) {
    throw new Error("Please sign in with Google first.");
  }
  if (tokens.accessToken && tokens.expiresAt && Date.now() < tokens.expiresAt - 60_000) {
    return tokens.accessToken;
  }
  if (tokens.refreshToken) {
    const native = getNativeHelperPlugin();
    if (native) {
      const refreshed = await native.refreshGoogleToken({ refreshToken: tokens.refreshToken });
      const updated: MobileGoogleTokens = {
        ...tokens,
        accessToken: refreshed.accessToken,
        expiresAt: refreshed.expiresAt,
      };
      saveGoogleTokens(updated);
      return updated.accessToken;
    }
  }
  if (tokens.accessToken) return tokens.accessToken;
  throw new Error("Google session expired. Please sign in with Google again.");
}

async function findOrCreateDriveFolder(accessToken: string): Promise<string> {
  const q = encodeURIComponent(
    "name='SpendTrace Backups' and mimeType='application/vnd.google-apps.folder' and trashed=false"
  );
  const search = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (search.ok) {
    const data = await search.json();
    if (Array.isArray(data.files) && data.files.length > 0) return String(data.files[0].id);
  }
  const create = await fetch("https://www.googleapis.com/drive/v3/files", {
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
  if (!create.ok) throw new Error(`Could not create Drive backup folder (HTTP ${create.status}).`);
  const created = await create.json();
  return String(created.id);
}

function compareSemver(a: string, b: string): number {
  const pa = String(a || "0").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "0").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function mergeById<T extends { id: string }>(localArr: T[], remoteArr: T[] | undefined): T[] {
  if (!Array.isArray(remoteArr)) return localArr;
  const map = new Map<string, T>();
  for (const item of remoteArr) {
    if (item && item.id) map.set(item.id, item);
  }
  for (const item of localArr) {
    if (item && item.id && !map.has(item.id)) map.set(item.id, item);
  }
  return Array.from(map.values());
}

const GEMINI_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
  "gemini-flash-latest",
];

function detectLocaleCurrency(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const lang = (typeof navigator !== "undefined" ? navigator.language : "") || "";
    if (tz.includes("Kolkata") || tz.includes("Calcutta") || lang.endsWith("-IN")) return "₹";
    if (tz.includes("London") || lang === "en-GB") return "£";
    if (tz.includes("Europe/")) return "€";
    if (tz.includes("Tokyo") || lang.startsWith("ja")) return "¥";
    if (tz.includes("Dubai")) return "AED ";
    if (tz.includes("Toronto")) return "C$";
    if (tz.includes("Sydney") || tz.includes("Melbourne")) return "A$";
    return "₹";
  } catch {
    return "₹";
  }
}

function defaultCategories(): Category[] {
  return [
    { id: "cat_food", name: "Food & Dining", color: "#A78BFA", monthly_limit: null },
    { id: "cat_groceries", name: "Groceries", color: "#2DD4BF", monthly_limit: null },
    { id: "cat_transport", name: "Transport", color: "#818CF8", monthly_limit: null },
    { id: "cat_bills", name: "Utilities & Bills", color: "#FBBF24", monthly_limit: null },
    { id: "cat_shopping", name: "Shopping", color: "#F472B6", monthly_limit: null },
    { id: "cat_health", name: "Health", color: "#34D399", monthly_limit: null },
    { id: "cat_subs", name: "Subscriptions", color: "#C084FC", monthly_limit: null },
    { id: "cat_other", name: "Other", color: "#94A3B8", monthly_limit: null },
    { id: "cat_income", name: "Income", color: "#2DD4BF", monthly_limit: null },
  ];
}

function createInitialState(): AppStatePayload {
  const cur = detectLocaleCurrency();
  const isInr = cur === "₹";
  return {
    app_version: APP_VERSION,
    update_repo: "NotSubhan77/SpentTrace",
    db_path: "Android On-Device Vault (Offline SQLite/IDB)",
    db_size_bytes: 0,
    theme: "dark",
    currency: cur,
    detected_currency: cur,
    privacy_mode: false,
    default_monthly_budget: isInr ? 2500000 : 150000,
    tax_rate_pct: 18,
    auto_backup_days: 0,
    auto_backup_dir: "On-Device Storage",
    detected_gdrive_dir: "",
    business_profile: { name: "", email: "", tax_id: "", address: "" },
    last_backup_at: "",
    gdrive_token_configured: false,
    gdrive_connected: false,
    gdrive_email: "",
    gdrive_client_configured: true,
    gdrive_client_id: "",
    auth_user: null,
    pin_enabled: false,
    pin_idle_minutes: 0,
    notifications_enabled: true,
    gemini_api_key: "",
    installed_presets: [],
    categories: defaultCategories(),
    expenses: [],
    monthly_budgets: {},
    collections: [],
    collection_items: [],
    collection_month_budgets: {},
    goals: [],
    subscriptions: [],
    accounts: [
      {
        id: "acc_main",
        name: "Main Wallet",
        account_type: "Bank",
        opening_balance: 0,
        notes: "Primary mobile wallet",
      },
    ],
    invoices: [],
    ious: [],
  };
}

let memoryState: AppStatePayload | null = null;
let idbPromise: Promise<IDBDatabase | null> | null = null;

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

async function readIdb(): Promise<string | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get("state");
      req.onsuccess = () => resolve(typeof req.result === "string" ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeIdb(json: string): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(json, "state");
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function loadState(): Promise<AppStatePayload> {
  if (memoryState) return memoryState;
  let raw: string | null = null;
  try {
    raw = await readIdb();
  } catch {
    // fallback to localStorage
  }
  if (!raw && typeof localStorage !== "undefined") {
    raw = localStorage.getItem(STORAGE_KEY);
  }
  const base = createInitialState();
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const loaded: AppStatePayload = {
        ...base,
        ...parsed,
        app_version: APP_VERSION,
        db_size_bytes: raw.length,
        business_profile: { ...base.business_profile, ...(parsed.business_profile || {}) },
        categories: Array.isArray(parsed.categories) && parsed.categories.length > 0 ? parsed.categories : base.categories,
        accounts: Array.isArray(parsed.accounts) && parsed.accounts.length > 0 ? parsed.accounts : base.accounts,
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
        collections: Array.isArray(parsed.collections) ? parsed.collections : [],
        collection_items: Array.isArray(parsed.collection_items) ? parsed.collection_items : [],
        goals: Array.isArray(parsed.goals) ? parsed.goals : [],
        subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
        ious: Array.isArray(parsed.ious) ? parsed.ious : [],
        installed_presets: Array.isArray(parsed.installed_presets) ? parsed.installed_presets : [],
        monthly_budgets: parsed.monthly_budgets || {},
        collection_month_budgets: parsed.collection_month_budgets || {},
      };
      if (loaded.auth_user?.id === "local-android") {
        loaded.auth_user = null;
      }
      memoryState = loaded;
      return loaded;
    } catch {
      // ignore corrupted storage
    }
  }
  memoryState = base;
  await persistState(memoryState);
  return memoryState;
}

async function persistState(next: AppStatePayload): Promise<AppStatePayload> {
  const sortedExpenses = [...next.expenses].sort((a, b) => b.date - a.date);
  const finalized: AppStatePayload = {
    ...next,
    app_version: APP_VERSION,
    expenses: sortedExpenses,
  };
  const json = JSON.stringify(finalized);
  finalized.db_size_bytes = json.length;
  memoryState = finalized;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, json);
    }
  } catch {
    // ignore quota error, IndexedDB handles large vaults
  }
  await writeIdb(json);
  return finalized;
}

let autoPushTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleBackgroundPush() {
  if (autoPushTimer) clearTimeout(autoPushTimer);
  autoPushTimer = setTimeout(() => {
    autoPushTimer = null;
    mobileBridge.liveSyncTick().catch(() => {});
  }, 280);
}

async function mutate(
  fn: (s: AppStatePayload) => AppStatePayload,
  triggerLanSync = true
): Promise<AppStatePayload> {
  const cur = await loadState();
  const next = fn(cur);
  const saved = await persistState(next);
  if (triggerLanSync && saved.linked_desktop?.host && saved.linked_desktop?.sessionToken) {
    scheduleBackgroundPush();
  }
  return saved;
}

async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const buf = new TextEncoder().encode(text);
    const hash = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Fallback deterministic hash if insecure context
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

async function downloadBlobFile(filename: string, content: string, mime: string) {
  const native = getNativeHelperPlugin();
  if (native) {
    await native.saveAndShareFile({ fileName: filename, content, mimeType: mime, share: true });
    return;
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function pickLocalFile(accept: string): Promise<{ name: string; text: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) {
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve({ name: f.name, text: String(reader.result || "") });
      reader.onerror = () => resolve(null);
      reader.readAsText(f);
    };
    input.click();
  });
}

function extractJsonBlock(raw: string, openChar: string, closeChar: string): string {
  const s = raw.indexOf(openChar);
  const e = raw.lastIndexOf(closeChar);
  if (s === -1 || e === -1 || e <= s) return raw;
  return raw.slice(s, e + 1);
}

async function callGeminiDirect(
  apiKey: string,
  systemPrompt: string,
  parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>
): Promise<string> {
  let key = (apiKey || "").trim();
  if (!key) {
    const native = getNativeHelperPlugin();
    if (native?.getDefaultAiKey) {
      try {
        const res = await native.getDefaultAiKey();
        if (res?.key) key = String(res.key).trim();
      } catch {
        // ignore
      }
    }
  }
  if (!key) {
    throw new Error(
      "SpendTrace AI key is not ready yet. Link your Windows PC once to sync your AI key automatically."
    );
  }
  let lastErr = "SpendTrace AI request failed.";
  for (const model of GEMINI_MODELS) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutId = ctrl ? setTimeout(() => ctrl.abort(), 22_000) : null;
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts }],
            generationConfig: { temperature: 0.25, maxOutputTokens: 1000 },
          }),
          signal: ctrl ? ctrl.signal : undefined,
        }
      );
      if (resp.ok) {
        const json = await resp.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return String(text).trim();
      } else {
        lastErr = `AI HTTP ${resp.status} (${model})`;
        if ([404, 429, 500, 503].includes(resp.status)) continue;
        throw new Error(lastErr);
      }
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") {
        lastErr = `AI timed out (${model})`;
        continue;
      }
      if (e instanceof Error && e.message.startsWith("AI HTTP")) throw e;
      lastErr = e instanceof Error ? e.message : String(e);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }
  throw new Error(lastErr);
}

function buildCompactContext(state: AppStatePayload, year: number, month: number): string {
  const m = { year, month };
  const start = monthStartDate(m);
  const end = monthEndDate(m);
  const ym = monthAsYm(m);
  const budget = state.monthly_budgets[ym] ?? state.default_monthly_budget;
  let spent = 0;
  let income = 0;
  const catMap = new Map(state.categories.map((c) => [c.id, c.name]));
  const monthRows: string[] = [];
  for (const e of state.expenses) {
    if (e.date >= start && e.date <= end) {
      if (e.amount < 0) spent += -e.amount;
      else income += e.amount;
      if (monthRows.length < 30) {
        monthRows.push(
          `${e.date} | ${e.title} | ${catMap.get(e.category_id) || "Other"} | ${e.amount >= 0 ? "+" : "-"}${state.currency}${(Math.abs(e.amount) / 100).toFixed(2)}`
        );
      }
    }
  }
  return [
    `Month: ${MONTHS_FULL[month - 1]} ${year}`,
    `Currency: ${state.currency}`,
    `Monthly Budget: ${state.currency}${(budget / 100).toFixed(2)}`,
    `Spent: ${state.currency}${(spent / 100).toFixed(2)} | Income: ${state.currency}${(income / 100).toFixed(2)} | Remaining: ${state.currency}${((budget - spent) / 100).toFixed(2)}`,
    `Transactions:\n${monthRows.join("\n") || "None yet"}`,
  ].join("\n");
}

const PRESET_PACKS: Record<
  WorkspacePresetKey,
  { cats: { name: string; color: string }[]; cols: { name: string; sector: string; desc: string; statuses: string[] }[] }
> = {
  personal_gamer: {
    cats: [{ name: "Gaming", color: "#A78BFA" }, { name: "Tech & Gear", color: "#818CF8" }],
    cols: [{ name: "Game Library", sector: "Gaming", desc: "Track wishlist & owned games", statuses: ["Wishlist", "Owned", "Purchased", "Playing", "Gifted"] }],
  },
  freelancer_creator: {
    cats: [{ name: "SaaS & Tools", color: "#818CF8" }, { name: "Client Gear", color: "#F472B6" }],
    cols: [{ name: "Studio Equipment", sector: "Creator", desc: "Camera, mic & lighting gear", statuses: ["Planned", "Owned", "Purchased", "Rented", "Sold"] }],
  },
  small_business: {
    cats: [{ name: "Cloud & Ops", color: "#818CF8" }, { name: "Marketing", color: "#F472B6" }, { name: "Payroll", color: "#FBBF24" }],
    cols: [{ name: "Office Procurement", sector: "Business", desc: "Hardware & team supplies", statuses: ["To Procure", "In Stock", "Purchased", "Returned"] }],
  },
  student: {
    cats: [{ name: "Campus & Books", color: "#A78BFA" }, { name: "Hostel & Mess", color: "#2DD4BF" }],
    cols: [{ name: "Courses & Books", sector: "Education", desc: "Textbooks, courses & certifications", statuses: ["Wishlist", "Enrolled", "Purchased", "Completed"] }],
  },
  retail_ecom: {
    cats: [{ name: "Inventory COGS", color: "#FBBF24" }, { name: "Shipping", color: "#818CF8" }, { name: "Ads", color: "#F472B6" }],
    cols: [{ name: "Inventory Restocks", sector: "Commerce", desc: "SKUs & supplier restocks", statuses: ["To Restock", "In Stock", "Purchased", "Sold Out"] }],
  },
  family_home: {
    cats: [{ name: "Home & Rent", color: "#A78BFA" }, { name: "Kids & Education", color: "#2DD4BF" }],
    cols: [{ name: "Home Upgrades", sector: "Household", desc: "Appliances & furniture wishlist", statuses: ["Planned", "Owned", "Purchased", "Gifted"] }],
  },
  healthcare_clinic: {
    cats: [{ name: "Medical Supplies", color: "#2DD4BF" }, { name: "Lab & Diagnostics", color: "#818CF8" }],
    cols: [{ name: "Clinical Stock", sector: "Medical", desc: "Supplies & equipment tracking", statuses: ["Requisition", "On Hand", "Purchased", "Expired"] }],
  },
  real_estate: {
    cats: [{ name: "Maintenance", color: "#FBBF24" }, { name: "Property Tax", color: "#F472B6" }],
    cols: [{ name: "Renovations", sector: "Property", desc: "Upgrades & contractor items", statuses: ["Planned", "In Progress", "Purchased", "Completed"] }],
  },
  hospitality_food: {
    cats: [{ name: "Ingredients", color: "#2DD4BF" }, { name: "Staff & Kitchen", color: "#FBBF24" }],
    cols: [{ name: "Kitchen Gear", sector: "Hospitality", desc: "Commercial appliances & tools", statuses: ["To Order", "In Use", "Purchased", "Replaced"] }],
  },
};

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (ch === "," && !inQ) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseFlexibleDate(raw: string): number {
  const s = String(raw || "").trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (m) return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(s);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    const day = a > 12 ? a : b > 12 ? b : a;
    const mon = a > 12 ? b : b > 12 ? a : b;
    return y * 10000 + Math.min(12, Math.max(1, mon)) * 100 + Math.min(31, Math.max(1, day));
  }
  m = /^(\d{4})[-/](\d{1,2})$/.exec(s);
  if (m) return Number(m[1]) * 10000 + Number(m[2]) * 100 + 15;
  return todayIntDate();
}

function parseCsvRows(
  text: string,
  categories: Category[],
  existing: Expense[],
  defaultSide: "debits" | "credits" = "debits"
): SmartImportRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  let headerIdx = 0;
  let headers: string[] = [];
  for (let i = 0; i < Math.min(15, lines.length); i++) {
    const cols = splitCsvLine(lines[i]).map((h) => h.toLowerCase());
    if (cols.some((h) => /amount|price|cost|debit|credit|withdrawal|deposit|value/.test(h))) {
      headerIdx = i;
      headers = cols;
      break;
    }
  }
  if (headers.length === 0) headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());

  const findCol = (names: string[]) => headers.findIndex((h) => names.some((n) => h.includes(n)));
  const iDate = findCol(["date", "txn", "posted", "month"]);
  const iTitle = findCol(["narration", "description", "particular", "title", "game", "item", "merchant", "payee", "name", "details"]);
  const iAmount = findCol(["amount", "price", "cost", "value", "total", "net"]);
  const iDebit = findCol(["debit", "withdrawal", "dr", "paid out"]);
  const iCredit = findCol(["credit", "deposit", "cr", "paid in"]);
  const iType = findCol(["type", "dr/cr", "cr/dr"]);
  const iCat = findCol(["category"]);
  const iNotes = findCol(["note", "memo", "ref", "platform", "vendor"]);

  const defaultCat = categories.find((c) => c.name.toLowerCase() !== "income")?.id || categories[0]?.id || "";
  const incomeCat = categories.find((c) => c.name.toLowerCase() === "income")?.id || defaultCat;
  const rows: SmartImportRow[] = [];

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length < 2) continue;
    let amt = 0;
    const cleanNum = (s: string) => {
      const c = String(s || "").replace(/[₹$€£,\s]/g, "");
      const n = Number(c);
      return Number.isFinite(n) ? n : 0;
    };

    if (iDebit >= 0 || iCredit >= 0) {
      const deb = iDebit >= 0 ? Math.abs(cleanNum(cols[iDebit])) : 0;
      const cred = iCredit >= 0 ? Math.abs(cleanNum(cols[iCredit])) : 0;
      if (deb > 0) amt = -Math.round(deb * 100);
      else if (cred > 0) amt = Math.round(cred * 100);
    }
    if (amt === 0 && iAmount >= 0) {
      const rawAmt = String(cols[iAmount] || "").trim();
      let num = cleanNum(rawAmt);
      if (num !== 0) {
        let signResolved = false;
        if (iType >= 0) {
          const tStr = String(cols[iType] || "").toLowerCase();
          if (tStr.includes("dr") || tStr.includes("debit") || tStr.includes("expense") || tStr.includes("out")) {
            num = -Math.abs(num);
            signResolved = true;
          } else if (tStr.includes("cr") || tStr.includes("credit") || tStr.includes("income") || tStr.includes("in")) {
            num = Math.abs(num);
            signResolved = true;
          }
        }
        if (!signResolved) {
          if (rawAmt.startsWith("-")) num = -Math.abs(num);
          else if (rawAmt.startsWith("+")) num = Math.abs(num);
          else num = defaultSide === "credits" ? Math.abs(num) : -Math.abs(num);
        }
        amt = Math.round(num * 100);
      }
    }
    if (amt === 0) {
      // Fallback scan for headerless CSVs
      for (const c of cols) {
        const cleaned = c.replace(/[₹$€£,\s]/g, "");
        if (/^[+-]?\d+(\.\d+)?$/.test(cleaned)) {
          const n = Number(cleaned);
          if (n !== 0) {
            amt = Math.round((c.startsWith("+") ? Math.abs(n) : c.startsWith("-") ? -Math.abs(n) : defaultSide === "credits" ? Math.abs(n) : -Math.abs(n)) * 100);
            break;
          }
        }
      }
    }
    if (amt === 0) continue;

    const dateNum = iDate >= 0 ? parseFlexibleDate(cols[iDate]) : todayIntDate();
    const title = ((iTitle >= 0 ? cols[iTitle] : cols.find((c) => c.length > 1 && !/^[+-]?[₹$€£\d.,/\-\s]+$/.test(c))) || "Imported Entry").trim().slice(0, 90);
    const catStr = iCat >= 0 ? String(cols[iCat] || "").toLowerCase() : "";
    const matchedCat = categories.find((c) => c.name.toLowerCase() === catStr || (catStr && c.name.toLowerCase().includes(catStr)));
    const notes = iNotes >= 0 ? String(cols[iNotes] || "").trim().slice(0, 120) : "Imported CSV";
    const isDuplicate = existing.some(
      (e) => e.date === dateNum && Math.abs(e.amount) === Math.abs(amt) && e.title.toLowerCase() === title.toLowerCase()
    );
    rows.push({
      id: crypto.randomUUID(),
      title,
      category_id: matchedCat ? matchedCat.id : amt > 0 ? incomeCat : defaultCat,
      amount: amt,
      date: dateNum,
      notes,
      tax_deductible: false,
      isDuplicate,
    });
  }
  return rows;
}

function assertMobileAiQuota(s: AppStatePayload) {
  const q = getAiQuotaStatus(s);
  if (q.blockedReason) {
    throw new Error(q.blockedReason);
  }
}

async function recordMobileAiQuotaUse() {
  const today = todayIsoDate();
  const ym = currentYmStr();
  await mutate((cur) => {
    const prevDailyByDev: Record<string, number> =
      cur.ai_usage_ledger?.daily?.date === today && cur.ai_usage_ledger.daily.byDevice
        ? { ...cur.ai_usage_ledger.daily.byDevice }
        : cur.ai_daily_date === today && Number(cur.ai_daily_count || 0) > 0
        ? { mobile: Number(cur.ai_daily_count || 0) }
        : {};
    const prevMonthlyByDev: Record<string, number> =
      cur.ai_usage_ledger?.monthly?.ym === ym && cur.ai_usage_ledger.monthly.byDevice
        ? { ...cur.ai_usage_ledger.monthly.byDevice }
        : cur.ai_monthly_ym === ym && Number(cur.ai_monthly_count || 0) > 0
        ? { mobile: Number(cur.ai_monthly_count || 0) }
        : {};

    prevDailyByDev.mobile = Math.max(0, Number(prevDailyByDev.mobile || 0)) + 1;
    prevMonthlyByDev.mobile = Math.max(0, Number(prevMonthlyByDev.mobile || 0)) + 1;

    const totalDaily = Object.values(prevDailyByDev).reduce((a, b) => a + Math.max(0, Number(b || 0)), 0);
    const totalMonthly = Object.values(prevMonthlyByDev).reduce((a, b) => a + Math.max(0, Number(b || 0)), 0);

    return {
      ...cur,
      ai_usage_ledger: {
        daily: { date: today, byDevice: prevDailyByDev },
        monthly: { ym, byDevice: prevMonthlyByDev },
      },
      ai_daily_date: today,
      ai_daily_count: totalDaily,
      ai_monthly_ym: ym,
      ai_monthly_count: totalMonthly,
    };
  });
}

export const mobileBridge = {
  getState: () => loadState(),

  setPref: (key: string, value: string) =>
    mutate((s) => {
      const next = { ...s };
      if (key === "theme") next.theme = value === "light" ? "light" : "dark";
      else if (key === "currency") {
        next.currency = value;
        next.prefs_updated_at = Date.now();
      }
      else if (key === "privacy_mode") next.privacy_mode = value === "1" || value === "true";
      else if (key === "default_monthly_budget") {
        next.default_monthly_budget = Math.max(0, Number(value) || 0);
        next.prefs_updated_at = Date.now();
      }
      else if (key === "tax_rate_pct") {
        next.tax_rate_pct = Math.max(0, Number(value) || 0);
        next.prefs_updated_at = Date.now();
      }
      else if (key === "auto_backup_days") next.auto_backup_days = Math.max(0, Number(value) || 0);
      else if (key === "pin_idle_minutes") next.pin_idle_minutes = Math.max(0, Number(value) || 0);
      else if (key === "pin_lock_on_blur") next.pin_lock_on_blur = value === "1" || value === "true";
      else if (key === "privacy_on_launch") next.privacy_on_launch = value === "1" || value === "true";
      else if (key === "notifications_enabled") next.notifications_enabled = value === "1" || value === "true";
      else if (key === "gemini_api_key") next.gemini_api_key = value.trim();
      else if (key === "ai_enabled") {
        next.ai_enabled = value !== "0" && value !== "false";
        next.ai_plan_updated_at = Date.now();
      }
      else if (key === "ai_byok_enabled") next.ai_byok_enabled = value === "1" || value === "true";
      else if (key === "ai_plan") {
        next.ai_plan = (["free", "pro", "business"].includes(value) ? value : "free") as "free" | "pro" | "business";
        next.ai_plan_updated_at = Date.now();
      }
      else if (key === "ai_plan_billing") next.ai_plan_billing = "monthly";
      else if (key === "ai_plan_expires_at") next.ai_plan_expires_at = value;
      else if (key === "ai_owned_plans") {
        try {
          const parsed = JSON.parse(value || "{}");
          next.ai_owned_plans = parsed && typeof parsed === "object" ? parsed : {};
        } catch {
          next.ai_owned_plans = {};
        }
        next.ai_plan_updated_at = Date.now();
      }
      else if (key === "ai_daily_count") next.ai_daily_count = Math.max(0, Number(value) || 0);
      else if (key === "ai_daily_date") next.ai_daily_date = value;
      else if (key === "ai_monthly_count") next.ai_monthly_count = Math.max(0, Number(value) || 0);
      else if (key === "ai_monthly_ym") next.ai_monthly_ym = value;
      else if (key === "razorpay_key_id") next.razorpay_key_id = value.trim();
      else if (key === "razorpay_last_payment_id") next.razorpay_last_payment_id = value.trim();
      else if (key === "biz_name" || key === "business_name") {
        next.business_profile = { ...next.business_profile, name: value };
        next.prefs_updated_at = Date.now();
      }
      else if (key === "biz_email" || key === "business_email") {
        next.business_profile = { ...next.business_profile, email: value };
        next.prefs_updated_at = Date.now();
      }
      else if (key === "biz_tax_id" || key === "business_tax_id") {
        next.business_profile = { ...next.business_profile, tax_id: value };
        next.prefs_updated_at = Date.now();
      }
      else if (key === "biz_address" || key === "business_address") {
        next.business_profile = { ...next.business_profile, address: value };
        next.prefs_updated_at = Date.now();
      }
      else if (key === "biz_gst_pct" || key === "business_gst_pct") {
        next.business_profile = { ...next.business_profile, default_gst_pct: Math.max(0, Math.min(100, Number(value) || 0)) };
        next.prefs_updated_at = Date.now();
      }
      return next;
    }),

  detectCurrency: () =>
    mutate((s) => {
      const cur = detectLocaleCurrency();
      return { ...s, currency: cur, detected_currency: cur };
    }),

  setMonthlyBudget: (ym: string, amount: Cents) =>
    mutate((s) => ({
      ...s,
      monthly_budgets: { ...s.monthly_budgets, [ym]: Math.max(0, amount) },
    })),

  upsertExpense: (expense: Expense) =>
    mutate((s) => {
      const exists = s.expenses.some((e) => e.id === expense.id);
      return {
        ...s,
        expenses: exists
          ? s.expenses.map((e) => (e.id === expense.id ? expense : e))
          : [expense, ...s.expenses],
      };
    }),

  deleteExpense: (id: string) =>
    mutate((s) => ({
      ...s,
      deleted_ids: withTombstone(s, id),
      expenses: s.expenses.filter((e) => e.id !== id),
    })),

  upsertCategory: (category: Category) =>
    mutate((s) => {
      const exists = s.categories.some((c) => c.id === category.id);
      return {
        ...s,
        categories: exists
          ? s.categories.map((c) => (c.id === category.id ? category : c))
          : [...s.categories, category],
      };
    }),

  deleteCategory: (id: string) =>
    mutate((s) => ({
      ...s,
      deleted_ids: withTombstone(s, id),
      categories: s.categories.filter((c) => c.id !== id),
    })),

  upsertCollection: (collection: Collection) =>
    mutate((s) => {
      const exists = s.collections.some((c) => c.id === collection.id);
      return {
        ...s,
        collections: exists
          ? s.collections.map((c) => (c.id === collection.id ? collection : c))
          : [...s.collections, collection],
      };
    }),

  deleteCollection: (id: string) =>
    mutate((s) => {
      const col = s.collections.find((c) => c.id === id);
      const colLow = (col?.name || "").trim().toLowerCase();
      const removedItems = s.collection_items.filter((i) => i.collection_id === id);
      const removedItemIds = new Set(removedItems.map((i) => i.id));
      const isMatchingLegacy = (e: Expense) =>
        !e.linked_item_id &&
        removedItems.some(
          (it) =>
            it.price > 0 &&
            e.amount === -Math.abs(it.price) &&
            e.title.trim().toLowerCase() === it.name.trim().toLowerCase() &&
            (!colLow || (e.notes || "").toLowerCase().includes(colLow))
        );
      const removedExpIds = s.expenses
        .filter((e) => (e.linked_item_id && removedItemIds.has(e.linked_item_id)) || isMatchingLegacy(e))
        .map((e) => e.id);
      const removedExpSet = new Set(removedExpIds);
      return {
        ...s,
        deleted_ids: withTombstones(s, [id, ...Array.from(removedItemIds), ...removedExpIds]),
        collections: s.collections.filter((c) => c.id !== id),
        collection_items: s.collection_items.filter((i) => i.collection_id !== id),
        expenses: s.expenses.filter((e) => !removedExpSet.has(e.id)),
      };
    }),

  setCollectionMonthBudget: (collectionId: string, ym: string, amount: Cents) =>
    mutate((s) => ({
      ...s,
      collection_month_budgets: {
        ...s.collection_month_budgets,
        [`${collectionId}|${ym}`]: Math.max(0, amount),
      },
    })),

  upsertCollectionItem: (item: CollectionItem) =>
    mutate((s) => {
      const statusStr = String(item.status || "Wishlist").trim();
      const low = statusStr.toLowerCase();
      const isPurchased = low === "purchased";
      const isReverted = ["refunded", "wishlist", "returned", "cancelled", "planned"].includes(low);
      const nowYm = currentYmStr();
      const purchasedMonth = isPurchased
        ? item.purchased_month || nowYm
        : isReverted
        ? null
        : item.purchased_month ?? null;
      const purchasedDate = isPurchased
        ? item.purchased_date ||
          (purchasedMonth && /^\d{4}-\d{2}$/.test(purchasedMonth)
            ? purchasedMonth === nowYm
              ? todayIntDate()
              : Number(purchasedMonth.slice(0, 4)) * 10000 + Number(purchasedMonth.slice(5, 7)) * 100 + 15
            : todayIntDate())
        : isReverted
        ? null
        : item.purchased_date ?? null;

      const normalized: CollectionItem = {
        ...item,
        status: statusStr,
        purchased_month: purchasedMonth,
        purchased_date: purchasedDate,
      };
      const exists = s.collection_items.some((i) => i.id === normalized.id);
      const nextItems = exists
        ? s.collection_items.map((i) => (i.id === normalized.id ? normalized : i))
        : [normalized, ...s.collection_items];

      // Keep linked expense in sync with Purchased status (matches Desktop db.js!)
      let nextExpenses = s.expenses;
      let nextDeleted = s.deleted_ids;
      if (isPurchased && normalized.price > 0) {
        const col = s.collections.find((c) => c.id === normalized.collection_id);
        const existingExp = s.expenses.find((e) => e.linked_item_id === normalized.id);
        const linkedExp: Expense = {
          id: existingExp ? existingExp.id : crypto.randomUUID(),
          title: normalized.name,
          category_id:
            (col && s.categories.some((c) => c.id === col.default_category_id)
              ? col.default_category_id
              : s.categories.find((c) => c.name.toLowerCase() !== "income")?.id) ||
            s.categories[0]?.id ||
            "",
          amount: -Math.abs(normalized.price),
          date: purchasedDate || todayIntDate(),
          notes: `${col ? col.name : "Collection"}${normalized.subtitle ? ` • ${normalized.subtitle}` : ""}`,
          linked_item_id: normalized.id,
          tax_deductible: existingExp ? existingExp.tax_deductible : false,
          account_id: existingExp?.account_id || s.accounts[0]?.id || "acc_main",
          project: col && col.sector && col.sector !== "General" ? col.sector : "",
          reimbursable: existingExp ? existingExp.reimbursable : false,
        };
        nextExpenses = [linkedExp, ...s.expenses.filter((e) => e.linked_item_id !== normalized.id)];
      } else {
        const removedIds = s.expenses.filter((e) => e.linked_item_id === normalized.id).map((e) => e.id);
        if (removedIds.length > 0) {
          nextExpenses = s.expenses.filter((e) => e.linked_item_id !== normalized.id);
          nextDeleted = withTombstones(s, removedIds);
        }
      }

      return {
        ...s,
        deleted_ids: nextDeleted,
        collection_items: nextItems,
        expenses: nextExpenses,
      };
    }),

  deleteCollectionItem: (id: string) =>
    mutate((s) => {
      const item = s.collection_items.find((i) => i.id === id);
      const col = item ? s.collections.find((c) => c.id === item.collection_id) : null;
      const colLow = (col?.name || "").trim().toLowerCase();
      const linkedIds = s.expenses
        .filter((e) => {
          if (e.linked_item_id === id) return true;
          if (
            !e.linked_item_id &&
            item &&
            item.price > 0 &&
            e.amount === -Math.abs(item.price) &&
            e.title.trim().toLowerCase() === item.name.trim().toLowerCase() &&
            (!colLow || (e.notes || "").toLowerCase().includes(colLow))
          ) {
            return true;
          }
          return false;
        })
        .map((e) => e.id);
      const linkedSet = new Set(linkedIds);
      return {
        ...s,
        deleted_ids: withTombstones(s, [id, ...linkedIds]),
        collection_items: s.collection_items.filter((i) => i.id !== id),
        expenses: s.expenses.filter((e) => !linkedSet.has(e.id)),
      };
    }),

  purchaseItemInMonth: (itemId: string, collectionId: string, year: number, month: number) =>
    mutate((s) => {
      const item = s.collection_items.find((i) => i.id === itemId);
      const col = s.collections.find((c) => c.id === collectionId);
      if (!item || !col) return s;
      const ym = monthAsYm({ year, month });
      const date = year * 10000 + month * 100 + Math.min(28, new Date().getDate());
      const updatedItem: CollectionItem = {
        ...item,
        status: "Purchased",
        purchased_month: ym,
        purchased_date: date,
      };
      const existingExp = s.expenses.find((e) => e.linked_item_id === item.id);
      const linkedExp: Expense = {
        id: existingExp ? existingExp.id : crypto.randomUUID(),
        title: item.name,
        category_id: col.default_category_id || s.categories[0]?.id || "",
        amount: -Math.abs(item.price),
        date,
        notes: `${col.name}${item.subtitle ? ` • ${item.subtitle}` : ""}`,
        linked_item_id: item.id,
        tax_deductible: false,
        account_id: s.accounts[0]?.id || "acc_main",
        project: "",
        reimbursable: false,
      };
      return {
        ...s,
        collection_items: s.collection_items.map((i) => (i.id === itemId ? updatedItem : i)),
        expenses: [linkedExp, ...s.expenses.filter((e) => e.linked_item_id !== itemId)],
      };
    }),

  unpurchaseItem: (itemId: string) =>
    mutate((s) => {
      const item = s.collection_items.find((i) => i.id === itemId);
      if (!item) return s;
      const col = s.collections.find((c) => c.id === item.collection_id);
      const revertStatus = col?.wishlist_label || col?.status_options?.[0] || "Wishlist";
      const removedIds = s.expenses.filter((e) => e.linked_item_id === itemId).map((e) => e.id);
      return {
        ...s,
        deleted_ids: removedIds.length > 0 ? withTombstones(s, removedIds) : s.deleted_ids,
        collection_items: s.collection_items.map((i) =>
          i.id === itemId
            ? { ...i, status: revertStatus, purchased_month: null, purchased_date: null }
            : i
        ),
        expenses: s.expenses.filter((e) => e.linked_item_id !== itemId),
      };
    }),

  upsertGoal: (goal: SavingsGoal) =>
    mutate((s) => {
      const exists = s.goals.some((g) => g.id === goal.id);
      return {
        ...s,
        goals: exists ? s.goals.map((g) => (g.id === goal.id ? goal : g)) : [...s.goals, goal],
      };
    }),

  deleteGoal: (id: string) =>
    mutate((s) => ({ ...s, deleted_ids: withTombstone(s, id), goals: s.goals.filter((g) => g.id !== id) })),

  upsertSubscription: (subscription: Subscription) =>
    mutate((s) => {
      const exists = s.subscriptions.some((x) => x.id === subscription.id);
      return {
        ...s,
        subscriptions: exists
          ? s.subscriptions.map((x) => (x.id === subscription.id ? subscription : x))
          : [...s.subscriptions, subscription],
      };
    }),

  deleteSubscription: (id: string) =>
    mutate((s) => ({ ...s, deleted_ids: withTombstone(s, id), subscriptions: s.subscriptions.filter((x) => x.id !== id) })),

  paySubscriptionMonth: (id: string, year: number, month: number) =>
    mutate((s) => {
      const sub = s.subscriptions.find((x) => x.id === id);
      if (!sub) return s;
      const ym = monthAsYm({ year, month });
      const paid = new Set(sub.paid_months || []);
      if (paid.has(ym)) return s;
      paid.add(ym);
      const day = Math.max(1, Math.min(28, sub.billing_day || 1));
      const exp: Expense = {
        id: crypto.randomUUID(),
        title: `${sub.name} (Bill)`,
        category_id: sub.category_id || s.categories[0]?.id || "",
        amount: -Math.abs(sub.amount),
        date: year * 10000 + month * 100 + day,
        notes: `Recurring bill • ${ym}`,
        linked_item_id: null,
        tax_deductible: false,
        account_id: s.accounts[0]?.id || "acc_main",
        project: "",
        reimbursable: false,
      };
      return {
        ...s,
        subscriptions: s.subscriptions.map((x) =>
          x.id === id ? { ...x, paid_months: Array.from(paid) } : x
        ),
        expenses: [exp, ...s.expenses],
      };
    }),

  upsertAccount: (account: Account) =>
    mutate((s) => {
      const exists = s.accounts.some((a) => a.id === account.id);
      return {
        ...s,
        accounts: exists
          ? s.accounts.map((a) => (a.id === account.id ? account : a))
          : [...s.accounts, account],
      };
    }),

  deleteAccount: (id: string) =>
    mutate((s) => ({
      ...s,
      deleted_ids: s.accounts.length > 1 ? withTombstone(s, id) : s.deleted_ids,
      accounts: s.accounts.length > 1 ? s.accounts.filter((a) => a.id !== id) : s.accounts,
    })),

  transferBetweenAccounts: (fromId: string, toId: string, amount: Cents, note: string) =>
    mutate((s) => {
      const fromAcc = s.accounts.find((a) => a.id === fromId);
      const toAcc = s.accounts.find((a) => a.id === toId);
      if (!fromAcc || !toAcc || amount <= 0) return s;
      const date = todayIntDate();
      const catId = s.categories[0]?.id || "";
      const outExp: Expense = {
        id: crypto.randomUUID(),
        title: `Transfer to ${toAcc.name}`,
        category_id: catId,
        amount: -Math.abs(amount),
        date,
        notes: note || "Wallet transfer",
        linked_item_id: null,
        tax_deductible: false,
        account_id: fromId,
        project: "",
        reimbursable: false,
      };
      const inExp: Expense = {
        id: crypto.randomUUID(),
        title: `Transfer from ${fromAcc.name}`,
        category_id: s.categories.find((c) => c.name === "Income")?.id || catId,
        amount: Math.abs(amount),
        date,
        notes: note || "Wallet transfer",
        linked_item_id: null,
        tax_deductible: false,
        account_id: toId,
        project: "",
        reimbursable: false,
      };
      return { ...s, expenses: [inExp, outExp, ...s.expenses] };
    }),

  upsertInvoice: (invoice: Invoice) =>
    mutate((s) => {
      const exists = s.invoices.some((inv) => inv.id === invoice.id);
      return {
        ...s,
        invoices: exists
          ? s.invoices.map((inv) => (inv.id === invoice.id ? invoice : inv))
          : [invoice, ...s.invoices],
      };
    }),

  deleteInvoice: (id: string) =>
    mutate((s) => ({ ...s, deleted_ids: withTombstone(s, id), invoices: s.invoices.filter((inv) => inv.id !== id) })),

  markInvoicePaid: (id: string) =>
    mutate((s) => {
      const inv = s.invoices.find((x) => x.id === id);
      if (!inv) return s;
      const incCat = s.categories.find((c) => c.name === "Income")?.id || s.categories[0]?.id || "";
      const exp: Expense = {
        id: crypto.randomUUID(),
        title: `Invoice ${inv.invoice_number} — ${inv.client_name}`,
        category_id: incCat,
        amount: Math.abs(inv.amount),
        date: todayIntDate(),
        notes: inv.project || "Invoice paid",
        linked_item_id: null,
        tax_deductible: false,
        account_id: s.accounts[0]?.id || "acc_main",
        project: inv.project || "",
        reimbursable: false,
      };
      return {
        ...s,
        invoices: s.invoices.map((x) =>
          x.id === id ? { ...x, status: "Paid", linked_expense_id: exp.id } : x
        ),
        expenses: [exp, ...s.expenses],
      };
    }),

  unmarkInvoicePaid: (id: string) =>
    mutate((s) => {
      const inv = s.invoices.find((x) => x.id === id);
      if (!inv) return s;
      return {
        ...s,
        invoices: s.invoices.map((x) =>
          x.id === id ? { ...x, status: "Sent", linked_expense_id: null } : x
        ),
        expenses: inv.linked_expense_id
          ? s.expenses.filter((e) => e.id !== inv.linked_expense_id)
          : s.expenses,
      };
    }),

  exportInvoiceHtml: async (invoiceId: string) => {
    const s = await loadState();
    const inv = s.invoices.find((x) => x.id === invoiceId);
    if (!inv) return false;
    const esc = (v: string) =>
      String(v || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    const fmt = (cents: number) =>
      `${s.currency}${(Math.abs(cents) / 100).toLocaleString(s.currency === "₹" ? "en-IN" : "en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    const fmtDate = (d: number) => {
      const y = Math.floor(d / 10000);
      const m = Math.floor((d % 10000) / 100);
      const day = d % 100;
      return `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    };

    const biz = s.business_profile || { name: "", email: "", tax_id: "", address: "" };
    const bizName = biz.name || "SpendTrace";
    const isPaid = inv.status === "Paid";
    const hasDueDate = !isPaid && Number(inv.due_date || 0) > 0;
    const lineItems =
      Array.isArray(inv.items) && inv.items.length > 0
        ? inv.items
        : [{ description: inv.project || "Item / Service", qty: 1, unit_price: inv.amount }];
    const subtotal = lineItems.reduce(
      (acc, it) => acc + Math.round(Number(it.qty || 1) * Number(it.unit_price || 0)),
      0
    );
    const discountCents = Math.round(subtotal * (Number(inv.discount_pct || 0) / 100));
    const afterDisc = Math.max(0, subtotal - discountCents);
    const taxCents = Math.round(afterDisc * (Number(inv.tax_pct || 0) / 100));
    const grandTotal = inv.amount || afterDisc + taxCents;

    const rowsHtml = lineItems
      .map((it, idx) => {
        const qty = Number(it.qty || 1);
        const unit = Number(it.unit_price || 0);
        const total = Math.round(qty * unit);
        return `<tr><td style="color:#64748b">${idx + 1}</td><td><strong>${esc(it.description)}</strong></td><td style="text-align:center">${qty}</td><td style="text-align:right">${fmt(unit)}</td><td style="text-align:right;font-weight:700">${fmt(total)}</td></tr>`;
      })
      .join("");

    const badgeBg = isPaid ? "#dcfce7" : inv.status === "Overdue" ? "#fee2e2" : "#ede9fe";
    const badgeFg = isPaid ? "#15803d" : inv.status === "Overdue" ? "#b91c1c" : "#6d28d9";

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${esc(inv.invoice_number)}</title><style>body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;padding:24px;color:#0f172a;background:#fff;margin:0;}.bar{height:5px;border-radius:99px;background:linear-gradient(90deg,#7c3aed,#4f46e5,#0d9488);margin-bottom:20px;}.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1.5px solid #e2e8f0;padding-bottom:16px;gap:14px;}.brand{font-size:22px;font-weight:800;}.muted{color:#64748b;font-size:12px;line-height:1.5;margin-top:4px;}.badge{display:inline-block;padding:4px 12px;border-radius:999px;font-size:10.5px;font-weight:800;background:${badgeBg};color:${badgeFg};text-transform:uppercase;letter-spacing:.07em;margin-top:6px;}.grid{display:grid;grid-template-columns:1.2fr 1fr;gap:14px;margin:18px 0;}.box{padding:12px 14px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;}.lbl{font-size:9.5px;text-transform:uppercase;letter-spacing:.08em;color:#64748b;font-weight:700;margin-bottom:4px;}.val{font-size:14px;font-weight:700;}table{width:100%;border-collapse:collapse;margin-top:14px;font-size:12.5px;}th,td{padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:left;}th{background:#f1f5f9;font-size:10px;text-transform:uppercase;color:#475569;}.sumwrap{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-top:18px;}.stamp{padding:9px 14px;border-radius:10px;border:2px dashed #16a34a;color:#15803d;background:#f0fdf4;}.stamp strong{display:block;font-size:13px;letter-spacing:.1em;}.stamp span{font-size:10.5px;color:#166534;}.sum{margin-left:auto;min-width:230px;font-size:12.5px;}.srow{display:flex;justify-content:space-between;padding:5px 0;color:#475569;}.stotal{display:flex;justify-content:space-between;padding:10px 0 0;margin-top:6px;border-top:2px solid #0f172a;font-size:17px;font-weight:800;}.bal{display:flex;justify-content:space-between;padding-top:5px;font-size:12px;font-weight:700;color:#15803d;}.notes{margin-top:20px;padding:12px 14px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;font-size:11.5px;color:#334155;}.foot{margin-top:24px;font-size:10.5px;color:#94a3b8;border-top:1px solid #e2e8f0;padding-top:10px;display:flex;justify-content:space-between;}</style></head><body><div class="bar"></div><div class="top"><div><div class="brand">${esc(bizName)}</div><div class="muted">${biz.address ? `${esc(biz.address)}<br/>` : ""}${biz.email ? esc(biz.email) : ""}${biz.email && biz.tax_id ? " &bull; " : ""}${biz.tax_id ? `GST/Tax ID: ${esc(biz.tax_id)}` : ""}</div></div><div style="text-align:right"><div style="font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:#64748b;font-weight:700">${isPaid ? "Tax Invoice / Paid Receipt" : "Tax Invoice"}</div><div style="font-size:19px;font-weight:800;margin-top:2px">${esc(inv.invoice_number)}</div><div class="badge">${isPaid ? "PAID IN FULL" : esc(inv.status)}</div></div></div><div class="grid"><div class="box"><div class="lbl">Billed To</div><div class="val">${esc(inv.client_name)}</div><div class="muted">${inv.client_email ? `${esc(inv.client_email)}<br/>` : ""}${inv.client_address ? esc(inv.client_address) : ""}</div></div><div class="box" style="text-align:right"><div class="lbl">Invoice Details</div><div class="muted" style="color:#0f172a"><strong>Invoice Date:</strong> ${fmtDate(inv.issue_date || inv.due_date || todayIntDate())}<br/>${hasDueDate ? `<strong>Due Date:</strong> ${fmtDate(inv.due_date)}<br/>` : ""}${inv.project ? `<strong>Order / Ref:</strong> ${esc(inv.project)}` : ""}</div></div></div><table><thead><tr><th>#</th><th>Item / Description</th><th style="text-align:center">Qty</th><th style="text-align:right">Rate</th><th style="text-align:right">Amount</th></tr></thead><tbody>${rowsHtml}</tbody></table><div class="sumwrap">${isPaid ? `<div class="stamp"><strong>PAID</strong><span>${esc(inv.payment_terms || "Payment received in full")}</span></div>` : "<div></div>"}<div class="sum"><div class="srow"><span>Subtotal</span><span>${fmt(subtotal)}</span></div>${discountCents > 0 ? `<div class="srow"><span>Discount (${inv.discount_pct}%)</span><span>-${fmt(discountCents)}</span></div>` : ""}${taxCents > 0 ? `<div class="srow"><span>Tax / GST (${inv.tax_pct}%)</span><span>+${fmt(taxCents)}</span></div>` : ""}<div class="stotal"><span>${isPaid ? "Total Paid" : "Grand Total"}</span><span>${fmt(grandTotal)}</span></div>${isPaid ? `<div class="bal"><span>Balance Due</span><span>${fmt(0)}</span></div>` : ""}</div></div>${(inv.payment_terms || inv.notes) ? `<div class="notes">${!isPaid && inv.payment_terms ? `<strong>Payment Terms:</strong> ${esc(inv.payment_terms)}<br/>` : ""}${inv.notes ? `<strong>Notes:</strong> ${esc(inv.notes)}` : ""}</div>` : ""}<div class="foot"><span>Generated by SpendTrace v${APP_VERSION}</span><span>Thank you for your business!</span></div></body></html>`;

    const native = getNativeHelperPlugin();
    if (native) {
      await native.printHtmlToPdf({ html, jobName: `Invoice-${inv.invoice_number || "SpendTrace"}` });
      return true;
    }
    if (typeof window !== "undefined") {
      const w = window.open("", "_blank");
      if (w) {
        w.document.write(html);
        w.document.close();
        w.focus();
        setTimeout(() => w.print(), 250);
        return true;
      }
    }
    return false;
  },

  exportTaxReportCsv: async (year: number) => {
    const s = await loadState();
    const rows = s.expenses.filter(
      (e) => Math.floor(e.date / 10000) === year && e.tax_deductible
    );
    const csv = [
      "Date,Title,Amount,Project,Notes",
      ...rows.map((e) => `${e.date},"${e.title.replace(/"/g, '""')}",${(e.amount / 100).toFixed(2)},"${e.project}","${e.notes.replace(/"/g, '""')}"`),
    ].join("\n");
    downloadBlobFile(`SpendTrace-Tax-${year}.csv`, csv, "text/csv");
    return true;
  },

  applyPreset: (preset: WorkspacePresetKey) =>
    mutate((s) => {
      const pack = PRESET_PACKS[preset];
      if (!pack) return s;
      const cats = [...s.categories];
      for (const c of pack.cats) {
        if (!cats.some((x) => x.name.toLowerCase() === c.name.toLowerCase())) {
          cats.push({ id: crypto.randomUUID(), name: c.name, color: c.color, monthly_limit: null });
        }
      }
      const cols = [...s.collections];
      for (const col of pack.cols) {
        if (!cols.some((x) => x.name.toLowerCase() === col.name.toLowerCase())) {
          cols.push({
            id: crypto.randomUUID(),
            name: col.name,
            description: col.desc,
            color: "#A78BFA",
            default_category_id: cats[0]?.id || "",
            default_monthly_budget: s.currency === "₹" ? 500000 : 15000,
            sector: col.sector,
            wishlist_label: col.statuses[0] || "Wishlist",
            owned_label: col.statuses[1] || "Owned",
            status_options: col.statuses,
          });
        }
      }
      const installed = Array.from(new Set([...s.installed_presets, preset]));
      return { ...s, categories: cats, collections: cols, installed_presets: installed };
    }),

  seedBlank: () => persistState(createInitialState()),

  exportCsvDialog: async () => {
    const s = await loadState();
    const catMap = new Map(s.categories.map((c) => [c.id, c.name]));
    const csv = [
      "Date,Title,Category,Amount,TaxDeductible,Notes",
      ...s.expenses.map(
        (e) =>
          `${e.date},"${e.title.replace(/"/g, '""')}","${catMap.get(e.category_id) || "Other"}",${(
            e.amount / 100
          ).toFixed(2)},${e.tax_deductible ? "Yes" : "No"},"${e.notes.replace(/"/g, '""')}"`
      ),
    ].join("\n");
    downloadBlobFile(`SpendTrace-Ledger-${todayIntDate()}.csv`, csv, "text/csv");
    return true;
  },

  importCsvDialog: async () => {
    const picked = await pickLocalFile(".csv,text/csv");
    if (!picked) return null;
    const s = await loadState();
    const rows = parseCsvRows(picked.text, s.categories, s.expenses).filter((r) => !r.isDuplicate);
    return mobileBridge.smartImportCommit(rows);
  },

  backupDbDialog: async () => {
    const s = await loadState();
    downloadBlobFile(
      `SpendTrace-Vault-${todayIntDate()}.json`,
      JSON.stringify(s, null, 2),
      "application/json"
    );
    await mutate((cur) => ({ ...cur, last_backup_at: new Date().toISOString() }));
    return true;
  },

  restoreDbDialog: async () => {
    const picked = await pickLocalFile(".json,application/json");
    if (!picked) return null;
    const parsed = JSON.parse(picked.text);
    if (!parsed || !Array.isArray(parsed.expenses)) {
      throw new Error("Invalid SpendTrace vault backup JSON file.");
    }
    return persistState({ ...createInitialState(), ...parsed });
  },

  pickBackupFolder: async () => null,

  runAutoBackupNow: async () => {
    await mobileBridge.backupDbDialog();
    const state = await loadState();
    return {
      dest: "Downloads/SpendTrace-Vault.json",
      cloudUploaded: false,
      timestamp: new Date().toISOString(),
      state,
    };
  },

  openBackupFolder: async () => {},

  gdriveConnect: async () => {
    const native = getNativeHelperPlugin();
    if (!native) {
      throw new Error("Native Google Sign-In requires the installed SpendTrace Android app.");
    }
    const res = await native.googleAuthLogin();
    saveGoogleTokens({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      expiresAt: res.expiresAt,
      email: res.email,
    });
    const user: AuthUser = {
      id: res.id || "google-user",
      name: res.name || res.email,
      email: res.email,
      avatar: res.avatar || null,
      provider: "google",
    };
    const nextEmail = String(res.email || "").trim().toLowerCase();
    const prevEmail =
      typeof localStorage !== "undefined"
        ? (localStorage.getItem(LAST_ACCOUNT_EMAIL_KEY) || "").trim().toLowerCase()
        : "";
    if (typeof localStorage !== "undefined" && nextEmail) {
      localStorage.setItem(LAST_ACCOUNT_EMAIL_KEY, nextEmail);
    }
    // If signing in with a DIFFERENT Google account, isolate its vault cleanly instead of mixing accounts!
    const switchingAccounts = Boolean(prevEmail && nextEmail && prevEmail !== nextEmail);
    if (switchingAccounts) {
      saveLastSyncedHash("");
    }
    const state = await mutate(
      (s) => ({
        ...(switchingAccounts ? createInitialState() : s),
        auth_user: user,
        gdrive_connected: true,
        gdrive_token_configured: true,
        gdrive_email: res.email,
      }),
      false
    );
    return { email: res.email, state };
  },

  gdriveDisconnect: () => {
    saveGoogleTokens(null);
    return mutate((s) => ({
      ...s,
      gdrive_connected: false,
      gdrive_token_configured: false,
      gdrive_email: "",
    }));
  },

  uploadBackupGdrive: async () => {
    const accessToken = await getValidMobileAccessToken();
    const folderId = await findOrCreateDriveFolder(accessToken);
    const s = await loadState();
    const fileName = `SpendTrace-Mobile-Vault-${todayIntDate()}.json`;
    const boundary = "spendtrace_boundary_" + Date.now();
    const metadata = JSON.stringify({
      name: fileName,
      parents: [folderId],
      mimeType: "application/json",
    });
    const body = [
      `--${boundary}`,
      "Content-Type: application/json; charset=UTF-8",
      "",
      metadata,
      `--${boundary}`,
      "Content-Type: application/json",
      "",
      JSON.stringify(s),
      `--${boundary}--`,
    ].join("\r\n");

    const resp = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body,
      }
    );
    if (!resp.ok) {
      throw new Error(`Google Drive upload failed (HTTP ${resp.status}).`);
    }
    const uploaded = await resp.json();
    const state = await mutate((cur) => ({
      ...cur,
      last_backup_at: new Date().toISOString(),
    }));
    return { fileId: String(uploaded.id || ""), fileName, state };
  },

  gdriveRestoreLatest: async () => {
    const accessToken = await getValidMobileAccessToken();
    const folderId = await findOrCreateDriveFolder(accessToken);
    const q = encodeURIComponent(
      `'${folderId}' in parents and mimeType='application/json' and trashed=false`
    );
    const listResp = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=1&fields=files(id,name,modifiedTime)`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!listResp.ok) throw new Error(`Could not list Drive backups (HTTP ${listResp.status}).`);
    const listData = await listResp.json();
    const latest = listData?.files?.[0];
    if (!latest) throw new Error("No SpendTrace Mobile JSON backup found in Google Drive yet.");

    const dlResp = await fetch(`https://www.googleapis.com/drive/v3/files/${latest.id}?alt=media`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!dlResp.ok) throw new Error(`Could not download Drive backup (HTTP ${dlResp.status}).`);
    const parsed = await dlResp.json();
    const cur = await loadState();
    const restored = await persistState({
      ...createInitialState(),
      ...parsed,
      auth_user: cur.auth_user,
      gdrive_connected: true,
      gdrive_token_configured: true,
      gdrive_email: cur.gdrive_email,
    });
    return {
      fileName: String(latest.name || "SpendTrace-Mobile-Vault.json"),
      modifiedTime: String(latest.modifiedTime || new Date().toISOString()),
      state: restored,
    };
  },

  authGoogleLogin: async (): Promise<{ user: AuthUser; state: AppStatePayload }> => {
    const res = await mobileBridge.gdriveConnect();
    return { user: res.state.auth_user!, state: res.state };
  },

  authCancelLogin: async () => {
    const native = getNativeHelperPlugin();
    if (native) await native.cancelGoogleAuth().catch(() => {});
    return true;
  },

  authLogout: async () => {
    const cur = await loadState();
    const desk = cur.linked_desktop;
    if (desk && desk.host) {
      try {
        await fetch(`http://${desk.host}:${desk.port}/unlink`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-SpendTrace-Token": desk.sessionToken || "",
          },
          body: JSON.stringify({ sessionToken: desk.sessionToken || "" }),
        });
      } catch {
        // ignore if Windows PC is offline
      }
    }
    saveGoogleTokens(null);
    saveLastSyncedHash("");
    return mutate(
      (s) => ({
        ...s,
        auth_user: null,
        gdrive_connected: false,
        gdrive_token_configured: false,
        gdrive_email: "",
        linked_desktop: null,
      }),
      false
    );
  },

  checkForUpdates: async (): Promise<UpdateCheckResult> => {
    let activeVer = APP_VERSION;
    const nativeOta = getNativeOtaPlugin();
    if (nativeOta) {
      try {
        const v = await nativeOta.getActiveVersion();
        if (v?.version) activeVer = v.version;
      } catch {
        // fallback to APP_VERSION
      }
    }
    try {
      let m: Record<string, unknown> | null = null;
      // 1. Zero-cache GitHub Contents API raw endpoint first (no 5-minute Fastly CDN lag!)
      try {
        const apiResp = await fetch(
          `https://api.github.com/repos/NotSubhan77/SpentTrace/contents/updates/latest.json?ref=main&t=${Date.now()}`,
          {
            cache: "no-store",
            headers: { Accept: "application/vnd.github.raw" },
          }
        );
        if (apiResp.ok) m = await apiResp.json();
      } catch {
        // fall through to raw CDN
      }
      if (!m) {
        const resp = await fetch(
          `https://raw.githubusercontent.com/NotSubhan77/SpentTrace/main/updates/latest.json?t=${Date.now()}`,
          { cache: "no-store" }
        );
        if (!resp.ok) throw new Error("Offline");
        m = await resp.json();
      }
      const latest = String(m?.version || activeVer).replace(/^v/i, "").trim();
      const updateAvailable = compareSemver(latest, activeVer) > 0;
      return {
        currentVersion: activeVer,
        latestVersion: latest,
        updateAvailable,
        releaseNotes: updateAvailable
          ? String(m?.notes || `SpendTrace v${latest} live mobile update available.`)
          : `SpendTrace Mobile v${activeVer} is already up to date.`,
        downloadUrl: updateAvailable && m?.bundleUrl ? String(m.bundleUrl) : null,
        htmlUrl: "https://github.com/NotSubhan77/SpentTrace/releases",
      };
    } catch {
      return {
        currentVersion: activeVer,
        latestVersion: activeVer,
        updateAvailable: false,
        releaseNotes: `SpendTrace Mobile v${activeVer} is up to date.`,
        downloadUrl: null,
        htmlUrl: null,
      };
    }
  },

  downloadAndInstallUpdate: async (downloadUrl: string) => {
    const nativeOta = getNativeOtaPlugin();
    if (!nativeOta) {
      throw new Error("In-app Android OTA updater requires the installed SpendTrace APK.");
    }
    let handle: { remove: () => void } | null = null;
    if (nativeOta.addListener) {
      try {
        handle = await nativeOta.addListener("otaProgress", (data) => {
          otaProgressListeners.forEach((cb) => cb(data));
        });
      } catch {
        // ignore listener failure
      }
    }
    try {
      const res = await nativeOta.applyOtaBundle({ bundleUrl: downloadUrl });
      return { path: res.path || "Applied OTA" };
    } finally {
      if (handle) handle.remove();
    }
  },

  onUpdateDownloadProgress: (cb: OtaProgressCb) => {
    otaProgressListeners.add(cb);
    return () => {
      otaProgressListeners.delete(cb);
    };
  },

  // ---- Phone-First Windows PC Linking & Wi-Fi Sync ----
  pairWithWindowsDesktop: async (pair: {
    host: string;
    port: number;
    code: string;
    token?: string;
    name?: string;
  }): Promise<AppStatePayload> => {
    const cur = await loadState();
    const phoneId = cur.auth_user?.id || "android-phone";
    const phoneName =
      typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent)
        ? "Android Phone"
        : "SpendTrace Mobile";

    const resp = await fetch(`http://${pair.host}:${pair.port}/pair`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: pair.code,
        token: pair.token || "",
        phoneId,
        phoneName,
        authUser: cur.auth_user || null,
        vault: cur,
      }),
    });
    const json = await resp.json();
    if (!resp.ok || !json.ok) {
      throw new Error(json.error || `Could not pair with Windows (${resp.status}).`);
    }

    const remote = json.mergedState as AppStatePayload | undefined;
    const nowIso = json.syncedAt || new Date().toISOString();
    const saved = await mutate(
      (s) => {
        const linkedDesk = {
          host: pair.host,
          port: pair.port,
          name: String(json.desktopName || pair.name || "Windows PC"),
          sessionToken: String(json.sessionToken || ""),
          linkedAt: nowIso,
          lastSync: nowIso,
        };
        if (remote) {
          return {
            ...applyRemoteSnapshot(s, remote, nowIso, json.geminiApiKey),
            linked_desktop: linkedDesk,
          };
        }
        return {
          ...s,
          gemini_api_key: json.geminiApiKey || s.gemini_api_key,
          linked_desktop: linkedDesk,
        };
      },
      false
    );
    saveLastSyncedHash(String(json.vaultHash || computeVaultHash(saved)));
    return saved;
  },

  syncWithWindowsDesktop: async (): Promise<AppStatePayload> => {
    const cur = await loadState();
    const desk = cur.linked_desktop;
    if (!desk || !desk.host || !desk.sessionToken) {
      throw new Error("No Windows PC linked yet. Scan the QR code on Windows first.");
    }
    const baseHash = readLastSyncedHash();
    const resp = await fetch(`http://${desk.host}:${desk.port}/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-SpendTrace-Token": desk.sessionToken,
      },
      body: JSON.stringify({
        sessionToken: desk.sessionToken,
        mode: "merge",
        baseHash,
        authUser: cur.auth_user || null,
        vault: cur,
      }),
    });
    const json = await resp.json();
    if (resp.status === 401) {
      saveLastSyncedHash("");
      await mutate((s) => ({ ...s, linked_desktop: null }), false);
      throw new Error(json.error || "Windows PC was unlinked. Scan the QR code on Windows to link again.");
    }
    if (!resp.ok || !json.ok) {
      throw new Error(json.error || `Wi-Fi Sync failed (${resp.status}).`);
    }
    const remote = json.mergedState as AppStatePayload | undefined;
    const nowIso = json.syncedAt || new Date().toISOString();
    const saved = await mutate(
      (s) =>
        remote
          ? applyRemoteSnapshot(s, remote, nowIso, json.geminiApiKey)
          : {
              ...s,
              gemini_api_key: json.geminiApiKey || s.gemini_api_key,
              linked_desktop: s.linked_desktop ? { ...s.linked_desktop, lastSync: nowIso } : null,
            },
      false
    );
    saveLastSyncedHash(String(json.vaultHash || computeVaultHash(saved)));
    return saved;
  },

  unlinkWindowsDesktop: async (): Promise<AppStatePayload> => {
    const cur = await loadState();
    const desk = cur.linked_desktop;
    if (desk && desk.host) {
      try {
        await fetch(`http://${desk.host}:${desk.port}/unlink`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-SpendTrace-Token": desk.sessionToken || "",
          },
          body: JSON.stringify({ sessionToken: desk.sessionToken || "" }),
        });
      } catch {
        // Still clear local link if PC is offline
      }
    }
    saveLastSyncedHash("");
    return mutate((s) => ({ ...s, linked_desktop: null }), false);
  },

  checkDesktopLinkStatus: async (): Promise<{ unlinked: boolean; state?: AppStatePayload }> => {
    const tick = await mobileBridge.liveSyncTick();
    return { unlinked: Boolean(tick.unlinked), state: tick.state };
  },

  liveSyncTick: async (): Promise<{
    changed: boolean;
    unlinked?: boolean;
    direction?: "pulled" | "pushed";
    state?: AppStatePayload;
  }> => {
    if (liveSyncInFlight) {
      liveSyncQueued = true;
      return { changed: false };
    }
    liveSyncInFlight = true;
    liveSyncQueued = false;

    const cur = await loadState();
    const desk = cur.linked_desktop;
    if (!cur.auth_user || !desk || !desk.host || !desk.sessionToken) {
      liveSyncInFlight = false;
      return { changed: false };
    }
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutId = ctrl ? setTimeout(() => ctrl.abort(), 2200) : null;
    try {
      const resp = await fetch(
        `http://${desk.host}:${desk.port}/status?token=${encodeURIComponent(desk.sessionToken)}`,
        {
          method: "GET",
          cache: "no-store",
          headers: { "X-SpendTrace-Token": desk.sessionToken },
          signal: ctrl ? ctrl.signal : undefined,
        }
      );
      if (!resp.ok) return { changed: false };
      const status = await resp.json();
      if (!status || status.ok !== true) return { changed: false };

      // 1. Real-time Desktop → Phone unlink detection
      if (status.linked === false || status.tokenValid === false) {
        saveLastSyncedHash("");
        const nextState = await mutate((s) => ({ ...s, linked_desktop: null }), false);
        return { changed: true, unlinked: true, state: nextState };
      }

      const pcHash = String(status.vaultHash || "");
      if (!pcHash) return { changed: false };

      const localHash = computeVaultHash(cur);
      const baseHash = readLastSyncedHash();

      // Already 100% identical — zero network transfer, zero re-render!
      if (localHash === pcHash) {
        if (baseHash !== pcHash) saveLastSyncedHash(pcHash);
        return { changed: false };
      }

      // 2. Windows PC changed while Phone was untouched → PULL exact PC snapshot in real time!
      if (baseHash && localHash === baseHash && pcHash !== baseHash) {
        const pullResp = await fetch(
          `http://${desk.host}:${desk.port}/vault?token=${encodeURIComponent(desk.sessionToken)}`,
          {
            method: "GET",
            cache: "no-store",
            headers: { "X-SpendTrace-Token": desk.sessionToken },
          }
        );
        if (!pullResp.ok) return { changed: false };
        const pullJson = await pullResp.json();
        if (pullJson?.ok && pullJson.mergedState) {
          const nowIso = pullJson.syncedAt || new Date().toISOString();
          const updated = await mutate(
            (s) => applyRemoteSnapshot(s, pullJson.mergedState, nowIso, pullJson.geminiApiKey),
            false
          );
          const localAfterPull = computeVaultHash(updated);
          const remoteHash = String(pullJson.vaultHash || "");
          if (remoteHash && localAfterPull === remoteHash) {
            saveLastSyncedHash(remoteHash);
          } else {
            // Local preserved newer CRDT usage / LWW plan; trigger immediate push so PC converges cleanly
            liveSyncQueued = true;
          }
          return { changed: true, direction: "pulled", state: updated };
        }
        return { changed: false };
      }

      // 3. Phone changed (or both changed offline) → PUSH or MERGE with PC in real time!
      const mode = baseHash && pcHash === baseHash ? "push" : "merge";
      const pushResp = await fetch(`http://${desk.host}:${desk.port}/sync`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-SpendTrace-Token": desk.sessionToken,
        },
        body: JSON.stringify({
          sessionToken: desk.sessionToken,
          mode,
          baseHash,
          authUser: cur.auth_user || null,
          vault: cur,
        }),
      });
      if (pushResp.status === 401) {
        saveLastSyncedHash("");
        const nextState = await mutate((s) => ({ ...s, linked_desktop: null }), false);
        return { changed: true, unlinked: true, state: nextState };
      }
      if (!pushResp.ok) return { changed: false };
      const pushJson = await pushResp.json();
      if (pushJson?.ok && pushJson.mergedState) {
        const nowIso = pushJson.syncedAt || new Date().toISOString();
        const updated = await mutate(
          (s) => applyRemoteSnapshot(s, pushJson.mergedState, nowIso, pushJson.geminiApiKey),
          false
        );
        saveLastSyncedHash(String(pushJson.vaultHash || computeVaultHash(updated)));
        return { changed: true, direction: "pushed", state: updated };
      }
      return { changed: false };
    } catch {
      // PC offline / asleep / phone on mobile data — preserve link cleanly
      return { changed: false };
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      liveSyncInFlight = false;
      if (liveSyncQueued) {
        liveSyncQueued = false;
        scheduleBackgroundPush();
      }
    }
  },

  openExternalUrl: async (url: string) => {
    if (typeof window !== "undefined") window.open(url, "_blank", "noopener,noreferrer");
  },

  aiChat: async (year: number, month: number, question: string) => {
    const s = await loadState();
    assertMobileAiQuota(s);
    const ctx = buildCompactContext(s, year, month);
    const out = await callGeminiDirect(
      s.gemini_api_key,
      "You are SpendTrace AI, a concise personal & business finance assistant. Use exact numbers from the user's live context.",
      [{ text: `${ctx}\n\nUser Question: ${question}` }]
    );
    await recordMobileAiQuotaUse();
    return out;
  },

  aiInsights: async (year: number, month: number) => {
    const s = await loadState();
    assertMobileAiQuota(s);
    const ctx = buildCompactContext(s, year, month);
    const out = await callGeminiDirect(
      s.gemini_api_key,
      "Give 3 concise, high-impact financial insights & budget tips in markdown based strictly on the provided snapshot.",
      [{ text: ctx }]
    );
    await recordMobileAiQuotaUse();
    return out;
  },

  aiMagicLog: async (year: number, month: number, sentence: string) => {
    const s = await loadState();
    assertMobileAiQuota(s);
    const catList = s.categories.map((c) => c.name).join(", ");
    const today = `${year}-${String(month).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}`;
    const raw = await callGeminiDirect(
      s.gemini_api_key,
      `Parse the user's sentence into a raw JSON array of transactions: [{"title":"...","amount":123.45,"is_income":false,"category":"one of [${catList}]","tax_deductible":false,"date":"YYYY-MM-DD","notes":""}]. Default date: ${today}. Return ONLY JSON array.`,
      [{ text: sentence }]
    );
    await recordMobileAiQuotaUse();
    const items = JSON.parse(extractJsonBlock(raw, "[", "]"));
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error("Could not parse transactions from that sentence.");
    }
    const newExps: Expense[] = items.map((it) => {
      const cat =
        s.categories.find((c) => c.name.toLowerCase() === String(it.category || "").toLowerCase()) ||
        s.categories[0];
      const cents = Math.round(Math.abs(Number(it.amount || 0)) * 100);
      const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(it.date || today));
      const dt = dm ? Number(dm[1]) * 10000 + Number(dm[2]) * 100 + Number(dm[3]) : todayIntDate();
      return {
        id: crypto.randomUUID(),
        title: String(it.title || "Entry").trim(),
        category_id: cat?.id || "",
        amount: it.is_income ? cents : -cents,
        date: dt,
        notes: String(it.notes || "Logged via SpendTrace AI"),
        linked_item_id: null,
        tax_deductible: Boolean(it.tax_deductible),
        account_id: s.accounts[0]?.id || "acc_main",
        project: "",
        reimbursable: false,
      };
    });
    const state = await mutate((cur) => ({ ...cur, expenses: [...newExps, ...cur.expenses] }));
    return { count: newExps.length, state };
  },

  aiGenerateStatuses: async (name: string, sector: string, description: string) => {
    const s = await loadState();
    assertMobileAiQuota(s);
    const raw = await callGeminiDirect(
      s.gemini_api_key,
      'Return ONLY a raw JSON array of 5-6 concise 1-2 word lifecycle statuses for this collection (planned first, owned second, include "Purchased").',
      [{ text: `Collection: ${name}\nSector: ${sector}\nDescription: ${description}` }]
    );
    await recordMobileAiQuotaUse();
    const arr = JSON.parse(extractJsonBlock(raw, "[", "]"));
    return Array.isArray(arr) ? arr.map(String) : ["Wishlist", "Owned", "Purchased", "Gifted", "Refunded"];
  },

  aiAnalyticsConclusion: async (year: number, month: number) => {
    const s = await loadState();
    assertMobileAiQuota(s);
    const ctx = buildCompactContext(s, year, month);
    const out = await callGeminiDirect(
      s.gemini_api_key,
      "Write a crisp 1-sentence Overall Verdict + 3 actionable bullets under 110 words based on the live financial snapshot.",
      [{ text: ctx }]
    );
    await recordMobileAiQuotaUse();
    return out;
  },

  aiScanReceipt: async (
    base64Data: string,
    mimeType: string
  ): Promise<ScannedReceipt> => {
    const s = await loadState();
    assertMobileAiQuota(s);
    const catList = s.categories.map((c) => c.name).join(", ");
    const today = new Date().toISOString().slice(0, 10);
    const clean = String(base64Data || "").replace(/^data:[^;]+;base64,/, "");
    const raw = await callGeminiDirect(
      s.gemini_api_key,
      `Inspect the receipt/UPI screenshot and return ONLY raw JSON: {"title":"merchant/sender","amount":123.45,"date":"YYYY-MM-DD","category":"exact from [${catList}]","is_income":false,"tax_deductible":false,"currency_code":"INR","notes":"short ref"}. Set is_income=true if payment received/credited/refund/salary. Default date: ${today}.`,
      [
        { inlineData: { mimeType: mimeType || "image/png", data: clean } },
        { text: "Extract details as JSON." },
      ]
    );
    await recordMobileAiQuotaUse();
    const parsed = JSON.parse(extractJsonBlock(raw, "{", "}"));
    const matchedCat = s.categories.find(
      (c) => c.name.toLowerCase() === String(parsed.category || "").toLowerCase()
    );
    return {
      title: String(parsed.title || "Scanned Receipt").trim(),
      amount: Math.abs(Number(parsed.amount || 0)) || 0,
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.date || "")) ? String(parsed.date) : today,
      category: String(parsed.category || ""),
      category_id: matchedCat?.id || s.categories[0]?.id || "",
      is_income: Boolean(parsed.is_income),
      tax_deductible: Boolean(parsed.tax_deductible),
      currency_code: String(parsed.currency_code || "INR").toUpperCase().slice(0, 3),
      notes: String(parsed.notes || "Scanned via SpendTrace Mobile AI").trim(),
      receipt_path: "",
    };
  },

  smartImportPreview: async (defaultSide: "debits" | "credits" = "debits") => {
    const picked = await pickLocalFile(".csv,text/csv");
    if (!picked) return null;
    const s = await loadState();
    const rows = parseCsvRows(picked.text, s.categories, s.expenses, defaultSide);
    return { fileName: picked.name, rows };
  },

  exportCustomPdf: async (html: string, fileName: string) => {
    const cap = (window as unknown as {
      Capacitor?: { Plugins?: { SpendTraceOta?: { printHtmlToPdf?: (opts: { html: string; jobName: string }) => Promise<unknown> } } };
    }).Capacitor;
    if (cap?.Plugins?.SpendTraceOta?.printHtmlToPdf) {
      await cap.Plugins.SpendTraceOta.printHtmlToPdf({ html, jobName: fileName.replace(/\.pdf$/i, "") });
      return true;
    }
    const w = window.open("", "_blank");
    if (w) {
      w.document.write(html);
      w.document.close();
      w.focus();
      setTimeout(() => w.print(), 250);
      return true;
    }
    return false;
  },

  smartImportCommit: (rows: SmartImportRow[]) =>
    mutate((s) => {
      const additions: Expense[] = rows.map((r) => ({
        id: r.id || crypto.randomUUID(),
        title: r.title,
        category_id: r.category_id || s.categories[0]?.id || "",
        amount: r.amount,
        date: r.date,
        notes: r.notes || "Imported",
        linked_item_id: null,
        tax_deductible: Boolean(r.tax_deductible),
        account_id: s.accounts[0]?.id || "acc_main",
        project: "",
        reimbursable: false,
      }));
      return { ...s, expenses: [...additions, ...s.expenses] };
    }),

  getExchangeRates: async (base: string): Promise<ExchangeRateResult> => {
    const code = (base || "USD").toUpperCase();
    try {
      const resp = await fetch(`https://open.er-api.com/v6/latest/${code}`);
      if (resp.ok) {
        const json = await resp.json();
        if (json?.rates) {
          return {
            base: code,
            rates: json.rates,
            updatedAt: new Date().toISOString(),
            live: true,
          };
        }
      }
    } catch {
      // offline fallback below
    }
    return {
      base: code,
      rates: { INR: 84.5, USD: 1, EUR: 0.92, GBP: 0.79, AED: 3.67 },
      updatedAt: new Date().toISOString(),
      live: false,
    };
  },

  setAppPin: async (pin: string) => {
    const hash = await sha256Hex(`spendtrace_salt_v1:${pin}`);
    if (typeof localStorage !== "undefined") localStorage.setItem(PIN_HASH_KEY, hash);
    return mutate((s) => ({ ...s, pin_enabled: true }));
  },

  verifyAppPin: async (pin: string) => {
    const stored = typeof localStorage !== "undefined" ? localStorage.getItem(PIN_HASH_KEY) : null;
    if (!stored) return true;
    const hash = await sha256Hex(`spendtrace_salt_v1:${pin}`);
    return hash === stored;
  },

  clearAppPin: async () => {
    if (typeof localStorage !== "undefined") localStorage.removeItem(PIN_HASH_KEY);
    return mutate((s) => ({ ...s, pin_enabled: false }));
  },

  upsertIou: (iou: IouRecord) =>
    mutate((s) => {
      const exists = s.ious.some((x) => x.id === iou.id);
      return {
        ...s,
        ious: exists ? s.ious.map((x) => (x.id === iou.id ? iou : x)) : [iou, ...s.ious],
      };
    }),

  deleteIou: (id: string) =>
    mutate((s) => ({ ...s, deleted_ids: withTombstone(s, id), ious: s.ious.filter((x) => x.id !== id) })),

  settleIou: (id: string, payCents?: Cents) =>
    mutate((s) => {
      const iou = s.ious.find((x) => x.id === id);
      if (!iou) return s;
      const remaining = Math.max(0, iou.amount - iou.paid_amount);
      const delta = payCents && payCents > 0 ? Math.min(remaining, payCents) : remaining;
      const nextPaid = iou.paid_amount + delta;
      const settled = nextPaid >= iou.amount;
      const exp: Expense = {
        id: crypto.randomUUID(),
        title: `${iou.direction === "lent" ? "Settled from" : "Repaid to"} ${iou.person}`,
        category_id:
          iou.direction === "lent"
            ? s.categories.find((c) => c.name === "Income")?.id || s.categories[0]?.id || ""
            : s.categories[0]?.id || "",
        amount: iou.direction === "lent" ? delta : -delta,
        date: todayIntDate(),
        notes: iou.note || "IOU Settlement",
        linked_item_id: null,
        tax_deductible: false,
        account_id: s.accounts[0]?.id || "acc_main",
        project: "",
        reimbursable: false,
      };
      return {
        ...s,
        ious: s.ious.map((x) =>
          x.id === id
            ? { ...x, paid_amount: nextPaid, settled, settled_expense_id: exp.id }
            : x
        ),
        expenses: delta > 0 ? [exp, ...s.expenses] : s.expenses,
      };
    }),

  exportExecutivePdf: async (scope: "month" | "year", year: number, month: number) => {
    const s = await loadState();
    const label = scope === "year" ? `${year} Annual` : `${MONTHS_FULL[month - 1]} ${year}`;
    const start = scope === "year" ? year * 10000 + 101 : monthStartDate({ year, month });
    const end = scope === "year" ? year * 10000 + 1231 : monthEndDate({ year, month });
    const catMap = new Map(s.categories.map((c) => [c.id, c.name]));
    const rows = s.expenses.filter((e) => e.date >= start && e.date <= end);
    let totalDebits = 0;
    let totalCredits = 0;
    for (const r of rows) {
      if (r.amount < 0) totalDebits += -r.amount;
      else totalCredits += r.amount;
    }
    const fmt = (c: number) => `${s.currency}${(c / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const tableRows = rows
      .map(
        (r) =>
          `<tr><td>${r.date}</td><td>${r.title}</td><td>${catMap.get(r.category_id) || "Other"}</td><td style="text-align:right;font-weight:700;color:${r.amount >= 0 ? "#0d9488" : "#0f172a"}">${r.amount >= 0 ? "+" : "-"}${fmt(Math.abs(r.amount))}</td></tr>`
      )
      .join("");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>SpendTrace ${label} Report</title><style>body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;padding:28px;color:#0f172a;background:#fff;}h1{margin:0;color:#7c3aed;font-size:24px;}p.sub{margin:4px 0 18px;color:#64748b;font-size:13px;}.kpis{display:flex;gap:12px;margin-bottom:20px;}.kpi{flex:1;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;}.kpi .lbl{font-size:11px;color:#64748b;text-transform:uppercase;}.kpi .val{font-size:18px;font-weight:800;margin-top:4px;}table{width:100%;border-collapse:collapse;font-size:12.5px;}th,td{padding:9px 8px;border-bottom:1px solid #e2e8f0;text-align:left;}th{background:#f1f5f9;font-size:11px;text-transform:uppercase;color:#475569;}</style></head><body><h1>SpendTrace Executive Report</h1><p class="sub">${label} &bull; Generated ${new Date().toLocaleDateString()}</p><div class="kpis"><div class="kpi"><div class="lbl">Total Debits</div><div class="val">${fmt(totalDebits)}</div></div><div class="kpi"><div class="lbl">Total Credits</div><div class="val" style="color:#0d9488">+${fmt(totalCredits)}</div></div><div class="kpi"><div class="lbl">Net Balance</div><div class="val">${fmt(totalCredits - totalDebits)}</div></div></div><table><thead><tr><th>Date</th><th>Title</th><th>Category</th><th style="text-align:right">Amount</th></tr></thead><tbody>${tableRows || '<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:20px">No transactions in this period</td></tr>'}</tbody></table></body></html>`;

    const jobName = `SpendTrace-${label.replace(/\s+/g, "-")}`;
    const native = getNativeHelperPlugin();
    if (native) {
      await native.printHtmlToPdf({ html, jobName });
      return `${jobName}.pdf`;
    }
    await downloadBlobFile(`${jobName}.html`, html, "text/html");
    return `${jobName}.html`;
  },
};
