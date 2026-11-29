const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("spendtrace", {
  getState: () => ipcRenderer.invoke("get_state"),
  setPref: (key, value) => ipcRenderer.invoke("set_pref", { key, value }),
  detectCurrency: () => ipcRenderer.invoke("detect_currency"),
  setMonthlyBudget: (ym, amount) => ipcRenderer.invoke("set_monthly_budget", { ym, amount }),
  upsertExpense: (expense) => ipcRenderer.invoke("upsert_expense", { expense }),
  deleteExpense: (id) => ipcRenderer.invoke("delete_expense", { id }),
  upsertCategory: (category) => ipcRenderer.invoke("upsert_category", { category }),
  deleteCategory: (id) => ipcRenderer.invoke("delete_category", { id }),
  upsertCollection: (collection) => ipcRenderer.invoke("upsert_collection", { collection }),
  deleteCollection: (id) => ipcRenderer.invoke("delete_collection", { id }),
  setCollectionMonthBudget: (collectionId, ym, amount) =>
    ipcRenderer.invoke("set_collection_month_budget", { collectionId, ym, amount }),
  upsertCollectionItem: (item) => ipcRenderer.invoke("upsert_collection_item", { item }),
  deleteCollectionItem: (id) => ipcRenderer.invoke("delete_collection_item", { id }),
  purchaseItemInMonth: (itemId, collectionId, year, month) =>
    ipcRenderer.invoke("purchase_item_in_month", { itemId, collectionId, year, month }),
  unpurchaseItem: (itemId) => ipcRenderer.invoke("unpurchase_item", { itemId }),
  upsertGoal: (goal) => ipcRenderer.invoke("upsert_goal", { goal }),
  deleteGoal: (id) => ipcRenderer.invoke("delete_goal", { id }),
  upsertSubscription: (subscription) =>
    ipcRenderer.invoke("upsert_subscription", { subscription }),
  deleteSubscription: (id) => ipcRenderer.invoke("delete_subscription", { id }),
  paySubscriptionMonth: (id, year, month) =>
    ipcRenderer.invoke("pay_subscription_month", { id, year, month }),
  upsertAccount: (account) => ipcRenderer.invoke("upsert_account", { account }),
  deleteAccount: (id) => ipcRenderer.invoke("delete_account", { id }),
  transferBetweenAccounts: (fromId, toId, amount, note) =>
    ipcRenderer.invoke("transfer_between_accounts", { fromId, toId, amount, note }),
  upsertInvoice: (invoice) => ipcRenderer.invoke("upsert_invoice", { invoice }),
  deleteInvoice: (id) => ipcRenderer.invoke("delete_invoice", { id }),
  markInvoicePaid: (id) => ipcRenderer.invoke("mark_invoice_paid", { id }),
  unmarkInvoicePaid: (id) => ipcRenderer.invoke("unmark_invoice_paid", { id }),
  exportInvoiceHtml: (invoiceId) => ipcRenderer.invoke("export_invoice_html", { invoiceId }),
  exportTaxReportCsv: (year) => ipcRenderer.invoke("export_tax_report_csv", { year }),
  applyPreset: (preset) => ipcRenderer.invoke("apply_preset", { preset }),
  seedBlank: () => ipcRenderer.invoke("seed_blank"),
  exportCsvDialog: () => ipcRenderer.invoke("export_csv_dialog"),
  importCsvDialog: () => ipcRenderer.invoke("import_csv_dialog"),
  backupDbDialog: () => ipcRenderer.invoke("backup_db_dialog"),
  restoreDbDialog: () => ipcRenderer.invoke("restore_db_dialog"),
  pickBackupFolder: () => ipcRenderer.invoke("pick_backup_folder"),
  runAutoBackupNow: () => ipcRenderer.invoke("run_auto_backup_now"),
  openBackupFolder: () => ipcRenderer.invoke("open_backup_folder"),
  gdriveConnect: () => ipcRenderer.invoke("gdrive_connect"),
  gdriveDisconnect: () => ipcRenderer.invoke("gdrive_disconnect"),
  uploadBackupGdrive: () => ipcRenderer.invoke("upload_backup_gdrive"),
  gdriveRestoreLatest: () => ipcRenderer.invoke("gdrive_restore_latest"),
  authGoogleLogin: () => ipcRenderer.invoke("auth_google_login"),
  authCancelLogin: () => ipcRenderer.invoke("auth_cancel_login"),
  authLogout: () => ipcRenderer.invoke("auth_logout"),
  checkForUpdates: (repo) => ipcRenderer.invoke("check_for_updates", { repo }),
  downloadAndInstallUpdate: (downloadUrl, fileName) =>
    ipcRenderer.invoke("download_and_install_update", { downloadUrl, fileName }),
  onUpdateDownloadProgress: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on("update_download_progress", handler);
    return () => ipcRenderer.removeListener("update_download_progress", handler);
  },
  openExternalUrl: (url) => ipcRenderer.invoke("open_external_url", { url }),
  aiChat: (year, month, question) => ipcRenderer.invoke("ai_chat", { year, month, question }),
  aiInsights: (year, month) => ipcRenderer.invoke("ai_insights", { year, month }),
  aiMagicLog: (year, month, sentence) =>
    ipcRenderer.invoke("ai_magic_log", { year, month, sentence }),
  aiGenerateStatuses: (name, sector, description) =>
    ipcRenderer.invoke("ai_generate_statuses", { name, sector, description }),
  aiAnalyticsConclusion: (year, month) =>
    ipcRenderer.invoke("ai_analytics_conclusion", { year, month }),
  aiScanReceipt: (base64Data, mimeType, fileName) =>
    ipcRenderer.invoke("ai_scan_receipt", { base64Data, mimeType, fileName }),
  smartImportPreview: (defaultSide) => ipcRenderer.invoke("smart_import_preview", { defaultSide }),
  smartImportCommit: (rows) => ipcRenderer.invoke("smart_import_commit", { rows }),
  exportCustomPdf: (html, fileName) => ipcRenderer.invoke("export_custom_pdf", { html, fileName }),
  getExchangeRates: (base) => ipcRenderer.invoke("get_exchange_rates", { base }),
  setAppPin: (pin) => ipcRenderer.invoke("set_app_pin", { pin }),
  verifyAppPin: (pin) => ipcRenderer.invoke("verify_app_pin", { pin }),
  clearAppPin: () => ipcRenderer.invoke("clear_app_pin"),
  upsertIou: (iou) => ipcRenderer.invoke("upsert_iou", { iou }),
  deleteIou: (id) => ipcRenderer.invoke("delete_iou", { id }),
  settleIou: (id, payCents) => ipcRenderer.invoke("settle_iou", { id, payCents }),
  exportExecutivePdf: (scope, year, month) =>
    ipcRenderer.invoke("export_executive_pdf", { scope, year, month }),
  getLanPairInfo: () => ipcRenderer.invoke("lan_get_pair_info"),
  rotateLanPairInfo: () => ipcRenderer.invoke("lan_rotate_pair_info"),
  unlinkLinkedPhone: () => ipcRenderer.invoke("lan_unlink_phone"),
  onPhoneLinkChanged: (cb) => {
    const handler = (_event, nextState) => cb(nextState);
    ipcRenderer.on("phone_link_changed", handler);
    return () => ipcRenderer.removeListener("phone_link_changed", handler);
  },
});
