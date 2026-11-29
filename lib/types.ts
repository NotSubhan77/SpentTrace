export type Cents = number;
export type IntDate = number; // YYYYMMDD
export type AppTheme = "dark" | "light";
export type AiPlanId = "free" | "pro" | "business";
export type PaidAiPlanId = "pro" | "business";

export interface OwnedAiPlanEntry {
  expiresAt: string;
  paymentId: string;
  activatedAt: string;
}

export type OwnedAiPlansMap = Partial<Record<PaidAiPlanId, OwnedAiPlanEntry>>;
export type TabId =
  | "dashboard"
  | "transactions"
  | "collections"
  | "analytics"
  | "hub"
  | "ai"
  | "settings";
export type ItemStatus = string;
export type InvoiceStatus = "Draft" | "Sent" | "Paid" | "Overdue";
export type AccountType =
  | "Bank"
  | "Card"
  | "Cash"
  | "Savings"
  | "Business"
  | "Investment";
export type WorkspacePresetKey =
  | "personal_gamer"
  | "freelancer_creator"
  | "small_business"
  | "student"
  | "retail_ecom"
  | "family_home"
  | "healthcare_clinic"
  | "real_estate"
  | "hospitality_food";

export interface Category {
  id: string;
  name: string;
  color: string;
  monthly_limit: Cents | null;
}

export interface Expense {
  id: string;
  title: string;
  category_id: string;
  amount: Cents; // negative = debit, positive = credit
  date: IntDate;
  notes: string;
  linked_item_id: string | null;
  tax_deductible: boolean;
  account_id: string;
  project: string;
  reimbursable: boolean;
}

export interface Collection {
  id: string;
  name: string;
  description: string;
  color: string;
  default_category_id: string;
  default_monthly_budget: Cents;
  sector: string;
  wishlist_label: string;
  owned_label: string;
  status_options: string[];
}

export interface CollectionItem {
  id: string;
  collection_id: string;
  name: string;
  price: Cents;
  subtitle: string;
  notes: string;
  status: ItemStatus;
  purchased_month: string | null; // "YYYY-MM"
  purchased_date: IntDate | null;
}

export interface SavingsGoal {
  id: string;
  name: string;
  target_amount: Cents;
  saved_amount: Cents;
  color: string;
  note: string;
}

export interface Subscription {
  id: string;
  name: string;
  amount: Cents;
  category_id: string;
  billing_day: number;
  active: boolean;
  auto_pay?: boolean;
  paid_months?: string[];
}

export interface Account {
  id: string;
  name: string;
  account_type: AccountType;
  opening_balance: Cents;
  notes: string;
}

export interface InvoiceLineItem {
  description: string;
  qty: number;
  unit_price: Cents;
}

export interface BusinessProfile {
  name: string;
  email: string;
  tax_id: string;
  address: string;
  default_gst_pct?: number;
}

export interface Invoice {
  id: string;
  invoice_number: string;
  client_name: string;
  client_email?: string;
  client_address?: string;
  project: string;
  amount: Cents;
  issue_date?: IntDate;
  due_date: IntDate;
  status: InvoiceStatus;
  notes: string;
  linked_expense_id: string | null;
  items?: InvoiceLineItem[];
  tax_pct?: number;
  discount_pct?: number;
  payment_terms?: string;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseNotes: string;
  downloadUrl: string | null;
  htmlUrl: string | null;
}

export interface ChatMessage {
  is_user: boolean;
  text: string;
}

export interface CloudDriveOption {
  id: string;
  name: string;
  backup_path: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  provider: "google";
}

export interface IouRecord {
  id: string;
  person: string;
  direction: "lent" | "borrowed";
  amount: Cents;
  paid_amount: Cents;
  note: string;
  date: IntDate;
  due_date: IntDate | null;
  settled: boolean;
  settled_expense_id: string | null;
}

export interface ScannedReceipt {
  title: string;
  amount: number;
  date: string;
  category: string;
  category_id: string;
  is_income: boolean;
  tax_deductible: boolean;
  currency_code: string;
  notes: string;
  receipt_path: string;
}

export interface SmartImportRow {
  id: string;
  title: string;
  category_id: string;
  amount: Cents;
  date: IntDate;
  notes: string;
  tax_deductible: boolean;
  isDuplicate: boolean;
}

export interface ExchangeRateResult {
  base: string;
  rates: Record<string, number>;
  updatedAt: string;
  live: boolean;
}

