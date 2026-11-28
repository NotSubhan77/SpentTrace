const MODELS = [
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
  "gemini-flash-latest",
];

const MONTHS_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function fmtMoney(cents, currency) {
  const neg = cents < 0;
  const abs = (Math.abs(cents) / 100).toFixed(2);
  return `${neg ? "-" : ""}${currency}${abs}`;
}

async function callGemini(apiKey, systemPrompt, userPrompt) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error("No Gemini API key configured. Add it in Settings.");
  }
  const body = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: "user", parts: [{ text: userPrompt }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 900 },
  };

  let lastErr = "SpendTrace AI request failed";
  for (const model of MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const resp = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey.trim(),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (resp.ok) {
        const json = await resp.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return String(text).trim();
        lastErr = "Empty AI response";
      } else {
        const raw = await resp.text();
        let msg = raw.slice(0, 140);
        try {
          const parsed = JSON.parse(raw);
          if (parsed?.error?.message) msg = parsed.error.message.slice(0, 160);
        } catch {
          // ignore
        }
        lastErr = `AI HTTP ${resp.status} (${model}): ${msg}`;
        if ([404, 429, 500, 503].includes(resp.status)) continue;
        throw new Error(lastErr);
      }
    } catch (err) {
      clearTimeout(timer);
      if (err.name === "AbortError") {
        lastErr = `Request timed out (${model})`;
        continue;
      }
      if (String(err.message).startsWith("AI HTTP")) throw err;
      throw new Error(`Network error: ${err.message}`);
    }
  }
  throw new Error(lastErr);
}

function extractJson(raw, openChar, closeChar) {
  const s = raw.trim();
  const start = s.indexOf(openChar);
  const end = s.lastIndexOf(closeChar);
  return start >= 0 && end >= start ? s.slice(start, end + 1) : s;
}

function buildFinancialContext(payload, year, month) {
  const ym = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
  const days = new Date(year, month, 0).getDate();
  const start = year * 10000 + month * 100 + 1;
  const end = year * 10000 + month * 100 + days;
  const cur = payload.currency;

  const budget = payload.monthly_budgets[ym] ?? payload.default_monthly_budget;
  let spent = 0;
  let income = 0;
  for (const e of payload.expenses) {
    if (e.date >= start && e.date <= end) {
      if (e.amount < 0) spent += -e.amount;
      else income += e.amount;
    }
  }

  let out = `Month: ${MONTHS_FULL[month - 1]} ${year} | Currency: ${cur}\n`;
  out += `Monthly Budget: ${fmtMoney(budget, cur)} | Debits (Spent): ${fmtMoney(spent, cur)} | Remaining: ${fmtMoney(budget - spent, cur)} | Credits (Income): ${fmtMoney(income, cur)}\n`;

  out += `\nSpending by Category this month:\n`;
  for (const c of payload.categories) {
    const sum = payload.expenses
      .filter((e) => e.date >= start && e.date <= end && e.category_id === c.id && e.amount < 0)
      .reduce((a, e) => a + -e.amount, 0);
    if (sum > 0) {
      const lim = c.monthly_limit ? ` (limit ${fmtMoney(c.monthly_limit, cur)})` : "";
      out += `- ${c.name}: ${fmtMoney(sum, cur)}${lim}\n`;
    }
  }

  const yStart = year * 10000 + 101;
  const yEnd = year * 10000 + 1231;
  const ytdSpent = payload.expenses
    .filter((e) => e.date >= yStart && e.date <= yEnd && e.amount < 0)
    .reduce((a, e) => a + -e.amount, 0);
  const ytdIncome = payload.expenses
    .filter((e) => e.date >= yStart && e.date <= yEnd && e.amount > 0)
    .reduce((a, e) => a + e.amount, 0);
  out += `\nYear-to-Date (${year}) Summary: Total Debits = ${fmtMoney(ytdSpent, cur)}, Total Credits = ${fmtMoney(ytdIncome, cur)}\n`;
  for (const c of payload.categories) {
    const sum = payload.expenses
      .filter((e) => e.date >= yStart && e.date <= yEnd && e.category_id === c.id && e.amount < 0)
      .reduce((a, e) => a + -e.amount, 0);
    if (sum > 0) {
      out += `- ${c.name} (${year} YTD): ${fmtMoney(sum, cur)}\n`;
    }
  }

  const taxSum = payload.expenses
    .filter((e) => e.tax_deductible && e.amount < 0)
    .reduce((a, e) => a + -e.amount, 0);
  if (taxSum > 0) {
    out += `\nTotal Tax-Deductible Expenses: ${fmtMoney(taxSum, cur)}\n`;
  }

  if (payload.invoices && payload.invoices.length > 0) {
    const unpaid = payload.invoices
      .filter((i) => i.status !== "Paid")
      .reduce((a, i) => a + i.amount, 0);
    out += `\nInvoices: ${payload.invoices.length} total, Unpaid Receivables = ${fmtMoney(unpaid, cur)}\n`;
  }

  if (payload.collections.length > 0) {
    out += `\nCollections:\n`;
    for (const col of payload.collections) {
      const bought = payload.collection_items
        .filter(
          (i) =>
            i.collection_id === col.id &&
            i.status === "Purchased" &&
            i.purchased_month === ym
        )
        .reduce((a, i) => a + i.price, 0);
      const wishlist = payload.collection_items
        .filter((i) => i.collection_id === col.id && i.status === "Wishlist")
        .map((i) => `${i.name} (${fmtMoney(i.price, cur)})`);
      out += `- ${col.name} [${col.sector}] (Monthly allowance ${fmtMoney(col.default_monthly_budget, cur)}, bought ${fmtMoney(bought, cur)}): Wishlist = [${wishlist.join(", ")}]\n`;
    }
  }

  if (payload.goals.length > 0) {
    out += `\nSavings Goals:\n`;
    for (const g of payload.goals) {
      out += `- ${g.name}: ${fmtMoney(g.saved_amount, cur)} / ${fmtMoney(g.target_amount, cur)}\n`;
    }
  }

  const activeSubs = payload.subscriptions
    .filter((s) => s.active)
    .reduce((a, s) => a + s.amount, 0);
  if (activeSubs > 0) {
    out += `\nActive Monthly Subscriptions Total: ${fmtMoney(activeSubs, cur)}\n`;
  }

  return out;
}

