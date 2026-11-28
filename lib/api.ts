import {
  Account,
  AppStatePayload,
  Category,
  Cents,
  Collection,
  CollectionItem,
  Expense,
  Invoice,
  MonthKey,
  SavingsGoal,
  Subscription,
  UpdateCheckResult,
  WorkspacePresetKey,
  ZovioUser,
} from "./types";

interface SpendTraceBridge {
  getState: () => Promise<AppStatePayload>;
  setPref: (key: string, value: string) => Promise<AppStatePayload>;
  detectCurrency: () => Promise<AppStatePayload>;
  setMonthlyBudget: (ym: string, amount: Cents) => Promise<AppStatePayload>;
  upsertExpense: (expense: Expense) => Promise<AppStatePayload>;
  deleteExpense: (id: string) => Promise<AppStatePayload>;
  upsertCategory: (category: Category) => Promise<AppStatePayload>;
  deleteCategory: (id: string) => Promise<AppStatePayload>;
  upsertCollection: (collection: Collection) => Promise<AppStatePayload>;
  deleteCollection: (id: string) => Promise<AppStatePayload>;
  setCollectionMonthBudget: (
    collectionId: string,
    ym: string,
    amount: Cents
  ) => Promise<AppStatePayload>;
  upsertCollectionItem: (item: CollectionItem) => Promise<AppStatePayload>;
  deleteCollectionItem: (id: string) => Promise<AppStatePayload>;
  purchaseItemInMonth: (
    itemId: string,
    collectionId: string,
    year: number,
    month: number
  ) => Promise<AppStatePayload>;
  unpurchaseItem: (itemId: string) => Promise<AppStatePayload>;
  upsertGoal: (goal: SavingsGoal) => Promise<AppStatePayload>;
  deleteGoal: (id: string) => Promise<AppStatePayload>;
  upsertSubscription: (subscription: Subscription) => Promise<AppStatePayload>;
  deleteSubscription: (id: string) => Promise<AppStatePayload>;
  paySubscriptionMonth: (id: string, year: number, month: number) => Promise<AppStatePayload>;
  upsertAccount: (account: Account) => Promise<AppStatePayload>;
  deleteAccount: (id: string) => Promise<AppStatePayload>;
  transferBetweenAccounts: (
    fromId: string,
    toId: string,
    amount: Cents,
    note: string
  ) => Promise<AppStatePayload>;
  upsertInvoice: (invoice: Invoice) => Promise<AppStatePayload>;
  deleteInvoice: (id: string) => Promise<AppStatePayload>;
  markInvoicePaid: (id: string) => Promise<AppStatePayload>;
  unmarkInvoicePaid: (id: string) => Promise<AppStatePayload>;
  exportInvoiceHtml: (invoiceId: string) => Promise<boolean>;
  exportTaxReportCsv: (year: number) => Promise<boolean>;
  applyPreset: (preset: WorkspacePresetKey) => Promise<AppStatePayload>;
  seedBlank: () => Promise<AppStatePayload>;
  exportCsvDialog: () => Promise<boolean>;
  importCsvDialog: () => Promise<AppStatePayload | null>;
  backupDbDialog: () => Promise<boolean>;
  restoreDbDialog: () => Promise<AppStatePayload | null>;
  pickBackupFolder: () => Promise<AppStatePayload | null>;
  runAutoBackupNow: () => Promise<{
    dest: string;
    cloudUploaded: boolean;
    timestamp: string;
    state: AppStatePayload;
  }>;
  openBackupFolder: () => Promise<void>;
  gdriveConnect: () => Promise<{
    email: string;
    state: AppStatePayload;
  }>;
  gdriveDisconnect: () => Promise<AppStatePayload>;
  uploadBackupGdrive: () => Promise<{
    fileId: string;
    fileName: string;
    state: AppStatePayload;
  }>;
  gdriveRestoreLatest: () => Promise<{
    fileName: string;
    modifiedTime: string;
    state: AppStatePayload;
  }>;
  zovioLoginEmail: (
    emailOrUser: string,
    password: string
  ) => Promise<{ user: ZovioUser; state: AppStatePayload }>;
  zovioLoginBrowser: () => Promise<{ user: ZovioUser; state: AppStatePayload }>;
  zovioCancelBrowserLogin: () => Promise<boolean>;
  zovioLogout: () => Promise<AppStatePayload>;
  authSkipLocal: () => Promise<AppStatePayload>;
  checkForUpdates: (repo?: string) => Promise<UpdateCheckResult>;
  downloadAndInstallUpdate: (
    downloadUrl: string,
    fileName?: string
  ) => Promise<{ path: string }>;
  onUpdateDownloadProgress?: (
    cb: (data: { percent: number; receivedBytes: number; totalBytes: number }) => void
  ) => () => void;
  openExternalUrl: (url: string) => Promise<void>;
  aiChat: (year: number, month: number, question: string) => Promise<string>;
  aiInsights: (year: number, month: number) => Promise<string>;
  aiMagicLog: (
    year: number,
    month: number,
    sentence: string
  ) => Promise<{ count: number; state: AppStatePayload }>;
  aiGenerateStatuses: (
    name: string,
    sector: string,
    description: string
  ) => Promise<string[]>;
  aiAnalyticsConclusion: (year: number, month: number) => Promise<string>;
}

declare global {
  interface Window {
    spendtrace?: SpendTraceBridge;
  }
}

