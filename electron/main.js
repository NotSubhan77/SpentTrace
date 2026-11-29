const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const crypto = require("node:crypto");
const http = require("node:http");
const https = require("node:https");
const { spawn } = require("node:child_process");
const { app, BrowserWindow, ipcMain, dialog, protocol, shell, Notification } = require("electron");
const { resolveActiveBundle } = require("./ota");

// Expose built-in electron directory so OTA-updated modules always keep access to oauth.local.json
process.env.SPENDTRACE_BUILTIN_ELECTRON_DIR = __dirname;

const builtinDbMod = require("./db");
const BUILTIN_OUT_DIR = path.join(__dirname, "..", "out");
let activeBundle = resolveActiveBundle(__dirname, BUILTIN_OUT_DIR, builtinDbMod.APP_DISPLAY_VERSION);
process.env.SPENDTRACE_ACTIVE_VERSION = activeBundle.activeVersion;

function loadHotModule(name) {
  if (activeBundle.isOta) {
    try {
      return require(path.join(activeBundle.electronDir, name));
    } catch {
      // Fall back to built-in module safely
    }
  }
  return require(path.join(__dirname, name));
}

const {
  checkForOtaUpdate,
  downloadAndApplyOtaBundle,
} = loadHotModule("ota.js");

const {
  SpendTraceDb,
  APP_DISPLAY_VERSION: LOADED_VERSION,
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
} = loadHotModule("db.js");
const APP_DISPLAY_VERSION = activeBundle.activeVersion || LOADED_VERSION;
const {
  aiChat,
  aiInsights,
  aiMagicParse,
  aiGenerateCollectionStatuses,
  aiAnalyticsConclusion,
  aiScanReceipt,
  aiCategorizeBatch,
} = loadHotModule("ai.js");
const { exportExpensesCsv, importExpensesCsv, parseSmartBankCsv } = loadHotModule("csv.js");
const { buildExecutiveReportHtml } = loadHotModule("reports.js");
const {
  connectGoogleDrive,
  getValidAccessToken,
  uploadBackupToDriveFolder,
  downloadLatestBackupFromDrive,
  parseGoogleOAuthJson,
} = loadHotModule("gdrive.js");
const {
  loginWithGoogle,
  cancelGoogleLogin,
} = loadHotModule("googleAuth.js");
const { LanSyncServer } = loadHotModule("lanSync.js");

let lanServer = null;

protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
};

let db;
let mainWindow = null;

function registerProtocol() {
  const outDir = activeBundle.outDir || BUILTIN_OUT_DIR;
  const fileCache = new Map();
  protocol.handle("app", async (request) => {
    const url = new URL(request.url);
    let relPath = decodeURIComponent(url.pathname);
    if (relPath === "/" || relPath === "") relPath = "/index.html";
    let filePath = path.join(outDir, relPath);

    let cached = fileCache.get(filePath);
    if (!cached) {
      try {
        const st = await fs.promises.stat(filePath);
        if (st.isDirectory()) filePath = path.join(filePath, "index.html");
      } catch {
        filePath = path.join(outDir, "index.html");
      }
      cached = fileCache.get(filePath);
      if (!cached) {
        const ext = path.extname(filePath).toLowerCase();
        const mime = MIME_TYPES[ext] || "application/octet-stream";
        const data = await fs.promises.readFile(filePath);
        cached = { data, mime };
        fileCache.set(filePath, cached);
      }
    }

    return new Response(cached.data, {
      status: 200,
      headers: { "Content-Type": cached.mime },
    });
  });
}