export interface LanPairInfo {
  ip: string;
  port: number;
  code: string;
  token: string;
  deviceName: string;
  qrPayload: string;
  url: string;
}

export interface LinkedPhoneInfo {
  id: string;
  name: string;
  linkedAt: string;
  lastSync: string;
}

export interface LinkedDesktopInfo {
  host: string;
  port: number;
  name: string;
  sessionToken: string;
  linkedAt: string;
  lastSync: string;
}

export interface AiUsageLedger {
  daily: { date: string; byDevice: Record<string, number> };
  monthly: { ym: string; byDevice: Record<string, number> };
}

export interface AppStatePayload {
  app_version: string;
  update_repo: string;
  db_path: string;
  db_size_bytes: number;
  theme: AppTheme;
  currency: string;
  detected_currency: string;
  privacy_mode: boolean;
  default_monthly_budget: Cents;
  tax_rate_pct: number;
  auto_backup_days: number;
  auto_backup_dir: string;
  detected_gdrive_dir: string;
  business_profile: BusinessProfile;
  last_backup_at: string;
  gdrive_token_configured: boolean;
  gdrive_connected: boolean;
  gdrive_email: string;
  gdrive_client_configured: boolean;
  gdrive_client_id: string;
  auth_user: AuthUser | null;
  pin_enabled: boolean;
  pin_idle_minutes: number;
  pin_lock_on_blur?: boolean;
  privacy_on_launch?: boolean;
  notifications_enabled: boolean;
  linked_phone?: LinkedPhoneInfo | null;
  linked_desktop?: LinkedDesktopInfo | null;
  gemini_api_key: string;
  ai_enabled?: boolean;
  ai_byok_enabled?: boolean;
  ai_plan?: AiPlanId;
  ai_plan_billing?: "monthly";
  ai_plan_expires_at?: string;
  ai_owned_plans?: OwnedAiPlansMap;
  ai_plan_updated_at?: number;
  prefs_updated_at?: number;
  ai_usage_ledger?: AiUsageLedger;
  deleted_ids?: Record<string, number>;
  ai_daily_count?: number;
  ai_daily_date?: string;
  ai_monthly_count?: number;
  ai_monthly_ym?: string;
  razorpay_key_id?: string;
  razorpay_last_payment_id?: string;
  installed_presets: string[];
  categories: Category[];
  expenses: Expense[];
  monthly_budgets: Record<string, Cents>;
  collections: Collection[];
  collection_items: CollectionItem[];
  collection_month_budgets: Record<string, Cents>;
  goals: SavingsGoal[];
  subscriptions: Subscription[];
  accounts: Account[];
  invoices: Invoice[];
  ious: IouRecord[];
}

export interface MonthKey {
  year: number;
  month: number; // 1..12
}

export const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export const MONTHS_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const GLOBAL_CURRENCIES: { code: string; symbol: string; name: string }[] = [
  { code: "INR", symbol: "₹", name: "Indian Rupee" },
  { code: "USD", symbol: "$", name: "US Dollar" },
  { code: "EUR", symbol: "€", name: "Euro" },
  { code: "GBP", symbol: "£", name: "British Pound" },
  { code: "AED", symbol: "AED ", name: "UAE Dirham" },
  { code: "JPY", symbol: "¥", name: "Japanese Yen" },
  { code: "CAD", symbol: "C$", name: "Canadian Dollar" },
  { code: "AUD", symbol: "A$", name: "Australian Dollar" },
  { code: "SGD", symbol: "S$", name: "Singapore Dollar" },
  { code: "CHF", symbol: "CHF ", name: "Swiss Franc" },
  { code: "CNY", symbol: "CN¥", name: "Chinese Yuan" },
  { code: "BRL", symbol: "R$", name: "Brazilian Real" },
  { code: "KRW", symbol: "₩", name: "South Korean Won" },
  { code: "ZAR", symbol: "R", name: "South African Rand" },
];