function bridge(): SpendTraceBridge {
  if (typeof window === "undefined" || !window.spendtrace) {
    throw new Error("SpendTrace Electron desktop bridge is not available.");
  }
  return window.spendtrace;
}

export const api = {
  getState: () => bridge().getState(),
  setPref: (key: string, value: string) => bridge().setPref(key, value),
  detectCurrency: () => bridge().detectCurrency(),
  setMonthlyBudget: (ym: string, amount: Cents) => bridge().setMonthlyBudget(ym, amount),
  upsertExpense: (expense: Expense) => bridge().upsertExpense(expense),
  deleteExpense: (id: string) => bridge().deleteExpense(id),
  upsertCategory: (category: Category) => bridge().upsertCategory(category),
  deleteCategory: (id: string) => bridge().deleteCategory(id),
  upsertCollection: (collection: Collection) => bridge().upsertCollection(collection),
  deleteCollection: (id: string) => bridge().deleteCollection(id),
  setCollectionMonthBudget: (collectionId: string, ym: string, amount: Cents) =>
    bridge().setCollectionMonthBudget(collectionId, ym, amount),
  upsertCollectionItem: (item: CollectionItem) => bridge().upsertCollectionItem(item),
  deleteCollectionItem: (id: string) => bridge().deleteCollectionItem(id),
  purchaseItemInMonth: (itemId: string, collectionId: string, year: number, month: number) =>
    bridge().purchaseItemInMonth(itemId, collectionId, year, month),
  unpurchaseItem: (itemId: string) => bridge().unpurchaseItem(itemId),
  upsertGoal: (goal: SavingsGoal) => bridge().upsertGoal(goal),
  deleteGoal: (id: string) => bridge().deleteGoal(id),
  upsertSubscription: (subscription: Subscription) => bridge().upsertSubscription(subscription),
  deleteSubscription: (id: string) => bridge().deleteSubscription(id),
  paySubscriptionMonth: (id: string, year: number, month: number) =>
    bridge().paySubscriptionMonth(id, year, month),
  upsertAccount: (account: Account) => bridge().upsertAccount(account),
  deleteAccount: (id: string) => bridge().deleteAccount(id),
  transferBetweenAccounts: (fromId: string, toId: string, amount: Cents, note: string) =>
    bridge().transferBetweenAccounts(fromId, toId, amount, note),
  upsertInvoice: (invoice: Invoice) => bridge().upsertInvoice(invoice),
  deleteInvoice: (id: string) => bridge().deleteInvoice(id),
  markInvoicePaid: (id: string) => bridge().markInvoicePaid(id),
  unmarkInvoicePaid: (id: string) => bridge().unmarkInvoicePaid(id),
  exportInvoiceHtml: (invoiceId: string) => bridge().exportInvoiceHtml(invoiceId),
  exportTaxReportCsv: (year: number) => bridge().exportTaxReportCsv(year),
  applyPreset: (preset: WorkspacePresetKey) => bridge().applyPreset(preset),
  seedBlank: () => bridge().seedBlank(),
  exportCsvDialog: () => bridge().exportCsvDialog(),
  importCsvDialog: () => bridge().importCsvDialog(),
  backupDbDialog: () => bridge().backupDbDialog(),
  restoreDbDialog: () => bridge().restoreDbDialog(),
  pickBackupFolder: () => bridge().pickBackupFolder(),
  runAutoBackupNow: () => bridge().runAutoBackupNow(),
  openBackupFolder: () => bridge().openBackupFolder(),
  gdriveConnect: () => bridge().gdriveConnect(),
  gdriveDisconnect: () => bridge().gdriveDisconnect(),
  uploadBackupGdrive: () => bridge().uploadBackupGdrive(),
  gdriveRestoreLatest: () => bridge().gdriveRestoreLatest(),
  zovioLoginEmail: (emailOrUser: string, password: string) =>
    bridge().zovioLoginEmail(emailOrUser, password),
  zovioLoginBrowser: () => bridge().zovioLoginBrowser(),
  zovioCancelBrowserLogin: () => bridge().zovioCancelBrowserLogin(),
  zovioLogout: () => bridge().zovioLogout(),
  authSkipLocal: () => bridge().authSkipLocal(),
  checkForUpdates: (repo?: string) => bridge().checkForUpdates(repo),
  downloadAndInstallUpdate: (downloadUrl: string, fileName?: string) =>
    bridge().downloadAndInstallUpdate(downloadUrl, fileName),
  onUpdateDownloadProgress: (
    cb: (data: { percent: number; receivedBytes: number; totalBytes: number }) => void
  ) => (bridge().onUpdateDownloadProgress ? bridge().onUpdateDownloadProgress!(cb) : () => {}),
  openExternalUrl: (url: string) => bridge().openExternalUrl(url),
  aiChat: (month: MonthKey, question: string) =>
    bridge().aiChat(month.year, month.month, question),
  aiInsights: (month: MonthKey) => bridge().aiInsights(month.year, month.month),
  aiMagicLog: (month: MonthKey, sentence: string) =>
    bridge().aiMagicLog(month.year, month.month, sentence),
  aiGenerateStatuses: (name: string, sector: string, description: string) =>
    bridge().aiGenerateStatuses(name, sector, description),
  aiAnalyticsConclusion: (month: MonthKey) =>
    bridge().aiAnalyticsConclusion(month.year, month.month),
};
