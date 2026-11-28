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

module.exports = { exportExpensesCsv, importExpensesCsv };