function fmtIso(intDate) {
  const y = Math.floor(intDate / 10000);
  const m = Math.floor((intDate / 100) % 100);
  const d = intDate % 100;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function compareSemver(a, b) {
  const parse = (v) =>
    String(v || "0.0.0")
      .replace(/^v/i, "")
      .split(".")
      .map((n) => parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const da = pa[i] || 0;
    const dbv = pb[i] || 0;
    if (da > dbv) return 1;
    if (da < dbv) return -1;
  }
  return 0;
}

/** Runs an automated backup (to local/Drive sync folder + connected Google Drive account). */
async function performScheduledBackup(force = false) {
  if (!db) return null;
  const days = Number(db.getPref("auto_backup_days") || 0);
  if (!force && days <= 0) return null;

  const lastTs = Number(db.getPref("last_backup_ts") || 0);
  const now = Date.now();
  const intervalMs = days * 24 * 60 * 60 * 1000;
  if (!force && lastTs > 0 && now - lastTs < intervalMs) {
    return null;
  }

  const targetDir =
    db.getPref("auto_backup_dir") ||
    detectGoogleDriveFolder() ||
    defaultBackupDir();
  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `spendtrace-backup-${stamp}.sqlite`;
  const dest = path.join(targetDir, fileName);

  db.backupTo(dest);

  // Also upload automatically to connected Google Drive ("SpendTrace Backups" folder)
  let cloudUploaded = false;
  if (db.getPref("gdrive_refresh_token") || db.getPref("gdrive_access_token")) {
    try {
      const validToken = await getValidAccessToken(db, getPublisherGoogleOAuth());
      await uploadBackupToDriveFolder(validToken, dest, fileName);
      cloudUploaded = true;
    } catch {
      // keep local/Drive-folder backup intact even if offline
    }
  }

  const isoNow = new Date().toISOString();
  db.setPref("last_backup_ts", String(now));
  db.setPref("last_backup_at", isoNow);
  return { dest, cloudUploaded, timestamp: isoNow };
}

function registerIpc() {
  ipcMain.handle("get_state", () => db.buildStatePayload());

  ipcMain.handle("set_pref", (_e, { key, value }) => {
    db.setPref(key, value);
    if (key === "ai_plan" || key === "ai_owned_plans" || key === "ai_enabled") {
      db.setPref("ai_plan_updated_at", String(Date.now()));
    }
    if (
      key === "currency" ||
      key === "default_monthly_budget" ||
      key === "tax_rate_pct" ||
      String(key || "").startsWith("business_") ||
      String(key || "").startsWith("biz_")
    ) {
      db.setPref("prefs_updated_at", String(Date.now()));
    }
    return db.buildStatePayload();
  });

  ipcMain.handle("detect_currency", () => {
    const sym = detectLocationCurrency();
    db.setPref("currency", sym);
    return db.buildStatePayload();
  });

  ipcMain.handle("set_monthly_budget", (_e, { ym, amount }) => {
    db.setMonthlyBudget(ym, amount);
    return db.buildStatePayload();
  });

  ipcMain.handle("upsert_expense", (_e, { expense }) => {
    db.upsertExpense(expense);
    if (expense && expense.amount < 0) {
      checkCategoryCapNotification(expense);
    }
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_expense", (_e, { id }) => {
    db.deleteExpense(id);
    db.recordDeletedId(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("upsert_category", (_e, { category }) => {
    db.upsertCategory(category);
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_category", (_e, { id }) => {
    db.deleteCategory(id);
    db.recordDeletedId(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("upsert_collection", (_e, { collection }) => {
    db.upsertCollection(collection);
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_collection", (_e, { id }) => {
    db.deleteCollection(id);
    db.recordDeletedId(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("set_collection_month_budget", (_e, { collectionId, ym, amount }) => {
    db.setCollectionMonthBudget(collectionId, ym, amount);
    return db.buildStatePayload();
  });

  ipcMain.handle("upsert_collection_item", (_e, { item }) => {
    db.upsertCollectionItem(item);
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_collection_item", (_e, { id }) => {
    db.deleteCollectionItem(id);
    db.recordDeletedId(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("purchase_item_in_month", (_e, { itemId, collectionId, year, month }) => {
    db.purchaseItemInMonth(itemId, collectionId, year, month);
    return db.buildStatePayload();
  });

  ipcMain.handle("unpurchase_item", (_e, { itemId }) => {
    db.unpurchaseItem(itemId);
    return db.buildStatePayload();
  });

  ipcMain.handle("upsert_goal", (_e, { goal }) => {
    db.upsertGoal(goal);
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_goal", (_e, { id }) => {
    db.deleteGoal(id);
    db.recordDeletedId(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("upsert_subscription", (_e, { subscription }) => {
    db.upsertSubscription(subscription);
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_subscription", (_e, { id }) => {
    db.deleteSubscription(id);
    db.recordDeletedId(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("pay_subscription_month", (_e, { id, year, month }) => {
    db.paySubscriptionForMonth(id, year, month);
    return db.buildStatePayload();
  });

  ipcMain.handle("transfer_between_accounts", (_e, { fromId, toId, amount, note }) => {
    if (!fromId || !toId || fromId === toId) throw new Error("Choose two different wallets.");
    const amt = Math.abs(Math.trunc(Number(amount || 0)));
    if (amt <= 0) throw new Error("Enter a positive transfer amount.");
    const accs = db.getAccounts();
    const fromAcc = accs.find((a) => a.id === fromId);
    const toAcc = accs.find((a) => a.id === toId);
    if (!fromAcc || !toAcc) throw new Error("Wallet not found.");
    const cats = db.getCategories();
    const generalCat =
      cats.find((c) => c.name.toLowerCase() !== "income")?.id || cats[0]?.id || "cat_general";
    const date = todayIntDate();
    db.upsertExpense({
      id: crypto.randomUUID(),
      title: `Transfer to ${toAcc.name}`,
      category_id: generalCat,
      amount: -amt,
      date,
      notes: note ? `Wallet transfer • ${note}` : `Wallet transfer to ${toAcc.name}`,
      linked_item_id: null,
      tax_deductible: false,
      account_id: fromId,
      project: "Internal Transfer",
      reimbursable: false,
    });
    db.upsertExpense({
      id: crypto.randomUUID(),
      title: `Transfer from ${fromAcc.name}`,
      category_id: generalCat,
      amount: amt,
      date,
      notes: note ? `Wallet transfer • ${note}` : `Wallet transfer from ${fromAcc.name}`,
      linked_item_id: null,
      tax_deductible: false,
      account_id: toId,
      project: "Internal Transfer",
      reimbursable: false,
    });
    return db.buildStatePayload();
  });

  ipcMain.handle("upsert_account", (_e, { account }) => {
    db.upsertAccount(account);
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_account", (_e, { id }) => {
    db.deleteAccount(id);
    db.recordDeletedId(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("upsert_invoice", (_e, { invoice }) => {
    db.upsertInvoice(invoice);
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_invoice", (_e, { id }) => {
    db.deleteInvoice(id);
    db.recordDeletedId(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("mark_invoice_paid", (_e, { id }) => {
    db.markInvoicePaid(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("unmark_invoice_paid", (_e, { id }) => {
    db.unmarkInvoicePaid(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("export_invoice_html", async (_e, { invoiceId }) => {
    const inv = db.getInvoices().find((i) => i.id === invoiceId);
    if (!inv) throw new Error("Invoice not found");
    const currency = db.getPref("currency") || "₹";
    const locale = currency === "₹" ? "en-IN" : "en-US";
    const fmt = (cents) =>
      `${currency}${(Math.abs(cents) / 100).toLocaleString(locale, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    const esc = (s) =>
      String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    const res = await dialog.showSaveDialog(mainWindow, {
      title: `Save Invoice ${inv.invoice_number} as PDF`,
      defaultPath: `Invoice-${inv.invoice_number}.pdf`,
      filters: [{ name: "PDF Invoice", extensions: ["pdf"] }],
    });
    if (res.canceled || !res.filePath) return false;

    const bizName = db.getPref("business_name") || "SpendTrace";
    const bizEmail = db.getPref("business_email") || "";
    const bizTax = db.getPref("business_tax_id") || "";
    const bizAddr = db.getPref("business_address") || "";
    const isPaid = inv.status === "Paid";
    const hasDueDate = !isPaid && Number(inv.due_date || 0) > 0;

    const lineItems =
      Array.isArray(inv.items) && inv.items.length > 0
        ? inv.items
        : [
            {
              description: inv.project || "Item / Service",
              qty: 1,
              unit_price: inv.amount,
            },
          ];
    const subtotal = lineItems.reduce(
      (acc, it) => acc + Math.round(Number(it.qty || 1) * Number(it.unit_price || 0)),
      0
    );
    const discountCents = Math.round(subtotal * (Number(inv.discount_pct || 0) / 100));
    const afterDisc = Math.max(0, subtotal - discountCents);
    const taxCents = Math.round(afterDisc * (Number(inv.tax_pct || 0) / 100));
    const grandTotal = inv.amount || afterDisc + taxCents;

    const rowsHtml = lineItems
      .map((it, i) => {
        const qty = Number(it.qty || 1);
        const unit = Number(it.unit_price || 0);
        const total = Math.round(qty * unit);
        return `<tr>
          <td style="color:#64748b;width:36px">${i + 1}</td>
          <td><strong>${esc(it.description)}</strong></td>
          <td style="text-align:center">${qty}</td>
          <td style="text-align:right">${fmt(unit)}</td>
          <td style="text-align:right;font-weight:700">${fmt(total)}</td>
        </tr>`;
      })
      .join("");

    const badgeBg = isPaid ? "#dcfce7" : inv.status === "Overdue" ? "#fee2e2" : "#ede9fe";
    const badgeFg = isPaid ? "#15803d" : inv.status === "Overdue" ? "#b91c1c" : "#6d28d9";

    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Invoice ${esc(inv.invoice_number)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; margin: 0; padding: 28px 34px; color: #0f172a; background: #fff; }
  .accent-bar { height: 6px; border-radius: 99px; background: linear-gradient(90deg, #7c3aed, #4f46e5, #0d9488); margin-bottom: 24px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 20px; gap: 20px; }
  .brand { font-size: 26px; font-weight: 800; letter-spacing: -0.03em; color: #0f172a; }
  .muted { color: #64748b; font-size: 12.5px; line-height: 1.55; margin-top: 4px; }
  .doc-type { font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: #64748b; font-weight: 700; }
  .inv-no { font-size: 22px; font-weight: 800; margin-top: 2px; color: #0f172a; }
  .badge { display: inline-block; padding: 5px 14px; border-radius: 999px; font-size: 11px; font-weight: 800; background: ${badgeBg}; color: ${badgeFg}; text-transform: uppercase; letter-spacing: 0.08em; margin-top: 8px; }
  .grid { display: grid; grid-template-columns: 1.25fr 1fr; gap: 24px; margin: 22px 0; }
  .box { padding: 14px 16px; border-radius: 12px; background: #f8fafc; border: 1px solid #e2e8f0; }
  .label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.09em; color: #64748b; font-weight: 700; margin-bottom: 5px; }
  .val { font-size: 15px; font-weight: 700; color: #0f172a; }
  table { width: 100%; border-collapse: collapse; margin-top: 18px; }
  th, td { padding: 12px 10px; text-align: left; border-bottom: 1px solid #e2e8f0; font-size: 13px; }
  th { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #475569; background: #f1f5f9; }
  .summary-wrap { display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; margin-top: 22px; }
  .paid-stamp { display: inline-flex; flex-direction: column; padding: 10px 18px; border-radius: 12px; border: 2px dashed #16a34a; color: #15803d; background: #f0fdf4; }
  .paid-stamp strong { font-size: 15px; letter-spacing: 0.1em; }
  .paid-stamp span { font-size: 11px; margin-top: 2px; color: #166534; }
  .summary { margin-left: auto; min-width: 280px; font-size: 13px; }
  .srow { display: flex; justify-content: space-between; padding: 6px 0; color: #475569; }
  .stotal { display: flex; justify-content: space-between; padding: 12px 0 0; margin-top: 8px; border-top: 2px solid #0f172a; font-size: 19px; font-weight: 800; color: #0f172a; }
  .balance { display: flex; justify-content: space-between; padding-top: 6px; font-size: 12.5px; font-weight: 700; color: #15803d; }
  .notes { margin-top: 26px; padding: 14px 16px; border-radius: 12px; background: #f8fafc; border: 1px solid #e2e8f0; font-size: 12px; color: #334155; line-height: 1.6; }
  .foot { margin-top: 30px; font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 12px; display: flex; justify-content: space-between; }
</style></head><body>
  <div class="accent-bar"></div>
  <div class="top">
    <div>
      <div class="brand">${esc(bizName)}</div>
      <div class="muted">
        ${bizAddr ? `${esc(bizAddr)}<br/>` : ""}
        ${bizEmail ? `${esc(bizEmail)}` : ""}${bizEmail && bizTax ? " • " : ""}${bizTax ? `GST / Tax ID: ${esc(bizTax)}` : ""}
      </div>
    </div>
    <div style="text-align:right">
      <div class="doc-type">${isPaid ? "Tax Invoice / Paid Receipt" : "Tax Invoice"}</div>
      <div class="inv-no">${esc(inv.invoice_number)}</div>
      <div class="badge">${isPaid ? "PAID IN FULL" : esc(inv.status)}</div>
    </div>
  </div>
  <div class="grid">
    <div class="box">
      <div class="label">Billed To</div>
      <div class="val">${esc(inv.client_name)}</div>
      <div class="muted">
        ${inv.client_email ? `${esc(inv.client_email)}<br/>` : ""}
        ${inv.client_address ? `${esc(inv.client_address)}` : ""}
      </div>
    </div>
    <div class="box" style="text-align:right">
      <div class="label">Invoice Details</div>
      <div class="muted" style="color:#0f172a;font-size:12.5px">
        <strong>Invoice Date:</strong> ${fmtIso(inv.issue_date || inv.due_date || todayIntDate())}<br/>
        ${hasDueDate ? `<strong>Due Date:</strong> ${fmtIso(inv.due_date)}<br/>` : ""}
        ${inv.project ? `<strong>Order / Ref:</strong> ${esc(inv.project)}` : ""}
      </div>
    </div>
  </div>
  <table>
    <thead><tr><th>#</th><th>Item / Description</th><th style="text-align:center;width:64px">Qty</th><th style="text-align:right;width:120px">Rate</th><th style="text-align:right;width:130px">Amount</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="summary-wrap">
    ${isPaid ? `<div class="paid-stamp"><strong>PAID</strong><span>${esc(inv.payment_terms || "Payment received in full")}</span></div>` : `<div></div>`}
    <div class="summary">
      <div class="srow"><span>Subtotal</span><span>${fmt(subtotal)}</span></div>
      ${discountCents > 0 ? `<div class="srow"><span>Discount (${inv.discount_pct}%)</span><span>-${fmt(discountCents)}</span></div>` : ""}
      ${taxCents > 0 ? `<div class="srow"><span>Tax / GST (${inv.tax_pct}%)</span><span>+${fmt(taxCents)}</span></div>` : ""}
      <div class="stotal"><span>${isPaid ? "Total Paid" : "Grand Total"}</span><span>${fmt(grandTotal)}</span></div>
      ${isPaid ? `<div class="balance"><span>Balance Due</span><span>${fmt(0)}</span></div>` : ""}
    </div>
  </div>
  ${(inv.payment_terms || inv.notes) ? `<div class="notes">${!isPaid && inv.payment_terms ? `<strong>Payment Terms:</strong> ${esc(inv.payment_terms)}<br/>` : ""}${inv.notes ? `<strong>Notes:</strong> ${esc(inv.notes)}` : ""}</div>` : ""}
  <div class="foot"><span>Generated by SpendTrace v${APP_DISPLAY_VERSION}</span><span>Thank you for your business!</span></div>
</body></html>`;

    const pdfWin = new BrowserWindow({
      show: false,
      width: 860,
      height: 1120,
      webPreferences: { offscreen: true },
    });
    try {
      await pdfWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      const pdfBuf = await pdfWin.webContents.printToPDF({
        printBackground: true,
        pageSize: "A4",
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
      });
      fs.writeFileSync(res.filePath, pdfBuf);
    } finally {
      if (!pdfWin.isDestroyed()) pdfWin.close();
    }
    await shell.openPath(res.filePath);
    return true;
  });

  ipcMain.handle("export_tax_report_csv", async (_e, { year }) => {
    const res = await dialog.showSaveDialog(mainWindow, {
      defaultPath: `spendtrace-tax-pnl-${year}.csv`,
      filters: [{ name: "CSV Report", extensions: ["csv"] }],
    });
    if (res.canceled || !res.filePath) return false;
    const yStart = year * 10000 + 101;
    const yEnd = year * 10000 + 1231;
    const exps = db.getExpenses().filter((e) => e.date >= yStart && e.date <= yEnd);
    exportExpensesCsv(res.filePath, exps, db.getCategories());
    return true;
  });

  ipcMain.handle("apply_preset", (_e, { preset }) => {
    db.applyPreset(preset);
    return db.buildStatePayload();
  });

  ipcMain.handle("seed_blank", () => {
    db.seedBlank();
    return db.buildStatePayload();
  });

  ipcMain.handle("export_csv_dialog", async () => {
    const res = await dialog.showSaveDialog(mainWindow, {
      defaultPath: "spendtrace-transactions.csv",
      filters: [{ name: "CSV", extensions: ["csv"] }],
    });
    if (res.canceled || !res.filePath) return false;
    exportExpensesCsv(res.filePath, db.getExpenses(), db.getCategories());
    return true;
  });

  ipcMain.handle("import_csv_dialog", async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ["openFile"],
      filters: [{ name: "CSV", extensions: ["csv"] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const rows = importExpensesCsv(res.filePaths[0], db.getCategories());
    for (const r of rows) db.upsertExpense(r);
    return db.buildStatePayload();
  });

  ipcMain.handle("backup_db_dialog", async () => {
    const res = await dialog.showSaveDialog(mainWindow, {
      defaultPath: `spendtrace-backup-${new Date().toISOString().slice(0, 10)}.sqlite`,
      filters: [{ name: "SQLite Database", extensions: ["sqlite"] }],
    });
    if (res.canceled || !res.filePath) return false;
    db.backupTo(res.filePath);
    db.setPref("last_backup_ts", String(Date.now()));
    db.setPref("last_backup_at", new Date().toISOString());
    return true;
  });

  ipcMain.handle("restore_db_dialog", async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ["openFile"],
      filters: [{ name: "SQLite Database", extensions: ["sqlite"] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    db.restoreFrom(res.filePaths[0]);
    return db.buildStatePayload();
  });

  // Google Drive & Auto-Backup Handlers
  ipcMain.handle("pick_backup_folder", async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ["openDirectory", "createDirectory"],
      title: "Select Auto-Backup Folder (e.g. Google Drive / My Drive)",
    });
    if (res.canceled || !res.filePaths[0]) return null;
    db.setPref("auto_backup_dir", res.filePaths[0]);
    return db.buildStatePayload();
  });

  ipcMain.handle("run_auto_backup_now", async () => {
    const info = await performScheduledBackup(true);
    return {
      ...info,
      state: db.buildStatePayload(),
    };
  });

  ipcMain.handle("gdrive_import_oauth_json", async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: "Select Google Cloud OAuth Desktop JSON (client_secret_*.json)",
      properties: ["openFile"],
      filters: [{ name: "Google OAuth JSON", extensions: ["json"] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const { clientId, clientSecret } = parseGoogleOAuthJson(res.filePaths[0]);
    db.setPref("gdrive_client_id", clientId);
    db.setPref("gdrive_client_secret", clientSecret);
    return db.buildStatePayload();
  });

  ipcMain.handle("gdrive_save_oauth_client", (_e, { clientId, clientSecret }) => {
    db.setPref("gdrive_client_id", String(clientId || "").trim());
    db.setPref("gdrive_client_secret", String(clientSecret || "").trim());
    return db.buildStatePayload();
  });

  ipcMain.handle("gdrive_connect", async () => {
    const pub = getPublisherGoogleOAuth();
    const clientId = (pub.clientId || db.getPref("gdrive_client_id") || "").trim();
    const clientSecret = (pub.clientSecret || db.getPref("gdrive_client_secret") || "").trim();
    const session = await connectGoogleDrive({ clientId, clientSecret, shell });
    db.setPref("gdrive_access_token", session.access_token);
    if (session.refresh_token) {
      db.setPref("gdrive_refresh_token", session.refresh_token);
    }
    db.setPref("gdrive_expires_at", String(session.expires_at));
    if (session.email) {
      db.setPref("gdrive_email", session.email);
    }
    return {
      email: session.email,
      state: db.buildStatePayload(),
    };
  });

  ipcMain.handle("gdrive_disconnect", () => {
    db.setPref("gdrive_access_token", "");
    db.setPref("gdrive_refresh_token", "");
    db.setPref("gdrive_expires_at", "0");
    db.setPref("gdrive_email", "");
    return db.buildStatePayload();
  });

  ipcMain.handle("upload_backup_gdrive", async () => {
    const validToken = await getValidAccessToken(db, getPublisherGoogleOAuth());
    const stamp = new Date().toISOString().slice(0, 10);
    const fileName = `spendtrace-backup-${stamp}.sqlite`;
    const tmpPath = path.join(os.tmpdir(), fileName);
    db.backupTo(tmpPath);
    try {
      const uploaded = await uploadBackupToDriveFolder(validToken, tmpPath, fileName);
      db.setPref("last_backup_ts", String(Date.now()));
      db.setPref("last_backup_at", new Date().toISOString());
      return {
        fileId: uploaded.id,
        fileName: uploaded.name || fileName,
        state: db.buildStatePayload(),
      };
    } finally {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
    }
  });

  ipcMain.handle("gdrive_restore_latest", async () => {
    const validToken = await getValidAccessToken(db, getPublisherGoogleOAuth());
    const tmpPath = path.join(os.tmpdir(), `spendtrace-restore-${Date.now()}.sqlite`);
    try {
      const info = await downloadLatestBackupFromDrive(validToken, tmpPath);
      db.restoreFrom(tmpPath);
      return {
        fileName: info.fileName,
        modifiedTime: info.modifiedTime,
        state: db.buildStatePayload(),
      };
    } finally {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
    }
  });

  ipcMain.handle("open_backup_folder", async () => {
    const dir =
      db.getPref("auto_backup_dir") ||
      detectGoogleDriveFolder() ||
      defaultBackupDir();
    fs.mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
  });

  // In-App Live OTA Updater: fetches updates/latest.json directly — installs internal code without a new .exe!
  ipcMain.handle("check_for_updates", async () => {
    try {
      return await checkForOtaUpdate(APP_DISPLAY_VERSION);
    } catch (otaErr) {
      // Fallback: check GitHub releases only if OTA feed is unreachable
      const targetRepo = DEFAULT_UPDATE_REPO;
      const headers = {
        Accept: "application/vnd.github+json",
        "User-Agent": "SpendTrace-Updater",
      };
      const latestResp = await fetch(`https://api.github.com/repos/${targetRepo}/releases/latest`, {
        headers,
      });
      if (latestResp.ok) {
        const releaseObj = await latestResp.json();
        const latestTag = String(releaseObj.tag_name || APP_DISPLAY_VERSION).replace(/^v/i, "");
        const assets = (releaseObj.assets || []).filter(
          (a) => typeof a.name === "string" && a.name.toLowerCase().endsWith(".exe") && a.browser_download_url
        );
        const exeAsset = assets.find((a) => a.name.toLowerCase().includes("setup")) || assets[0] || null;
        return {
          currentVersion: APP_DISPLAY_VERSION,
          latestVersion: latestTag,
          updateAvailable: compareSemver(latestTag, APP_DISPLAY_VERSION) > 0,
          releaseNotes: String(releaseObj.body || `SpendTrace v${latestTag} is ready.`).slice(0, 500),
          downloadUrl: exeAsset ? exeAsset.browser_download_url : null,
          htmlUrl: releaseObj.html_url || `https://github.com/${targetRepo}/releases`,
        };
      }
      throw otaErr;
    }
  });

  // Live OTA Internal Code Update (.json.gz -> extract & instant relaunch) OR direct silent .exe install
  ipcMain.handle("download_and_install_update", async (_e, { downloadUrl, fileName }) => {
    if (!downloadUrl) throw new Error("No update bundle URL available.");

    const isOtaBundle =
      downloadUrl.toLowerCase().includes(".json.gz") ||
      downloadUrl.toLowerCase().includes("/updates/bundle");

    if (isOtaBundle) {
      const result = await downloadAndApplyOtaBundle(downloadUrl, (progress) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send("update_download_progress", progress);
        }
      });
      setTimeout(() => {
        app.relaunch();
        app.exit(0);
      }, 450);
      return { path: result.path, version: result.version };
    }

    const safeName = (fileName || `SpendTrace-Setup-Update-${Date.now()}.exe`).replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    );
    const dest = path.join(os.tmpdir(), safeName);

    await new Promise((resolve, reject) => {
      const downloadFile = (url, redirects = 0) => {
        if (redirects > 8) return reject(new Error("Too many redirects while downloading update."));
        const mod = url.startsWith("https") ? https : http;
        mod
          .get(url, { headers: { "User-Agent": "SpendTrace-Updater" } }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
              const nextUrl = res.headers.location.startsWith("http")
                ? res.headers.location
                : new URL(res.headers.location, url).toString();
              res.resume();
              return downloadFile(nextUrl, redirects + 1);
            }
            if (res.statusCode !== 200) {
              res.resume();
              return reject(new Error(`Update download failed (HTTP ${res.statusCode})`));
            }

            const totalBytes = parseInt(res.headers["content-length"] || "0", 10);
            let receivedBytes = 0;
            const fileStream = fs.createWriteStream(dest);

            res.on("data", (chunk) => {
              receivedBytes += chunk.length;
              if (totalBytes > 0 && mainWindow && !mainWindow.isDestroyed()) {
                const percent = Math.min(99, Math.round((receivedBytes / totalBytes) * 100));
                mainWindow.webContents.send("update_download_progress", {
                  percent,
                  receivedBytes,
                  totalBytes,
                });
              }
            });

            res.pipe(fileStream);

            fileStream.on("finish", () => {
              fileStream.close(() => {
                if (mainWindow && !mainWindow.isDestroyed()) {
                  mainWindow.webContents.send("update_download_progress", {
                    percent: 100,
                    receivedBytes: totalBytes || receivedBytes,
                    totalBytes: totalBytes || receivedBytes,
                  });
                }
                resolve();
              });
            });

            fileStream.on("error", (err) => {
              try {
                fs.unlinkSync(dest);
              } catch {
                // ignore
              }
              reject(err);
            });
          })
          .on("error", reject);
      };

      downloadFile(downloadUrl);
    });

    try {
      const child = spawn(dest, ["/S"], {
        detached: true,
        stdio: "ignore",
      });
      child.unref();
      setTimeout(() => {
        app.quit();
      }, 700);
    } catch {
      await shell.openPath(dest);
    }
    return { path: dest };
  });

  ipcMain.handle("open_external_url", async (_e, { url }) => {
    if (typeof url === "string" && (url.startsWith("https://") || url.startsWith("http://"))) {
      await shell.openExternal(url);
    }
  });

  // Standalone SpendTrace Google Account Auth (Zovio Auth kept aside & unused)
  ipcMain.handle("auth_google_login", async () => {
    const pubOAuth = getPublisherGoogleOAuth();
    const clientId = pubOAuth.clientId || db.getPref("gdrive_client_id") || "";
    const clientSecret = pubOAuth.clientSecret || db.getPref("gdrive_client_secret") || "";
    const res = await loginWithGoogle({ clientId, clientSecret, shell });
    db.setPref("auth_user_json", JSON.stringify(res.user));
    // Auto-connect Google Drive cloud backup in the same sign-in
    if (res.gdrive && res.gdrive.access_token) {
      db.setPref("gdrive_access_token", res.gdrive.access_token);
      if (res.gdrive.refresh_token) db.setPref("gdrive_refresh_token", res.gdrive.refresh_token);
      db.setPref("gdrive_expires_at", String(res.gdrive.expires_at));
      if (res.gdrive.email) db.setPref("gdrive_email", res.gdrive.email);
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
    return { user: res.user, state: db.buildStatePayload() };
  });

  ipcMain.handle("auth_cancel_login", () => {
    cancelGoogleLogin();
    return true;
  });

  ipcMain.handle("auth_logout", () => {
    cancelGoogleLogin();
    db.setPref("auth_user_json", "");
    db.setPref("zovio_user_json", "");
    db.setPref("zovio_token", "");
    db.setPref("gdrive_access_token", "");
    db.setPref("gdrive_refresh_token", "");
    db.setPref("gdrive_expires_at", "");
    db.setPref("gdrive_email", "");
    return db.buildStatePayload();
  });

  const AI_PLAN_LIMITS = {
    free: { name: "Free", daily: 10, monthly: 100 },
    pro: { name: "Pro", daily: 100, monthly: 1500 },
    business: { name: "Business", daily: 500, monthly: 10000 },
  };

  function resolveDesktopEffectiveAiPlan() {
    const nowMs = Date.now();
    const activePaid = {};
    try {
      const rawOwned = JSON.parse(db.getPref("ai_owned_plans") || "{}");
      if (rawOwned && typeof rawOwned === "object") {
        for (const pid of ["pro", "business"]) {
          const entry = rawOwned[pid];
          const expMs = entry && entry.expiresAt ? Date.parse(entry.expiresAt) : NaN;
          if (Number.isFinite(expMs) && expMs > nowMs) {
            activePaid[pid] = entry;
          }
        }
      }
    } catch {
      // ignore malformed JSON
    }
    const selected = db.getPref("ai_plan") || "free";
    if ((selected === "pro" || selected === "business") && !activePaid[selected]) {
      const legacyExp = Date.parse(db.getPref("ai_plan_expires_at") || "");
      if (Number.isFinite(legacyExp) && legacyExp > nowMs) {
        activePaid[selected] = { expiresAt: db.getPref("ai_plan_expires_at") };
      }
    }
    if ((selected === "pro" || selected === "business") && activePaid[selected]) {
      return selected;
    }
    if (activePaid.business) return "business";
    if (activePaid.pro) return "pro";
    return "free";
  }

  function assertAiQuotaAllowed() {
    if (db.getPref("ai_enabled") === "0") {
      throw new Error("SpendTrace AI is turned off. Enable it in Settings → AI & Limits.");
    }
    const planKey = resolveDesktopEffectiveAiPlan();
    const lim = AI_PLAN_LIMITS[planKey] || AI_PLAN_LIMITS.free;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const dailyUsed = db.getPref("ai_daily_date") === today ? Number(db.getPref("ai_daily_count") || 0) : 0;
    const monthlyUsed = db.getPref("ai_monthly_ym") === ym ? Number(db.getPref("ai_monthly_count") || 0) : 0;
    if (monthlyUsed >= lim.monthly) {
      throw new Error(`Monthly AI limit reached (${monthlyUsed}/${lim.monthly} on ${lim.name} plan). Upgrade in Settings → Pricing.`);
    }
    if (dailyUsed >= lim.daily) {
      throw new Error(`Daily AI limit reached (${dailyUsed}/${lim.daily} on ${lim.name} plan). Resets tomorrow or upgrade in Settings → Pricing.`);
    }
  }

  function recordAiQuotaUse() {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    let ledger = null;
    try {
      ledger = JSON.parse(db.getPref("ai_usage_ledger") || "null");
    } catch {
      ledger = null;
    }
    const prevDailyByDev =
      ledger && ledger.daily && ledger.daily.date === today && ledger.daily.byDevice
        ? { ...ledger.daily.byDevice }
        : db.getPref("ai_daily_date") === today && Number(db.getPref("ai_daily_count") || 0) > 0
        ? { desktop: Number(db.getPref("ai_daily_count") || 0) }
        : {};
    const prevMonthlyByDev =
      ledger && ledger.monthly && ledger.monthly.ym === ym && ledger.monthly.byDevice
        ? { ...ledger.monthly.byDevice }
        : db.getPref("ai_monthly_ym") === ym && Number(db.getPref("ai_monthly_count") || 0) > 0
        ? { desktop: Number(db.getPref("ai_monthly_count") || 0) }
        : {};

    prevDailyByDev.desktop = Math.max(0, Number(prevDailyByDev.desktop || 0)) + 1;
    prevMonthlyByDev.desktop = Math.max(0, Number(prevMonthlyByDev.desktop || 0)) + 1;

    const totalDaily = Object.values(prevDailyByDev).reduce((a, b) => a + Math.max(0, Number(b || 0)), 0);
    const totalMonthly = Object.values(prevMonthlyByDev).reduce((a, b) => a + Math.max(0, Number(b || 0)), 0);

    db.setPref(
      "ai_usage_ledger",
      JSON.stringify({
        daily: { date: today, byDevice: prevDailyByDev },
        monthly: { ym, byDevice: prevMonthlyByDev },
      })
    );
    db.setPref("ai_daily_date", today);
    db.setPref("ai_daily_count", String(totalDaily));
    db.setPref("ai_monthly_ym", ym);
    db.setPref("ai_monthly_count", String(totalMonthly));
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("phone_link_changed", db.buildStatePayload());
    }
  }

  // AI Handlers
  ipcMain.handle("ai_chat", async (_e, { year, month, question }) => {
    assertAiQuotaAllowed();
    const payload = db.buildStatePayload();
    const out = await aiChat(payload, year, month, question);
    recordAiQuotaUse();
    return out;
  });

  ipcMain.handle("ai_insights", async (_e, { year, month }) => {
    assertAiQuotaAllowed();
    const payload = db.buildStatePayload();
    const out = await aiInsights(payload, year, month);
    recordAiQuotaUse();
    return out;
  });

  ipcMain.handle("ai_magic_log", async (_e, { year, month, sentence }) => {
    assertAiQuotaAllowed();
    const payload = db.buildStatePayload();
    const drafts = await aiMagicParse(payload.gemini_api_key, sentence, payload.categories);
    recordAiQuotaUse();
    const defaultCat =
      payload.categories.find((c) => c.name !== "Income")?.id ||
      payload.categories[0]?.id ||
      "";
    const cur = currentMonthKey();
    const date =
      year === cur.year && month === cur.month
        ? todayIntDate()
        : year * 10000 + month * 100 + 15;

    let count = 0;
    for (const d of drafts) {
      const cents = Math.round(Math.abs(Number(d.amount || 0)) * 100);
      if (!Number.isFinite(cents) || cents <= 0) continue;
      const catTarget = String(d.category || "").toLowerCase();
      const matched = payload.categories.find(
        (c) =>
          c.name.toLowerCase() === catTarget ||
          (catTarget && c.name.toLowerCase().includes(catTarget))
      );
      db.upsertExpense({
        id: crypto.randomUUID(),
        title: String(d.title || "Item"),
        category_id: matched ? matched.id : defaultCat,
        amount: d.is_income ? cents : -cents,
        date,
        notes: d.notes ? String(d.notes) : "Added via SpendTrace AI",
        linked_item_id: null,
        tax_deductible: Boolean(d.tax_deductible),
        account_id: "acc_main",
        project: d.project ? String(d.project) : "",
        reimbursable: false,
      });
      count++;
    }

    return { count, state: db.buildStatePayload() };
  });

  ipcMain.handle("ai_generate_statuses", async (_e, { name, sector, description }) => {
    assertAiQuotaAllowed();
    const key = getPublisherConfig().geminiApiKey || db.getPref("gemini_api_key") || DEFAULT_GEMINI_KEY;
    const out = await aiGenerateCollectionStatuses(key, name, sector, description);
    recordAiQuotaUse();
    return out;
  });

  ipcMain.handle("ai_analytics_conclusion", async (_e, { year, month }) => {
    assertAiQuotaAllowed();
    const payload = db.buildStatePayload();
    const out = await aiAnalyticsConclusion(payload, year, month);
    recordAiQuotaUse();
    return out;
  });

  // ---- Feature #1: AI Receipt & UPI Screenshot Vision Scanner ----
  ipcMain.handle("ai_scan_receipt", async (_e, { base64Data, mimeType, fileName }) => {
    assertAiQuotaAllowed();
    const payload = db.buildStatePayload();
    const key = getPublisherConfig().geminiApiKey || payload.gemini_api_key || DEFAULT_GEMINI_KEY;
    const parsed = await aiScanReceipt(key, base64Data, mimeType, payload.categories);
    recordAiQuotaUse();
    let receiptPath = "";
    try {
      const receiptsDir = path.join(path.dirname(db.path), "receipts");
      fs.mkdirSync(receiptsDir, { recursive: true });
      const ext = (mimeType || "").includes("pdf")
        ? ".pdf"
        : (mimeType || "").includes("jpeg") || (mimeType || "").includes("jpg")
        ? ".jpg"
        : ".png";
      const safeBase = String(fileName || "receipt").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 40);
      receiptPath = path.join(receiptsDir, `${Date.now()}_${safeBase}${ext}`);
      const cleanB64 = String(base64Data || "").replace(/^data:[^;]+;base64,/, "");
      fs.writeFileSync(receiptPath, Buffer.from(cleanB64, "base64"));
    } catch {
      receiptPath = "";
    }
    const matchedCat = payload.categories.find(
      (c) =>
        c.name.toLowerCase() === parsed.category.toLowerCase() ||
        (parsed.category && c.name.toLowerCase().includes(parsed.category.toLowerCase()))
    );
    const fallbackCat =
      payload.categories.find((c) => c.name.toLowerCase() !== "income")?.id ||
      payload.categories[0]?.id ||
      "";
    return {
      ...parsed,
      category_id: matchedCat ? matchedCat.id : fallbackCat,
      receipt_path: receiptPath,
    };
  });

  // ---- Feature #3: Smart Bank / UPI Statement CSV Importer + AI Auto-Categorizer ----
  ipcMain.handle("smart_import_preview", async (_e, args) => {
    const defaultSide = args?.defaultSide === "credits" ? "credits" : "debits";
    const res = await dialog.showOpenDialog(mainWindow, {
      title: "Select Bank / UPI / PayPal CSV Statement",
      filters: [{ name: "CSV Statements", extensions: ["csv", "txt"] }],
      properties: ["openFile"],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const filePath = res.filePaths[0];
    const cats = db.getCategories();
    const existing = db.getExpenses();
    const rows = parseSmartBankCsv(filePath, cats, existing, defaultSide);
    if (rows.length === 0) {
      throw new Error("No valid transactions found in this CSV statement.");
    }

    // Batch AI auto-categorize up to 60 fresh rows if publisher Gemini key is available
    const key = getPublisherConfig().geminiApiKey || db.getPref("gemini_api_key") || DEFAULT_GEMINI_KEY;
    const freshIndices = [];
    const freshRows = [];
    rows.forEach((r, idx) => {
      if (!r.isDuplicate && freshRows.length < 60) {
        freshIndices.push(idx);
        freshRows.push(r);
      }
    });
    if (key && freshRows.length > 0) {
      try {
        const aiRes = await aiCategorizeBatch(key, freshRows, cats);
        for (const item of aiRes) {
          const targetIdx = freshIndices[Number(item.i)];
          if (targetIdx === undefined) continue;
          const catTarget = String(item.category || "").toLowerCase();
          const matched = cats.find(
            (c) =>
              c.name.toLowerCase() === catTarget ||
              (catTarget && c.name.toLowerCase().includes(catTarget))
          );
          if (matched) rows[targetIdx].category_id = matched.id;
          if (item.title && String(item.title).trim().length >= 2) {
            rows[targetIdx].title = String(item.title).trim().slice(0, 90);
          }
        }
      } catch {
        // Keep rule-based categories if offline
      }
    }

    return {
      fileName: path.basename(filePath),
      rows,
    };
  });

  ipcMain.handle("export_custom_pdf", async (_e, { html, fileName }) => {
    const safeName = String(fileName || "SpendTrace-Report.pdf").replace(/[^a-zA-Z0-9._-]/g, "_");
    const save = await dialog.showSaveDialog(mainWindow, {
      title: "Save PDF Report",
      defaultPath: path.join(app.getPath("documents"), safeName.endsWith(".pdf") ? safeName : `${safeName}.pdf`),
      filters: [{ name: "PDF Document", extensions: ["pdf"] }],
    });
    if (save.canceled || !save.filePath) return null;
    const win = new BrowserWindow({
      show: false,
      width: 900,
      height: 1200,
      webPreferences: { offscreen: true },
    });
    try {
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(String(html || ""))}`);
      const pdfBuf = await win.webContents.printToPDF({
        printBackground: true,
        pageSize: "A4",
        margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 },
      });
      fs.writeFileSync(save.filePath, pdfBuf);
      shell.openPath(save.filePath).catch(() => {});
      return save.filePath;
    } finally {
      if (!win.isDestroyed()) win.destroy();
    }
  });

  ipcMain.handle("smart_import_commit", (_e, { rows }) => {
    if (!Array.isArray(rows) || rows.length === 0) return db.buildStatePayload();
    const accId = db.getAccounts()[0]?.id || "acc_main";
    for (const r of rows) {
      db.upsertExpense({
        id: r.id || crypto.randomUUID(),
        title: String(r.title || "Imported Entry"),
        category_id: r.category_id,
        amount: Math.trunc(Number(r.amount || 0)),
        date: Number(r.date || todayIntDate()),
        notes: String(r.notes || "Smart CSV Import"),
        linked_item_id: null,
        tax_deductible: Boolean(r.tax_deductible),
        account_id: accId,
        project: "",
        reimbursable: false,
      });
    }
    return db.buildStatePayload();
  });

  // ---- Feature #4: Live Multi-Currency Exchange Rates (Cached 12h + Offline Fallback) ----
  const fxCache = new Map();
  const FALLBACK_USD_RATES = {
    USD: 1, INR: 84.5, EUR: 0.92, GBP: 0.79, AED: 3.67, JPY: 154,
    CAD: 1.39, AUD: 1.53, SGD: 1.34, CHF: 0.88, CNY: 7.24, BRL: 5.75, KRW: 1390, ZAR: 18.1,
  };

  ipcMain.handle("get_exchange_rates", async (_e, { base }) => {
    const code = String(base || "INR").trim().toUpperCase();
    const cached = fxCache.get(code);
    if (cached && Date.now() - cached.ts < 12 * 60 * 60 * 1000) {
      return cached.payload;
    }
    try {
      const resp = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(code)}`, {
        headers: { "User-Agent": "SpendTrace-FX" },
      });
      if (resp.ok) {
        const json = await resp.json();
        if (json && json.rates) {
          const payload = {
            base: code,
            rates: json.rates,
            updatedAt: json.time_last_update_utc || new Date().toISOString(),
            live: true,
          };
          fxCache.set(code, { ts: Date.now(), payload });
          return payload;
        }
      }
    } catch {
      // fall back to static approximate rates offline
    }
    const basePerUsd = FALLBACK_USD_RATES[code] || 1;
    const rates = {};
    for (const [k, v] of Object.entries(FALLBACK_USD_RATES)) {
      rates[k] = Number((v / basePerUsd).toFixed(6));
    }
    return { base: code, rates, updatedAt: "Offline estimate", live: false };
  });

  // ---- Feature #6: App Lock PIN ----
  ipcMain.handle("set_app_pin", (_e, { pin }) => {
    db.setAppPin(pin);
    return db.buildStatePayload();
  });

  ipcMain.handle("verify_app_pin", (_e, { pin }) => {
    return db.verifyAppPin(pin);
  });

  ipcMain.handle("clear_app_pin", () => {
    db.clearAppPin();
    return db.buildStatePayload();
  });

  // ---- Feature #7: People & Split Expenses (IOUs) ----
  ipcMain.handle("upsert_iou", (_e, { iou }) => {
    db.upsertIou(iou);
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_iou", (_e, { id }) => {
    db.deleteIou(id);
    db.recordDeletedId(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("settle_iou", (_e, { id, payCents }) => {
    db.settleIou(id, payCents);
    return db.buildStatePayload();
  });

  // ---- Feature #8: Branded Monthly & Yearly Executive PDF Report ----
  ipcMain.handle("export_executive_pdf", async (_e, { scope, year, month }) => {
    const isYear = scope === "year";
    const defaultName = isYear
      ? `SpendTrace-Annual-Report-${year}.pdf`
      : `SpendTrace-Report-${year}-${String(month).padStart(2, "0")}.pdf`;
    const res = await dialog.showSaveDialog(mainWindow, {
      title: isYear ? `Save ${year} Annual PDF Report` : "Save Monthly PDF Report",
      defaultPath: defaultName,
      filters: [{ name: "PDF Document", extensions: ["pdf"] }],
    });
    if (res.canceled || !res.filePath) return null;

    const payload = db.buildStatePayload();
    const html = buildExecutiveReportHtml(payload, scope, year, month);
    const pdfWin = new BrowserWindow({
      show: false,
      width: 900,
      height: 1100,
      webPreferences: { offscreen: true },
    });
    try {
      await pdfWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      const pdfBuf = await pdfWin.webContents.printToPDF({
        printBackground: true,
        pageSize: "A4",
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
      });
      fs.writeFileSync(res.filePath, pdfBuf);
    } finally {
      if (!pdfWin.isDestroyed()) pdfWin.close();
    }
    await shell.openPath(res.filePath);
    return res.filePath;
  });

  // ---- Phone-First LAN QR Pairing & Sync (Zovio-style Windows Companion Gate) ----
  ipcMain.handle("lan_get_pair_info", async () => {
    if (!lanServer) throw new Error("LAN Pairing Server not initialized.");
    return lanServer.start();
  });

  ipcMain.handle("lan_rotate_pair_info", async () => {
    if (!lanServer) throw new Error("LAN Pairing Server not initialized.");
    await lanServer.start();
    return lanServer.rotatePairingSession();
  });

  ipcMain.handle("lan_unlink_phone", async () => {
    db.setPref("linked_phone_id", "");
    db.setPref("linked_phone_name", "");
    db.setPref("linked_phone_token", "");
    db.setPref("linked_phone_at", "");
    db.setPref("linked_phone_last_sync", "");
    if (lanServer) lanServer.rotatePairingSession();
    const nextState = db.buildStatePayload();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("phone_link_changed", nextState);
    }
    return nextState;
  });
}

// ---- Feature #5: Native Windows Reminders & Category Budget Alerts ----
function notifyUser(title, body) {
  try {
    if (!db || db.getPref("notifications_enabled") === "0") return;
    if (!Notification.isSupported()) return;
    const n = new Notification({
      title,
      body,
      icon: path.join(__dirname, "icons", "icon.png"),
    });
    n.show();
  } catch {
    // ignore notification errors on unsupported configs
  }
}

function checkCategoryCapNotification(expense) {
  try {
    const cat = db.getCategories().find((c) => c.id === expense.category_id);
    if (!cat || !cat.monthly_limit || cat.monthly_limit <= 0) return;
    const cur = currentMonthKey();
    const start = cur.year * 10000 + cur.month * 100 + 1;
    const end = cur.year * 10000 + cur.month * 100 + 31;
    const spent = db
      .getExpenses()
      .filter((e) => e.category_id === cat.id && e.amount < 0 && e.date >= start && e.date <= end)
      .reduce((a, e) => a + -e.amount, 0);
    const pct = Math.round((spent / cat.monthly_limit) * 100);
    const sym = db.getPref("currency") || "₹";
    if (pct >= 100) {
      notifyUser(
        `SpendTrace Budget Exceeded: ${cat.name}`,
        `You've reached ${pct}% (${sym}${(spent / 100).toFixed(2)} of ${sym}${(cat.monthly_limit / 100).toFixed(2)}) this month.`
      );
    } else if (pct >= 80) {
      notifyUser(
        `SpendTrace Budget Alert: ${cat.name}`,
        `You've used ${pct}% of your ${cat.name} monthly cap.`
      );
    }
  } catch {
    // ignore
  }
}

function checkDueBillsAndInvoices() {
  try {
    if (!db || db.getPref("notifications_enabled") === "0") return;
    const today = new Date();
    const todayDay = today.getDate();
    const ym = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
    const sym = db.getPref("currency") || "₹";

    const dueBills = db.getSubscriptions().filter((s) => {
      if (!s.active) return false;
      if (Array.isArray(s.paid_months) && s.paid_months.includes(ym)) return false;
      const diff = s.billing_day - todayDay;
      return diff >= 0 && diff <= 2;
    });

    if (dueBills.length > 0) {
      const names = dueBills
        .slice(0, 3)
        .map((b) => `${b.name} (${sym}${(b.amount / 100).toFixed(0)})`)
        .join(", ");
      notifyUser(
        `SpendTrace Bill Reminder (${dueBills.length} due soon)`,
        `Upcoming within 2 days: ${names}`
      );
    }

    const todayInt = todayIntDate();
    const dueInvoices = db.getInvoices().filter((inv) => {
      if (inv.status === "Paid") return false;
      return inv.due_date >= todayInt && inv.due_date <= todayInt + 2;
    });
    if (dueInvoices.length > 0) {
      notifyUser(
        `SpendTrace Invoice Due Soon`,
        `${dueInvoices.length} unpaid invoice(s) due within 2 days (${dueInvoices[0].client_name}).`
      );
    }
  } catch {
    // ignore
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    title: `SpendTrace v${APP_DISPLAY_VERSION}`,
    width: 1240,
    height: 760,
    minWidth: 960,
    minHeight: 620,
    center: true,
    autoHideMenuBar: true,
    backgroundColor: "#050507",
    icon: path.join(__dirname, "icons", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  if (process.env.ELECTRON_DEV_URL) {
    mainWindow.loadURL(process.env.ELECTRON_DEV_URL);
  } else {
    mainWindow.loadURL("app://spendtrace/");
  }
}

app.whenReady().then(() => {
  db = new SpendTraceDb(defaultDbPath());
  if (db.isEmpty()) {
    db.seedCleanDefaults();
  }
  db.syncAllPurchasedCollectionItems();
  db.processAutoPaySubscriptions();
  if (!db.getPref("gemini_api_key")) {
    db.setPref("gemini_api_key", DEFAULT_GEMINI_KEY);
  }

  registerProtocol();
  registerIpc();

  lanServer = new LanSyncServer(
    db,
    (nextState) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("phone_link_changed", nextState);
      }
    },
    () => getPublisherConfig().geminiApiKey || db.getPref("gemini_api_key") || ""
  );
  lanServer.start().catch(() => {});

  createWindow();

  // Defer background backup & bill reminder checks after boot so startup stays instant
  setTimeout(() => {
    checkDueBillsAndInvoices();
    performScheduledBackup(false).catch(() => {});
  }, 4500);
  setInterval(() => {
    performScheduledBackup(false).catch(() => {});
  }, 60 * 60 * 1000);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
