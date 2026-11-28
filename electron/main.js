const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const crypto = require("node:crypto");
const { app, BrowserWindow, ipcMain, dialog, protocol, shell } = require("electron");
const {
  SpendTraceDb,
  APP_DISPLAY_VERSION,
  DEFAULT_GEMINI_KEY,
  defaultDbPath,
  defaultBackupDir,
  detectGoogleDriveFolder,
  detectCloudDrives,
  getPublisherGoogleOAuth,
  detectLocationCurrency,
  todayIntDate,
  currentMonthKey,
} = require("./db");
const {
  aiChat,
  aiInsights,
  aiMagicParse,
  aiGenerateCollectionStatuses,
} = require("./ai");
const { exportExpensesCsv, importExpensesCsv } = require("./csv");
const {
  connectGoogleDrive,
  getValidAccessToken,
  uploadBackupToDriveFolder,
  parseGoogleOAuthJson,
} = require("./gdrive");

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
  const outDir = path.join(__dirname, "..", "out");
  protocol.handle("app", (request) => {
    const url = new URL(request.url);
    let relPath = decodeURIComponent(url.pathname);
    if (relPath === "/" || relPath === "") relPath = "/index.html";
    let filePath = path.join(outDir, relPath);

    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }
    if (!fs.existsSync(filePath)) {
      filePath = path.join(outDir, "index.html");
    }

    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || "application/octet-stream";
    const data = fs.readFileSync(filePath);
    return new Response(data, {
      status: 200,
      headers: { "Content-Type": mime },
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

  const detectedDrives = detectCloudDrives();
  const targetDir =
    db.getPref("auto_backup_dir") ||
    detectedDrives[0]?.backup_path ||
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
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_expense", (_e, { id }) => {
    db.deleteExpense(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("upsert_category", (_e, { category }) => {
    db.upsertCategory(category);
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_category", (_e, { id }) => {
    db.deleteCategory(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("upsert_collection", (_e, { collection }) => {
    db.upsertCollection(collection);
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_collection", (_e, { id }) => {
    db.deleteCollection(id);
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
    return db.buildStatePayload();
  });

  ipcMain.handle("upsert_subscription", (_e, { subscription }) => {
    db.upsertSubscription(subscription);
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_subscription", (_e, { id }) => {
    db.deleteSubscription(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("upsert_account", (_e, { account }) => {
    db.upsertAccount(account);
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_account", (_e, { id }) => {
    db.deleteAccount(id);
    return db.buildStatePayload();
  });

  ipcMain.handle("upsert_invoice", (_e, { invoice }) => {
    db.upsertInvoice(invoice);
    return db.buildStatePayload();
  });

  ipcMain.handle("delete_invoice", (_e, { id }) => {
    db.deleteInvoice(id);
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
    const currency = db.getPref("currency") || "$";
    const res = await dialog.showSaveDialog(mainWindow, {
      defaultPath: `Invoice-${inv.invoice_number}.html`,
      filters: [{ name: "Printable Invoice (HTML)", extensions: ["html"] }],
    });
    if (res.canceled || !res.filePath) return false;
    const amt = `${currency}${(Math.abs(inv.amount) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Invoice ${inv.invoice_number}</title>
<style>
  body{font-family:-apple-system,Segoe UI,Inter,sans-serif;max-width:740px;margin:48px auto;padding:40px;color:#0f172a;background:#fff;border:1px solid #e2e8f0;border-radius:14px}
  .top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:24px}
  .brand{font-size:24px;font-weight:800;letter-spacing:-0.03em}
  .badge{display:inline-block;padding:4px 12px;border-radius:999px;font-size:12px;font-weight:700;background:#f1f5f9;color:#0f172a;border:1px solid #cbd5e1}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:28px 0}
  .label{font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#64748b;margin-bottom:4px}
  .val{font-size:15px;font-weight:600}
  table{width:100%;border-collapse:collapse;margin-top:24px}
  th,td{padding:14px 12px;text-align:left;border-bottom:1px solid #e2e8f0}
  th{font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#64748b;background:#f8fafc}
  .total{text-align:right;margin-top:24px;font-size:24px;font-weight:800}
  .foot{margin-top:40px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:16px}
</style></head><body>
  <div class="top">
    <div><div class="brand">SpendTrace</div><div style="color:#64748b;font-size:13px;margin-top:4px">Official Statement / Invoice</div></div>
    <div style="text-align:right"><div style="font-size:20px;font-weight:700">${inv.invoice_number}</div><div class="badge" style="margin-top:6px">${inv.status}</div></div>
  </div>
  <div class="grid">
    <div><div class="label">Billed To</div><div class="val">${inv.client_name}</div></div>
    <div style="text-align:right"><div class="label">Due Date</div><div class="val">${fmtIso(inv.due_date)}</div></div>
  </div>
  <table>
    <thead><tr><th>Description / Project</th><th style="text-align:right">Amount</th></tr></thead>
    <tbody><tr><td><strong>${inv.project || "Professional Services"}</strong><div style="color:#64748b;font-size:13px;margin-top:4px">${inv.notes || ""}</div></td><td style="text-align:right;font-weight:700">${amt}</td></tr></tbody>
  </table>
  <div class="total">Total Due: ${amt}</div>
  <div class="foot">Generated by SpendTrace v${APP_DISPLAY_VERSION} • Open in any browser and press Ctrl+P to save as PDF.</div>
</body></html>`;
    fs.writeFileSync(res.filePath, html, "utf8");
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

  // In-App GitHub Release Updater (v0.00.1 -> latest)
  ipcMain.handle("check_for_updates", async (_e, { repo }) => {
    const targetRepo = (repo || db.getPref("update_repo") || "").trim();
    if (!targetRepo || !targetRepo.includes("/")) {
      return {
        currentVersion: APP_DISPLAY_VERSION,
        latestVersion: APP_DISPLAY_VERSION,
        updateAvailable: false,
        releaseNotes: "Set your GitHub repo (owner/SpentTrace) in Settings to check for new releases.",
        downloadUrl: null,
        htmlUrl: null,
      };
    }
    const resp = await fetch(`https://api.github.com/repos/${targetRepo}/releases/latest`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "SpendTrace-Updater",
      },
    });
    if (resp.status === 404) {
      return {
        currentVersion: APP_DISPLAY_VERSION,
        latestVersion: APP_DISPLAY_VERSION,
        updateAvailable: false,
        releaseNotes: "You are on the latest version (v" + APP_DISPLAY_VERSION + ").",
        downloadUrl: null,
        htmlUrl: `https://github.com/${targetRepo}/releases`,
      };
    }
    if (!resp.ok) {
      throw new Error(`GitHub Release check failed (HTTP ${resp.status})`);
    }
    const data = await resp.json();
    const latestTag = String(data.tag_name || APP_DISPLAY_VERSION).replace(/^v/i, "");
    const exeAsset = (data.assets || []).find(
      (a) =>
        typeof a.name === "string" &&
        a.name.toLowerCase().endsWith(".exe") &&
        a.browser_download_url
    );
    const updateAvailable = compareSemver(latestTag, APP_DISPLAY_VERSION) > 0;
    return {
      currentVersion: APP_DISPLAY_VERSION,
      latestVersion: latestTag,
      updateAvailable,
      releaseNotes: String(data.body || "New SpendTrace update available.").slice(0, 400),
      downloadUrl: exeAsset ? exeAsset.browser_download_url : null,
      htmlUrl: data.html_url || `https://github.com/${targetRepo}/releases`,
    };
  });

  ipcMain.handle("download_and_install_update", async (_e, { downloadUrl, fileName }) => {
    if (!downloadUrl) throw new Error("No installer download URL available.");
    const resp = await fetch(downloadUrl, {
      headers: { "User-Agent": "SpendTrace-Updater" },
    });
    if (!resp.ok) throw new Error(`Download failed (HTTP ${resp.status})`);
    const buf = Buffer.from(await resp.arrayBuffer());
    const safeName = (fileName || "SpendTrace-Setup-Update.exe").replace(/[^a-zA-Z0-9._-]/g, "_");
    const dest = path.join(os.tmpdir(), safeName);
    fs.writeFileSync(dest, buf);
    await shell.openPath(dest);
    return { path: dest };
  });

  ipcMain.handle("open_external_url", async (_e, { url }) => {
    if (typeof url === "string" && (url.startsWith("https://") || url.startsWith("http://"))) {
      await shell.openExternal(url);
    }
  });

  // AI Handlers
  ipcMain.handle("ai_chat", async (_e, { year, month, question }) => {
    const payload = db.buildStatePayload();
    return aiChat(payload, year, month, question);
  });

  ipcMain.handle("ai_insights", async (_e, { year, month }) => {
    const payload = db.buildStatePayload();
    return aiInsights(payload, year, month);
  });

  ipcMain.handle("ai_magic_log", async (_e, { year, month, sentence }) => {
    const payload = db.buildStatePayload();
    const drafts = await aiMagicParse(payload.gemini_api_key, sentence, payload.categories);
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
    const key = db.getPref("gemini_api_key") || DEFAULT_GEMINI_KEY;
    return aiGenerateCollectionStatuses(key, name, sector, description);
  });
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
  if (!db.getPref("gemini_api_key")) {
    db.setPref("gemini_api_key", DEFAULT_GEMINI_KEY);
  }

  registerProtocol();
  registerIpc();
  createWindow();

  // Run scheduled auto-backup check on startup and every hour
  performScheduledBackup(false).catch(() => {});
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
