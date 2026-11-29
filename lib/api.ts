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
  AuthUser,
  IouRecord,
  ScannedReceipt,
  SmartImportRow,
  ExchangeRateResult,
  LanPairInfo,
} from "./types";
import { mobileBridge } from "./mobileBridge";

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
  authGoogleLogin: () => Promise<{ user: AuthUser; state: AppStatePayload }>;
  authCancelLogin: () => Promise<boolean>;
  authLogout: () => Promise<AppStatePayload>;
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
  aiScanReceipt: (
    base64Data: string,
    mimeType: string,
    fileName: string
  ) => Promise<ScannedReceipt>;
  smartImportPreview: (defaultSide?: "debits" | "credits") => Promise<{ fileName: string; rows: SmartImportRow[] } | null>;
  smartImportCommit: (rows: SmartImportRow[]) => Promise<AppStatePayload>;
  exportCustomPdf?: (html: string, fileName: string) => Promise<string | boolean | null>;
  getExchangeRates: (base: string) => Promise<ExchangeRateResult>;
  setAppPin: (pin: string) => Promise<AppStatePayload>;
  verifyAppPin: (pin: string) => Promise<boolean>;
  clearAppPin: () => Promise<AppStatePayload>;
  upsertIou: (iou: IouRecord) => Promise<AppStatePayload>;
  deleteIou: (id: string) => Promise<AppStatePayload>;
  settleIou: (id: string, payCents?: Cents) => Promise<AppStatePayload>;
  exportExecutivePdf: (
    scope: "month" | "year",
    year: number,
    month: number
  ) => Promise<string | null>;
  getLanPairInfo?: () => Promise<LanPairInfo>;
  rotateLanPairInfo?: () => Promise<LanPairInfo>;
  unlinkLinkedPhone?: () => Promise<AppStatePayload>;
  onPhoneLinkChanged?: (cb: (state: AppStatePayload) => void) => () => void;
}

declare global {
  interface Window {
    spendtrace?: SpendTraceBridge;
  }
}

export function isDesktopElectron(): boolean {
  return typeof window !== "undefined" && Boolean(window.spendtrace);
}

function bridge(): SpendTraceBridge {
  if (typeof window !== "undefined" && window.spendtrace) {
    return window.spendtrace;
  }
  return mobileBridge;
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
  authGoogleLogin: () => bridge().authGoogleLogin(),
  authCancelLogin: () => bridge().authCancelLogin(),
  authLogout: () => bridge().authLogout(),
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
  aiScanReceipt: (base64Data: string, mimeType: string, fileName: string) =>
    bridge().aiScanReceipt(base64Data, mimeType, fileName),
  smartImportPreview: (defaultSide?: "debits" | "credits") => bridge().smartImportPreview(defaultSide),
  smartImportCommit: (rows: SmartImportRow[]) => bridge().smartImportCommit(rows),
  exportCustomPdf: (html: string, fileName: string) =>
    bridge().exportCustomPdf ? bridge().exportCustomPdf!(html, fileName) : Promise.resolve(false),
  getExchangeRates: (base: string) => bridge().getExchangeRates(base),
  setAppPin: (pin: string) => bridge().setAppPin(pin),
  verifyAppPin: (pin: string) => bridge().verifyAppPin(pin),
  clearAppPin: () => bridge().clearAppPin(),
  upsertIou: (iou: IouRecord) => bridge().upsertIou(iou),
  deleteIou: (id: string) => bridge().deleteIou(id),
  settleIou: (id: string, payCents?: Cents) => bridge().settleIou(id, payCents),
  exportExecutivePdf: (scope: "month" | "year", month: MonthKey) =>
    bridge().exportExecutivePdf(scope, month.year, month.month),
  getLanPairInfo: () => {
    const b = bridge();
    if (!b.getLanPairInfo) throw new Error("LAN pairing host is only available on Windows desktop.");
    return b.getLanPairInfo();
  },
  rotateLanPairInfo: () => {
    const b = bridge();
    if (!b.rotateLanPairInfo) throw new Error("LAN pairing host is only available on Windows desktop.");
    return b.rotateLanPairInfo();
  },
  unlinkLinkedPhone: () => {
    const b = bridge();
    if (!b.unlinkLinkedPhone) return mobileBridge.unlinkWindowsDesktop();
    return b.unlinkLinkedPhone();
  },
  onPhoneLinkChanged: (cb: (state: AppStatePayload) => void) =>
    bridge().onPhoneLinkChanged ? bridge().onPhoneLinkChanged!(cb) : () => {},
  pairWithWindowsDesktop: (pair: {
    host: string;
    port: number;
    code: string;
    token?: string;
    name?: string;
  }) => mobileBridge.pairWithWindowsDesktop(pair),
  syncWithWindowsDesktop: () => mobileBridge.syncWithWindowsDesktop(),
  unlinkWindowsDesktop: () => mobileBridge.unlinkWindowsDesktop(),
  checkDesktopLinkStatus: () => mobileBridge.checkDesktopLinkStatus(),
  liveSyncTick: () => mobileBridge.liveSyncTick(),
};