async function aiChat(payload, year, month, question) {
  const ctx = buildFinancialContext(payload, year, month);
  const sys =
    "You are SpendTrace AI, a sharp, practical finance advisor for individuals, freelancers, and businesses across all sectors. " +
    "Use real live numbers from context (including YTD totals, invoices, and collections). Keep replies concise under 180 words with clean bullet points.";
  return callGemini(
    payload.gemini_api_key,
    sys,
    `LIVE FINANCIAL DATA:\n${ctx}\n\nUSER QUESTION:\n${question}`
  );
}

async function aiInsights(payload, year, month) {
  const ctx = buildFinancialContext(payload, year, month);
  const sys =
    "You are SpendTrace AI. Analyze the user's live budget, debits/credits, invoices, collections, goals, and subscriptions. " +
    "Return exactly 4 crisp bullet points covering: (1) budget pacing, (2) biggest spending pattern or saving tip, " +
    "(3) smart recommendation on what wishlist/planned collection item fits this month's budget, and (4) tax/goal/invoice insight. Keep under 150 words.";
  return callGemini(payload.gemini_api_key, sys, ctx);
}

async function aiMagicParse(apiKey, sentence, categories) {
  const cats = categories.map((c) => c.name).join(", ");
  const sys =
    "Extract all expenses (debits) or income (credits) items from the user's sentence and return ONLY a valid raw JSON array (no markdown fences). " +
    `Each object: {"title": string, "amount": number (positive), "is_income": boolean, "category": string (closest from [${cats}]), "notes": string, "tax_deductible": boolean, "project": string}.`;
  const raw = await callGemini(apiKey, sys, sentence);
  const items = JSON.parse(extractJson(raw, "[", "]"));
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Could not detect any transaction items in that text.");
  }
  return items;
}

/**
 * Generates tailored, practical status options for ANY collection type/sector!
 * Example: Game Library -> ["Wishlist", "Owned", "Purchased", "Gifted", "Refunded", "Pre-Ordered"]
 * Example: Medical Supplies -> ["Requisition", "On Hand", "Purchased", "Loaned", "Returned", "Expired"]
 * Example: Camera Studio Gear -> ["Planned", "Owned", "Purchased", "Rented", "Gifted", "Refunded"]
 */
async function aiGenerateCollectionStatuses(apiKey, name, sector, description) {
  const sys =
    "You design clean item status options for a personal/business Collection tracker. " +
    "Given a collection's name, sector, and description, return ONLY a valid raw JSON array of 5 to 6 concise 1-2 word status names (no markdown fences). " +
    'ALWAYS put the "to-buy/planned" status first (e.g. "Wishlist" or "To Procure" or "To Restock"), the "already have" status second (e.g. "Owned" or "In Stock"), include "Purchased", and include practical lifecycle statuses for that exact collection such as "Gifted", "Refunded", "Rented", "Borrowed", "Returned", "Pre-Ordered", "Sold", etc.';
  const prompt = `Collection Name: "${name}"\nSector: "${sector || "General"}"\nDescription: "${description || ""}"`;
  const raw = await callGemini(apiKey, sys, prompt);
  const arr = JSON.parse(extractJson(raw, "[", "]"));
  if (!Array.isArray(arr) || arr.length < 2) {
    throw new Error("Could not generate status options.");
  }
  const unique = [];
  for (const s of arr) {
    const clean = String(s || "").trim();
    if (clean && !unique.some((u) => u.toLowerCase() === clean.toLowerCase())) {
      unique.push(clean);
    }
  }
  if (!unique.some((u) => u.toLowerCase() === "purchased")) {
    unique.splice(2, 0, "Purchased");
  }
  return unique.slice(0, 7);
}

