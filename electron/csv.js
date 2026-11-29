const fs = require("node:fs");
const crypto = require("node:crypto");

function csvEscape(v) {
  const s = String(v ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function fmtIso(intDate) {
  const y = Math.floor(intDate / 10000);
  const m = Math.floor((intDate / 100) % 100);
  const d = intDate % 100;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function exportExpensesCsv(filePath, expenses, categories) {
  const catNames = new Map(categories.map((c) => [c.id, c.name]));
  const lines = ["Date,Title,Category,Amount,TaxDeductible,Notes"];
  for (const e of expenses) {
    lines.push(
      [
        fmtIso(e.date),
        e.title,
        catNames.get(e.category_id) || "Other",
        (e.amount / 100).toFixed(2),
        e.tax_deductible ? "Yes" : "No",
        e.notes || "",
      ]
        .map(csvEscape)
        .join(",")
    );
  }
  fs.writeFileSync(filePath, lines.join("\r\n"), "utf8");
}

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseDateFlexible(raw) {
  const s = String(raw || "").trim();
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (iso) return Number(iso[1]) * 10000 + Number(iso[2]) * 100 + Number(iso[3]);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (us) return Number(us[3]) * 10000 + Number(us[1]) * 100 + Number(us[2]);
  const d = new Date();
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

function importExpensesCsv(filePath, categories) {
  const content = fs.readFileSync(filePath, "utf8");
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) throw new Error("CSV file has no data rows.");

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const findCol = (names) => headers.findIndex((h) => names.some((n) => h.includes(n)));

  const iDate = findCol(["date"]);
  const iTitle = findCol(["title", "description", "merchant", "payee", "name"]);
  const iAmount = findCol(["amount", "price", "value", "total"]);
  const iCat = findCol(["category"]);
  const iNotes = findCol(["note", "memo"]);
  const iTax = findCol(["tax", "deduct", "business"]);

  if (iAmount < 0) throw new Error("CSV must have an Amount column.");

  const defaultCat =
    categories.find((c) => c.name !== "Income")?.id || categories[0]?.id || "";
  const imported = [];

  for (let r = 1; r < lines.length; r++) {
    const cols = parseCsvLine(lines[r]);
    const rawAmt = String(cols[iAmount] || "").replace(/[$€£₹¥,\s]/g, "");
    const num = Number(rawAmt);
    if (!Number.isFinite(num) || num === 0) continue;

    const cents = Math.round(num * 100);
    const title = (iTitle >= 0 ? cols[iTitle] : "") || "Imported Transaction";
    const date = iDate >= 0 ? parseDateFlexible(cols[iDate]) : parseDateFlexible("");
    const catName = iCat >= 0 ? (cols[iCat] || "").toLowerCase() : "";
    const matchedCat = categories.find(
      (c) => c.name.toLowerCase() === catName || (catName && c.name.toLowerCase().includes(catName))
    );
    const notes = iNotes >= 0 ? cols[iNotes] || "" : "";
    const taxStr = iTax >= 0 ? (cols[iTax] || "").toLowerCase() : "";
    const tax = ["yes", "true", "1", "y"].includes(taxStr);

    imported.push({
      id: crypto.randomUUID(),
      title,
      category_id: matchedCat ? matchedCat.id : defaultCat,
      amount: cents,
      date,
      notes,
      linked_item_id: null,
      tax_deductible: tax,
    });
  }

  return imported;
}

const MONTH_ABBR = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function parseDateSmart(raw) {
  const s = String(raw || "").trim();
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (iso) return Number(iso[1]) * 10000 + Number(iso[2]) * 100 + Number(iso[3]);
  // DD-MMM-YYYY or DD MMM YYYY (Indian bank statements like 14-Nov-2026)
  const monName = /^(\d{1,2})[-\s/]([A-Za-z]{3})[a-z]*[-\s/](\d{2,4})/.exec(s);
  if (monName) {
    const m = MONTH_ABBR[monName[2].toLowerCase()];
    if (m) {
      let y = Number(monName[3]);
      if (y < 100) y += 2000;
      return y * 10000 + m * 100 + Number(monName[1]);
    }
  }
  // DD/MM/YYYY or MM/DD/YYYY (prefer DD/MM if first part > 12 or Indian bank style)
  const slash = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/.exec(s);
  if (slash) {
    let p1 = Number(slash[1]);
    let p2 = Number(slash[2]);
    let y = Number(slash[3]);
    if (y < 100) y += 2000;
    let d = p1;
    let m = p2;
    if (p2 > 12 && p1 <= 12) {
      m = p1;
      d = p2;
    }
    return y * 10000 + m * 100 + d;
  }
  const d = new Date();
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

function parseMoneyNumber(raw) {
  const s = String(raw || "").trim();
  if (!s) return 0;
  const isParenNeg = /^\(.*\)$/.test(s);
  const cleaned = s.replace(/[^0-9.\-]/g, "");
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return 0;
  return isParenNeg ? -Math.abs(n) : n;
}

/**
 * Smart Bank / UPI / PayPal / Stripe CSV Statement Parser:
 * - Skips bank metadata header rows automatically
 * - Handles split Debit/Withdrawal & Credit/Deposit columns OR signed Amount columns
 * - Flags duplicates against existing ledger entries
 */
function parseSmartBankCsv(filePath, categories, existingExpenses = [], defaultSide = "debits") {
  const content = fs.readFileSync(filePath, "utf8");
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) throw new Error("CSV file has no data rows.");

  let headerRowIdx = 0;
  let headers = [];
  for (let i = 0; i < Math.min(20, lines.length); i++) {
    const cols = parseCsvLine(lines[i]).map((h) => h.toLowerCase());
    const hasDate = cols.some((h) => h.includes("date"));
    const hasAmt = cols.some(
      (h) =>
        h.includes("amount") ||
        h.includes("price") ||
        h.includes("cost") ||
        h.includes("debit") ||
        h.includes("withdrawal") ||
        h.includes("credit") ||
        h.includes("deposit") ||
        h.includes("value")
    );
    if ((hasDate && hasAmt) || hasAmt) {
      headerRowIdx = i;
      headers = cols;
      break;
    }
  }
  if (headers.length === 0) {
    headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  }

  const findCol = (names) => headers.findIndex((h) => names.some((n) => h.includes(n)));

  const iDate = findCol(["date", "txn date", "value date", "posted", "month"]);
  const iTitle = findCol(["narration", "description", "particular", "title", "game", "item", "merchant", "payee", "name", "details"]);
  const iAmount = findCol(["amount", "price", "cost", "value", "total", "net"]);
  const iDebit = findCol(["debit", "withdrawal", "dr", "paid out"]);
  const iCredit = findCol(["credit", "deposit", "cr", "paid in"]);
  const iType = findCol(["type", "dr/cr", "cr/dr"]);
  const iCat = findCol(["category"]);
  const iNotes = findCol(["note", "memo", "ref", "chq", "utr", "platform", "vendor"]);

  if (iAmount < 0 && iDebit < 0 && iCredit < 0) {
    throw new Error("Could not find an Amount, Price, Debit, or Credit column in this CSV.");
  }

  const defaultCat =
    categories.find((c) => c.name.toLowerCase() !== "income")?.id || categories[0]?.id || "";
  const incomeCat =
    categories.find((c) => c.name.toLowerCase() === "income")?.id || defaultCat;

  const existingKeys = new Set(
    (existingExpenses || []).map((e) => `${e.date}|${Math.abs(e.amount)}|${String(e.title || "").trim().toLowerCase()}`)
  );

  const rows = [];
  for (let r = headerRowIdx + 1; r < lines.length; r++) {
    const cols = parseCsvLine(lines[r]);
    let cents = 0;

    if (iDebit >= 0 || iCredit >= 0) {
      const deb = iDebit >= 0 ? Math.abs(parseMoneyNumber(cols[iDebit])) : 0;
      const cred = iCredit >= 0 ? Math.abs(parseMoneyNumber(cols[iCredit])) : 0;
      if (deb > 0) cents = -Math.round(deb * 100);
      else if (cred > 0) cents = Math.round(cred * 100);
    }
    if (cents === 0 && iAmount >= 0) {
      const rawAmtStr = String(cols[iAmount] || "").trim();
      let num = parseMoneyNumber(rawAmtStr);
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
          if (rawAmtStr.startsWith("-")) {
            num = -Math.abs(num);
          } else if (rawAmtStr.startsWith("+")) {
            num = Math.abs(num);
          } else {
            // Plain unsigned positive numbers (e.g. "1799") follow the active ledger side (default Debit!)
            num = defaultSide === "credits" ? Math.abs(num) : -Math.abs(num);
          }
        }
        cents = Math.round(num * 100);
      }
    }
    if (cents === 0) continue;

    const rawTitle = (iTitle >= 0 ? cols[iTitle] : "") || "Imported Transaction";
    const cleanTitle = rawTitle.replace(/\s+/g, " ").trim().slice(0, 90);
    const date = iDate >= 0 ? parseDateSmart(cols[iDate]) : parseDateSmart("");
    const catName = iCat >= 0 ? String(cols[iCat] || "").toLowerCase() : "";
    const matchedCat = categories.find(
      (c) => c.name.toLowerCase() === catName || (catName && c.name.toLowerCase().includes(catName))
    );
    const notes = iNotes >= 0 ? String(cols[iNotes] || "").trim().slice(0, 120) : "";
    const isDuplicate = existingKeys.has(`${date}|${Math.abs(cents)}|${cleanTitle.toLowerCase()}`);

    rows.push({
      id: crypto.randomUUID(),
      title: cleanTitle,
      category_id: matchedCat ? matchedCat.id : cents > 0 ? incomeCat : defaultCat,
      amount: cents,
      date,
      notes,
      tax_deductible: false,
      isDuplicate,
    });
  }

  return rows;
}

module.exports = { exportExpensesCsv, importExpensesCsv, parseSmartBankCsv };
