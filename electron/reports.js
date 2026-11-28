const MONTHS_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtMoney(cents, currency) {
  const neg = cents < 0;
  const abs = Math.abs(cents) / 100;
  const numStr =
    currency === "₹"
      ? abs.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${neg ? "-" : ""}${currency}${numStr}`;
}

function fmtDate(intDate) {
  const y = Math.floor(intDate / 10000);
  const m = Math.floor((intDate / 100) % 100);
  const d = intDate % 100;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Generates an executive-grade, print-ready Monthly or Annual Financial Summary HTML document
 * designed to be rendered natively to PDF via Electron's printToPDF().
 */
function buildExecutiveReportHtml(state, scope, year, month) {
  const isYear = scope === "year";
  const start = isYear ? year * 10000 + 101 : year * 10000 + month * 100 + 1;
  const days = new Date(year, month, 0).getDate();
  const end = isYear ? year * 10000 + 1231 : year * 10000 + month * 100 + days;
  const periodTitle = isYear
    ? `Annual Financial Report — ${year}`
    : `Monthly Financial Report — ${MONTHS_FULL[month - 1]} ${year}`;
  const cur = state.currency || "₹";

  const catMap = new Map((state.categories || []).map((c) => [c.id, c]));
  const filtered = (state.expenses || []).filter((e) => e.date >= start && e.date <= end);

  let totalSpent = 0;
  let totalIncome = 0;
  let totalDeductible = 0;
  const byCat = new Map();

  for (const e of filtered) {
    if (e.amount < 0) {
      const abs = -e.amount;
      totalSpent += abs;
      if (e.tax_deductible) totalDeductible += abs;
      const catName = catMap.get(e.category_id)?.name || "Other";
      byCat.set(catName, (byCat.get(catName) || 0) + abs);
    } else {
      totalIncome += e.amount;
    }
  }

  const netFlow = totalIncome - totalSpent;
  const savingsRate =
    totalIncome > 0 ? Math.max(-100, Math.round((netFlow / totalIncome) * 100)) : 0;

  const catRows = Array.from(byCat.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, amt]) => {
      const pct = totalSpent > 0 ? Math.round((amt / totalSpent) * 100) : 0;
      return `<tr>
        <td><strong>${esc(name)}</strong></td>
        <td style="width:45%"><div class="bar-bg"><div class="bar-fill" style="width:${pct}%"></div></div></td>
        <td class="right">${pct}%</td>
        <td class="right"><strong>${esc(fmtMoney(amt, cur))}</strong></td>
      </tr>`;
    })
    .join("");

  const openIous = (state.ious || []).filter((i) => !i.settled);
  const lentTotal = openIous
    .filter((i) => i.direction === "lent")
    .reduce((a, i) => a + Math.max(0, i.amount - i.paid_amount), 0);
  const borrowedTotal = openIous
    .filter((i) => i.direction === "borrowed")
    .reduce((a, i) => a + Math.max(0, i.amount - i.paid_amount), 0);

  const txRows = filtered
    .slice(0, 120)
    .map((e) => {
      const cat = catMap.get(e.category_id)?.name || "Other";
      const cls = e.amount >= 0 ? "pos" : "neg";
      return `<tr>
        <td>${esc(fmtDate(e.date))}</td>
        <td><strong>${esc(e.title)}</strong>${e.tax_deductible ? ' <span class="badge">Tax</span>' : ""}</td>
        <td>${esc(cat)}</td>
        <td class="right ${cls}">${e.amount > 0 ? "+" : ""}${esc(fmtMoney(e.amount, cur))}</td>
      </tr>`;
    })
    .join("");

  const bizName = state.business_profile?.name || state.auth_user?.name || "SpendTrace Workspace";
  const bizEmail = state.business_profile?.email || state.auth_user?.email || "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${esc(periodTitle)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
    color: #0f172a; background: #ffffff; margin: 0; padding: 0; font-size: 12px; line-height: 1.5;
  }
  .header {
    display: flex; justify-content: space-between; align-items: flex-start;
    padding-bottom: 16px; border-bottom: 2px solid #0f172a; margin-bottom: 20px;
  }
  .brand { font-size: 20px; font-weight: 800; letter-spacing: -0.03em; color: #090a0d; }
  .sub { font-size: 11px; color: #64748b; margin-top: 2px; }
  .period { text-align: right; }
  .period h1 { margin: 0; font-size: 16px; font-weight: 700; color: #090a0d; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 22px; }
  .kpi {
    border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; background: #f8fafc;
  }
  .kpi-lbl { font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 600; }
  .kpi-val { font-size: 16px; font-weight: 800; margin-top: 4px; color: #090a0d; }
  .pos { color: #0d9488; font-weight: 700; }
  .neg { color: #0f172a; font-weight: 600; }
  .section-title {
    font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em;
    color: #475569; margin: 20px 0 10px; border-bottom: 1px solid #e2e8f0; padding-bottom: 5px;
  }
  table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
  th, td { padding: 7px 8px; text-align: left; border-bottom: 1px solid #f1f5f9; }
  th { font-size: 10px; text-transform: uppercase; color: #64748b; background: #f8fafc; }
  .right { text-align: right; }
  .bar-bg { height: 7px; background: #e2e8f0; border-radius: 99px; overflow: hidden; }
  .bar-fill { height: 100%; background: linear-gradient(90deg, #6366f1, #a855f7); border-radius: 99px; }
  .badge {
    display: inline-block; padding: 1px 5px; font-size: 9px; font-weight: 700;
    border-radius: 4px; background: #fef3c7; color: #b45309; margin-left: 4px;
  }
  .meta-row {
    display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 18px;
  }
  .footer {
    margin-top: 24px; padding-top: 10px; border-top: 1px solid #e2e8f0;
    display: flex; justify-content: space-between; font-size: 10px; color: #94a3b8;
  }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">SpendTrace</div>
      <div class="sub">${esc(bizName)}${bizEmail ? ` &bull; ${esc(bizEmail)}` : ""}</div>
    </div>
    <div class="period">
      <h1>${esc(periodTitle)}</h1>
      <div class="sub">Generated ${esc(new Date().toLocaleDateString())} &bull; ${filtered.length} transactions</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi">
      <div class="kpi-lbl">Total Income</div>
      <div class="kpi-val pos">${esc(fmtMoney(totalIncome, cur))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-lbl">Total Spent</div>
      <div class="kpi-val">${esc(fmtMoney(totalSpent, cur))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-lbl">Net Cash Flow</div>
      <div class="kpi-val ${netFlow >= 0 ? "pos" : ""}">${esc(fmtMoney(netFlow, cur))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-lbl">Savings Rate</div>
      <div class="kpi-val">${savingsRate}%</div>
    </div>
  </div>

  <div class="meta-row">
    <div class="kpi">
      <div class="kpi-lbl">Tax-Deductible Expenses</div>
      <div class="kpi-val">${esc(fmtMoney(totalDeductible, cur))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-lbl">People Owe You (Open IOUs)</div>
      <div class="kpi-val pos">${esc(fmtMoney(lentTotal, cur))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-lbl">You Owe (Open IOUs)</div>
      <div class="kpi-val">${esc(fmtMoney(borrowedTotal, cur))}</div>
    </div>
  </div>

  <div class="section-title">Category Breakdown</div>
  ${
    catRows
      ? `<table><thead><tr><th>Category</th><th>Share</th><th class="right">%</th><th class="right">Amount</th></tr></thead><tbody>${catRows}</tbody></table>`
      : `<p style="color:#64748b">No expenses recorded in this period.</p>`
  }

  <div class="section-title">Transaction Ledger${filtered.length > 120 ? " (Latest 120)" : ""}</div>
  ${
    txRows
      ? `<table><thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="right">Amount</th></tr></thead><tbody>${txRows}</tbody></table>`
      : `<p style="color:#64748b">No transactions recorded in this period.</p>`
  }

  <div class="footer">
    <span>SpendTrace v${esc(state.app_version || "0.00.12")} &bull; Local-First Finance Suite</span>
    <span>Confidential Financial Summary</span>
  </div>
</body>
</html>`;
}

module.exports = { buildExecutiveReportHtml };