async function aiAnalyticsConclusion(state, year, month) {
  const ctx = buildFinancialContext(state, year, month);
  const sys =
    "You are SpendTrace AI Analytics Engine. Based strictly on the user's live financial snapshot, write a crisp executive Analytics Conclusion in markdown:\n" +
    "- Start with a 1-sentence **Overall Verdict** (use exact numbers & currency).\n" +
    "- Follow with 3 ultra-concise actionable bullet points covering spending pace, savings goals/recurring bills, and top optimization.\n" +
    "Keep the entire response under 110 words and never invent transactions.";
  return callGemini(
    state.gemini_api_key,
    sys,
    `${ctx}\n\nGenerate my ${MONTHS_FULL[month - 1]} ${year} Analytics Conclusion.`
  );
}

async function callGeminiMultimodal(apiKey, systemPrompt, parts) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error("No Gemini API key configured.");
  }
  const body = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: "user", parts }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 1000 },
  };

  let lastErr = "SpendTrace AI Vision request failed";
  for (const model of MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const resp = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey.trim(),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (resp.ok) {
        const json = await resp.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return String(text).trim();
        lastErr = "Empty AI Vision response";
      } else {
        const raw = await resp.text();
        let msg = raw.slice(0, 140);
        try {
          const parsed = JSON.parse(raw);
          if (parsed?.error?.message) msg = parsed.error.message.slice(0, 160);
        } catch {
          // ignore
        }
        lastErr = `AI Vision HTTP ${resp.status} (${model}): ${msg}`;
        if ([404, 429, 500, 503].includes(resp.status)) continue;
        throw new Error(lastErr);
      }
    } catch (err) {
      clearTimeout(timer);
      if (err.name === "AbortError") {
        lastErr = `Vision request timed out (${model})`;
        continue;
      }
      if (String(err.message).startsWith("AI Vision HTTP")) throw err;
      throw new Error(`Network error: ${err.message}`);
    }
  }
  throw new Error(lastErr);
}

/**
 * Extracts structured transaction fields from any receipt photo, UPI screenshot (GPay/PhonePe/Paytm), or PDF bill.
 */
async function aiScanReceipt(apiKey, base64Data, mimeType, categories) {
  const catList = categories.map((c) => c.name).join(", ");
  const today = new Date().toISOString().slice(0, 10);
  const sys =
    "You are SpendTrace Receipt & UPI Scanner. Inspect the uploaded receipt, invoice, or UPI payment screenshot and extract transaction details. " +
    `Return ONLY a raw valid JSON object (no markdown fences) with keys: ` +
    `{"title":"Store or merchant or sender/payee name","amount":123.45,"date":"YYYY-MM-DD","category":"exact name from [${catList}]","is_income":false,"tax_deductible":false,"currency_code":"INR or USD or EUR etc","notes":"short summary including GST/tax or UPI ref if visible"}. ` +
    `CRITICAL: Set "is_income": true and "category": "Income" if the screenshot/document shows money RECEIVED, CREDITED, incoming payment, refund, cashback, or salary (e.g. "Received from", "Credited to", "+₹", "Payment received"). Otherwise set "is_income": false. ` +
    `If date is missing, use "${today}". Amount must be a positive number.`;

  const cleanBase64 = String(base64Data || "").replace(/^data:[^;]+;base64,/, "");
  const raw = await callGeminiMultimodal(apiKey, sys, [
    { inlineData: { mimeType: mimeType || "image/png", data: cleanBase64 } },
    { text: "Extract the receipt/payment details as JSON." },
  ]);
  const parsed = JSON.parse(extractJson(raw, "{", "}"));
  return {
    title: String(parsed.title || "Scanned Receipt").trim(),
    amount: Math.abs(Number(parsed.amount || 0)) || 0,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.date || "")) ? String(parsed.date) : today,
    category: String(parsed.category || ""),
    is_income: Boolean(parsed.is_income),
    tax_deductible: Boolean(parsed.tax_deductible),
    currency_code: String(parsed.currency_code || "").toUpperCase().slice(0, 3),
    notes: String(parsed.notes || "Scanned via SpendTrace AI").trim(),
  };
}

/**
 * Auto-categorizes up to 60 bank/UPI CSV statement rows in a single batched Gemini call.
 */
async function aiCategorizeBatch(apiKey, rows, categories) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const catList = categories.map((c) => c.name).join(", ");
  const sample = rows.slice(0, 60).map((r, i) => ({
    i,
    title: String(r.title || "").slice(0, 80),
    dir: r.amount >= 0 ? "credit" : "debit",
    amt: (Math.abs(r.amount) / 100).toFixed(2),
  }));
  const sys =
    `You categorize bank & UPI statement rows for SpendTrace. Available categories: [${catList}]. ` +
    `Return ONLY a raw JSON array of objects [{"i":0,"category":"Exact Category Name","title":"Clean merchant name"}] matching each input index. No markdown fences.`;

  const raw = await callGemini(apiKey, sys, JSON.stringify(sample));
  const arr = JSON.parse(extractJson(raw, "[", "]"));
  return Array.isArray(arr) ? arr : [];
}

module.exports = {
  aiChat,
  aiInsights,
  aiMagicParse,
  aiGenerateCollectionStatuses,
  aiAnalyticsConclusion,
  aiScanReceipt,
  aiCategorizeBatch,
};