export function currentMonthKey(): MonthKey {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function monthAsYm(m: MonthKey): string {
  return `${m.year.toString().padStart(4, "0")}-${m.month.toString().padStart(2, "0")}`;
}

export function addMonths(m: MonthKey, delta: number): MonthKey {
  const total = m.year * 12 + (m.month - 1) + delta;
  const year = Math.floor(total / 12);
  const month = (((total % 12) + 12) % 12) + 1;
  return { year, month };
}

export function daysInMonth(m: MonthKey): number {
  return new Date(m.year, m.month, 0).getDate();
}

export function monthStartDate(m: MonthKey): IntDate {
  return m.year * 10000 + m.month * 100 + 1;
}

export function monthEndDate(m: MonthKey): IntDate {
  return m.year * 10000 + m.month * 100 + daysInMonth(m);
}

export function todayIntDate(): IntDate {
  const d = new Date();
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

export function formatIntDateIso(d: IntDate): string {
  const y = Math.floor(d / 10000);
  const m = Math.floor((d / 100) % 100);
  const day = d % 100;
  return `${y.toString().padStart(4, "0")}-${m.toString().padStart(2, "0")}-${day
    .toString()
    .padStart(2, "0")}`;
}

export function formatIntDatePretty(d: IntDate): string {
  const y = Math.floor(d / 10000);
  const m = Math.floor((d / 100) % 100);
  const day = d % 100;
  const mn = MONTHS_SHORT[Math.max(0, Math.min(11, m - 1))];
  return `${mn} ${day.toString().padStart(2, "0")}, ${y}`;
}

export function parseIsoDate(s: string): IntDate | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const da = Number(m[3]);
  if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
  return y * 10000 + mo * 100 + da;
}

export function formatMoney(cents: Cents, currency: string, privacy: boolean): string {
  if (privacy) return `${currency}••••`;
  const neg = cents < 0;
  const abs = Math.abs(cents) / 100;
  const locale = currency === "₹" ? "en-IN" : "en-US";
  const formatted = abs.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return neg ? `-${currency}${formatted}` : `${currency}${formatted}`;
}

export function formatCompact(cents: Cents, currency: string, privacy: boolean): string {
  if (privacy) return `${currency}••`;
  const v = Math.abs(cents) / 100;
  if (v >= 100000 && currency === "₹") return `${currency}${(v / 100000).toFixed(1)}L`;
  if (v >= 1000) return `${currency}${(v / 1000).toFixed(1)}k`;
  return `${currency}${Math.round(v)}`;
}

export function parseMoneyInput(input: string): Cents | null {
  const cleaned = input.replace(/[$€£₹¥₩,A-Za-z\s]/g, "");
  if (!cleaned) return 0;
  if (!/^[0-9.+\-*/()]+$/.test(cleaned)) return null;
  try {
    const val = Function(`"use strict"; return (${cleaned});`)();
    if (typeof val !== "number" || !Number.isFinite(val)) return null;
    return Math.round(val * 100);
  } catch {
    return null;
  }
}

export const WORKSPACE_PRESETS: {
  key: WorkspacePresetKey;
  label: string;
  sector: string;
  desc: string;
}[] = [
  {
    key: "personal_gamer",
    label: "Personal & Gamer",
    sector: "Lifestyle",
    desc: "Daily spending, Game Library & Tech Setup planner",
  },
  {
    key: "freelancer_creator",
    label: "Freelancer & Creator",
    sector: "Independent",
    desc: "Client income, Deductible gear, SaaS tools & Studio pack",
  },
  {
    key: "small_business",
    label: "Business & Startup",
    sector: "Enterprise",
    desc: "Revenue, Cloud/Ops, Marketing & Equipment procurement",
  },
  {
    key: "student",
    label: "Student Life",
    sector: "Education",
    desc: "Allowance, Food, Campus & Books/Courses planner",
  },
  {
    key: "retail_ecom",
    label: "Retail & E-Commerce",
    sector: "Commerce",
    desc: "Store sales, COGS, Shipping, Ads & Inventory restocks",
  },
  {
    key: "family_home",
    label: "Family & Household",
    sector: "Household",
    desc: "Groceries, Utilities, Healthcare & Home upgrades",
  },
  {
    key: "healthcare_clinic",
    label: "Healthcare & Clinic",
    sector: "Medical",
    desc: "Patient fees, Medical supplies, Lab gear & Clinical stock",
  },
  {
    key: "real_estate",
    label: "Real Estate & Property",
    sector: "Property",
    desc: "Rental income, Maintenance, Property tax & Renovations",
  },
  {
    key: "hospitality_food",
    label: "Food & Hospitality",
    sector: "Hospitality",
    desc: "Cafe/restaurant sales, Ingredients, Staff & Kitchen gear",
  },
];

export const MONOCHROME_SWATCHES = [
  "#A78BFA",
  "#818CF8",
  "#F472B6",
  "#FBBF24",
  "#2DD4BF",
  "#C084FC",
];
