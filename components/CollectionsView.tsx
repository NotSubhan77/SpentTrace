"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { GlassSelect } from "./GlassSelect";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from "recharts";
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  ShoppingBag,
  Undo2,
  Repeat2,
  FileSpreadsheet,
  FileText,
  Download,
  BarChart3,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  AppStatePayload,
  Collection,
  CollectionItem,
  MonthKey,
  MONTHS_SHORT,
  currentMonthKey,
  daysInMonth,
  formatIntDateIso,
  formatIntDatePretty,
  formatMoney,
  monthAsYm,
  parseIsoDate,
  parseMoneyInput,
  todayIntDate,
} from "@/lib/types";
import { api } from "@/lib/api";
import { SpendTracePulseSvg } from "./BrandLogos";

interface CollectionsViewProps {
  state: AppStatePayload;
  activeMonth: MonthKey;
  activeCollectionId: string | null;
  onSelectCollection: (id: string) => void;
  onNewCollection: () => void;
  onEditCollection: (c: Collection) => void;
  onDeleteCollection: (id: string) => Promise<void>;
  onEditAllowance: (c: Collection, current: number) => void;
  onAddItem: (item: CollectionItem) => Promise<void>;
  onEditItem: (item: CollectionItem) => void;
  onDeleteItem: (id: string) => Promise<void>;
  onBuyItem: (item: CollectionItem, col: Collection) => Promise<void>;
  onUndoBuy: (item: CollectionItem) => Promise<void>;
  onAiRefreshStatuses: (col: Collection) => Promise<void>;
  onError?: (msg: string) => void;
}

function splitCsvLineLocal(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (ch === "," && !inQ) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseFlexibleIntDate(raw: string, fallback: number): number {
  const s = String(raw || "").trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (m) return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(s);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    const day = a > 12 ? a : b > 12 ? b : a;
    const mon = a > 12 ? b : b > 12 ? a : b;
    return y * 10000 + Math.min(12, Math.max(1, mon)) * 100 + Math.min(31, Math.max(1, day));
  }
  m = /^(\d{4})[-/](\d{1,2})$/.exec(s);
  if (m) return Number(m[1]) * 10000 + Number(m[2]) * 100 + 15;
  return fallback;
}

function intDateToYm(d: number): string {
  const y = Math.floor(d / 10000);
  const m = Math.floor((d % 10000) / 100);
  return `${y}-${String(Math.max(1, Math.min(12, m))).padStart(2, "0")}`;
}

function formatYmLabel(ym: string): string {
  const [y, m] = ym.split("-");
  const idx = Number(m) - 1;
  return `${MONTHS_SHORT[idx] || m} '${(y || "").slice(-2)}`;
}

function escapeHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const CollectionsView = React.memo(function CollectionsView({
  state,
  activeMonth,
  activeCollectionId,
  onSelectCollection,
  onNewCollection,
  onEditCollection,
  onDeleteCollection,
  onEditAllowance,
  onAddItem,
  onEditItem,
  onDeleteItem,
  onBuyItem,
  onUndoBuy,
  onAiRefreshStatuses,
  onError,
}: CollectionsViewProps) {
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<string>("all");
  const [monthScope, setMonthScope] = useState<"all" | "month">("all");
  const [showCharts, setShowCharts] = useState(true);
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [priceStr, setPriceStr] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [itemDateStr, setItemDateStr] = useState(() => formatIntDateIso(todayIntDate()));
  const [selectedStatus, setSelectedStatus] = useState<string>("Purchased");
  const [aiStatusBusy, setAiStatusBusy] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const activeCol =
    state.collections.find((c) => c.id === activeCollectionId) ??
    state.collections[0] ??
    null;

  const statusOptions = useMemo(() => {
    const raw =
      activeCol?.status_options && activeCol.status_options.length > 0
        ? activeCol.status_options
        : ["Purchased", "Wishlist", "Owned", "Gifted", "Refunded"];
    if (!raw.some((s) => s.toLowerCase() === "purchased")) {
      return ["Purchased", ...raw];
    }
    return raw;
  }, [activeCol]);

  useEffect(() => {
    if (statusOptions.length > 0 && !statusOptions.includes(selectedStatus)) {
      const pref = statusOptions.find((s) => s.toLowerCase() === "purchased") ?? statusOptions[0];
      setSelectedStatus(pref);
    }
  }, [statusOptions, selectedStatus]);

  // Keep quick-add date aligned with the active month when user navigates months
  useEffect(() => {
    const cur = currentMonthKey();
    if (activeMonth.year === cur.year && activeMonth.month === cur.month) {
      setItemDateStr(formatIntDateIso(todayIntDate()));
    } else {
      const mid = activeMonth.year * 10000 + activeMonth.month * 100 + Math.min(15, daysInMonth(activeMonth));
      setItemDateStr(formatIntDateIso(mid));
    }
  }, [activeMonth.year, activeMonth.month]);

  const ym = monthAsYm(activeMonth);

  const stats = useMemo(() => {
    if (!activeCol) return null;
    const items = state.collection_items
      .filter((i) => i.collection_id === activeCol.id)
      .sort((a, b) => (b.purchased_date || 0) - (a.purchased_date || 0));

    const allowance =
      state.collection_month_budgets[`${activeCol.id}|${ym}`] ??
      activeCol.default_monthly_budget;

    const isOutflowStatus = (s: string) =>
      !["wishlist", "planned", "to procure", "to restock", "to order", "requisition", "refunded", "returned"].includes(
        s.toLowerCase()
      );

    const boughtThisMonth = items.filter(
      (i) => i.status.toLowerCase() === "purchased" && i.purchased_month === ym
    );
    const spentThisMonth = boughtThisMonth.reduce((a, i) => a + i.price, 0);
    const remaining = allowance - spentThisMonth;

    const activeSpendItems = items.filter((i) => isOutflowStatus(i.status));
    const libraryVal = activeSpendItems.reduce((a, i) => a + i.price, 0);

    const wishlistStatus = (statusOptions.find((s) => s.toLowerCase() !== "purchased") || "Wishlist").toLowerCase();
    const wishlistItems = items.filter((i) => i.status.toLowerCase() === wishlistStatus);
    const pct =
      allowance > 0 ? Math.min(100, Math.round((spentThisMonth / allowance) * 100)) : 0;

    // Group transactions by YYYY-MM for dynamic multi-month graph!
    const monthTotals = new Map<string, { ym: string; spent: number; count: number }>();
    const byName = new Map<string, { name: string; total: number; count: number; months: Set<string> }>();

    for (const it of items) {
      if (!isOutflowStatus(it.status)) continue;
      const itemYm =
        it.purchased_month ||
        (it.purchased_date ? intDateToYm(it.purchased_date) : null);
      if (itemYm) {
        const prev = monthTotals.get(itemYm) || { ym: itemYm, spent: 0, count: 0 };
        prev.spent += it.price;
        prev.count += 1;
        monthTotals.set(itemYm, prev);
      }
      const normName = it.name.trim().toLowerCase();
      const prevN = byName.get(normName) || {
        name: it.name.trim(),
        total: 0,
        count: 0,
        months: new Set<string>(),
      };
      prevN.total += it.price;
      prevN.count += 1;
      if (itemYm) prevN.months.add(itemYm);
      byName.set(normName, prevN);
    }

    // Ensure the currently selected month is represented in the chart
    if (!monthTotals.has(ym)) {
      monthTotals.set(ym, { ym, spent: 0, count: 0 });
    }

    const monthlySeries = Array.from(monthTotals.values())
      .sort((a, b) => a.ym.localeCompare(b.ym))
      .slice(-12)
      .map((m) => ({
        ym: m.ym,
        label: formatYmLabel(m.ym),
        spent: Number((m.spent / 100).toFixed(2)),
        count: m.count,
      }));

    const topRepeated = Array.from(byName.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    const repeatCountMap = new Map<string, number>();
    for (const [k, v] of byName.entries()) {
      repeatCountMap.set(k, v.count);
    }

    const activeMonthsCount = Math.max(
      1,
      Array.from(monthTotals.values()).filter((m) => m.spent > 0).length
    );
    const avgPerMonth = Math.round(libraryVal / activeMonthsCount);

    return {
      items,
      allowance,
      boughtCount: boughtThisMonth.length,
      spentThisMonth,
      remaining,
      libraryCount: activeSpendItems.length,
      libraryVal,
      wishlistCount: wishlistItems.length,
      pct,
      monthlySeries,
      topRepeated,
      repeatCountMap,
      avgPerMonth,
    };
  }, [activeCol, state.collection_items, state.collection_month_budgets, ym, statusOptions]);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCol || !name.trim()) return;
    const price = Math.abs(parseMoneyInput(priceStr) ?? 0);
    const chosenStatus = selectedStatus || "Purchased";
    const parsedDate = parseIsoDate(itemDateStr) || todayIntDate();
    const itemYm = intDateToYm(parsedDate);
    const isTrackedDate = !["wishlist", "planned", "to procure", "to restock", "to order", "requisition"].includes(
      chosenStatus.toLowerCase()
    );

    await onAddItem({
      id: crypto.randomUUID(),
      collection_id: activeCol.id,
      name: name.trim(),
      price,
      subtitle: subtitle.trim(),
      notes: "",
      status: chosenStatus,
      purchased_month: isTrackedDate ? itemYm : null,
      purchased_date: isTrackedDate ? parsedDate : null,
    });
    setName("");
    setPriceStr("");
    setSubtitle("");
  };

  /** Log another monthly transaction of an existing item cleanly into the active month! */
  const handleRepeatInCurrentMonth = async (item: CollectionItem) => {
    if (!activeCol) return;
    const cur = currentMonthKey();
    const pDate =
      activeMonth.year === cur.year && activeMonth.month === cur.month
        ? todayIntDate()
        : activeMonth.year * 10000 +
          activeMonth.month * 100 +
          Math.min(15, daysInMonth(activeMonth));

    await onAddItem({
      id: crypto.randomUUID(),
      collection_id: activeCol.id,
      name: item.name,
      price: item.price,
      subtitle: item.subtitle,
      notes: item.notes,
      status: "Purchased",
      purchased_month: ym,
      purchased_date: pDate,
    });
  };

  /** Export active collection items to CSV */
  const handleExportCsv = () => {
    if (!activeCol || !stats) return;
    const esc = (v: string) => `"${String(v || "").replace(/"/g, '""')}"`;
    const csv = [
      "Date,Month,Name,Status,Tag,Price,Notes",
      ...stats.items.map((i) =>
        [
          i.purchased_date ? formatIntDateIso(i.purchased_date) : "",
          i.purchased_month || "",
          esc(i.name),
          esc(i.status),
          esc(i.subtitle),
          (i.price / 100).toFixed(2),
          esc(i.notes),
        ].join(",")
      ),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `SpendTrace-${activeCol.name.replace(/[^a-zA-Z0-9_-]/g, "_")}-${todayIntDate()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /** Import CSV transactions directly into the active collection (supports multi-month dates!) */
  const handleImportCsvFile = async (file: File) => {
    if (!activeCol || !file) return;
    setImportingCsv(true);
    try {
      const text = await file.text();
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        onError?.("CSV file has no data rows.");
        return;
      }
      const headers = splitCsvLineLocal(lines[0]).map((h) => h.toLowerCase());
      const findCol = (names: string[]) => headers.findIndex((h) => names.some((n) => h.includes(n)));

      const iDate = findCol(["date", "txn", "month", "posted"]);
      const iName = findCol(["name", "title", "game", "item", "description", "narration", "merchant", "product"]);
      const iPrice = findCol(["price", "amount", "cost", "debit", "value", "total"]);
      const iTag = findCol(["tag", "vendor", "platform", "subtitle", "store", "category"]);
      const iStatus = findCol(["status"]);
      const iNotes = findCol(["note", "memo", "ref"]);

      const fallbackDate = todayIntDate();
      let imported = 0;

      for (let r = 1; r < lines.length; r++) {
        const cols = splitCsvLineLocal(lines[r]);
        if (cols.length < 2) continue;

        const rawPrice = iPrice >= 0 ? cols[iPrice] : cols.find((c) => /^[+-]?[₹$€£]?\s*\d[\d,.]*$/.test(c)) || "0";
        const priceCents = Math.abs(parseMoneyInput(rawPrice) ?? 0);
        const itemName = (
          iName >= 0
            ? cols[iName]
            : cols.find((c) => c.length > 1 && !/^[+-]?[₹$€£\d.,/\-\s]+$/.test(c)) || ""
        ).trim();
        if (!itemName) continue;

        const dInt = iDate >= 0 ? parseFlexibleIntDate(cols[iDate], fallbackDate) : fallbackDate;
        const itemYm = intDateToYm(dInt);
        const statusRaw = iStatus >= 0 && cols[iStatus] ? cols[iStatus].trim() : "Purchased";
        const isPlanned = ["wishlist", "planned"].includes(statusRaw.toLowerCase());

        await onAddItem({
          id: crypto.randomUUID(),
          collection_id: activeCol.id,
          name: itemName.slice(0, 90),
          price: priceCents,
          subtitle: iTag >= 0 ? String(cols[iTag] || "").trim().slice(0, 60) : "",
          notes: iNotes >= 0 ? String(cols[iNotes] || "").trim().slice(0, 120) : "Imported CSV",
          status: statusRaw,
          purchased_month: isPlanned ? null : itemYm,
          purchased_date: isPlanned ? null : dInt,
        });
        imported++;
      }

      if (imported === 0) {
        onError?.("Could not find valid items in that CSV. Include Name and Price/Amount columns.");
      }
    } catch (e) {
      onError?.(e instanceof Error ? e.message : String(e));
    } finally {
      setImportingCsv(false);
    }
  };

  /** Export printable PDF report for the active collection */
  const handleExportPdf = async () => {
    if (!activeCol || !stats) return;
    setExportingPdf(true);
    try {
      const monthRowsHtml = stats.monthlySeries
        .filter((m) => m.spent > 0)
        .map(
          (m) => `<tr>
            <td>${escapeHtml(m.label)} (${escapeHtml(m.ym)})</td>
            <td style="text-align:center">${m.count}</td>
            <td style="text-align:right;font-family:monospace">${escapeHtml(formatMoney(Math.round(m.spent * 100), state.currency, false))}</td>
          </tr>`
        )
        .join("");

      const itemRowsHtml = stats.items
        .map(
          (i) => `<tr>
            <td style="font-family:monospace;color:#525660">${i.purchased_date ? escapeHtml(formatIntDatePretty(i.purchased_date)) : "—"}</td>
            <td><strong>${escapeHtml(i.name)}</strong>${i.subtitle ? `<div style="font-size:11px;color:#64748b">${escapeHtml(i.subtitle)}</div>` : ""}</td>
            <td><span style="padding:2px 8px;border-radius:4px;background:#f1f5f9;font-size:11px">${escapeHtml(i.status)}</span></td>
            <td style="text-align:right;font-family:monospace;font-weight:600">${escapeHtml(formatMoney(i.price, state.currency, false))}</td>
          </tr>`
        )
        .join("");

      const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${escapeHtml(activeCol.name)} — SpendTrace Report</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #101216; margin: 32px; background: #fff; }
  h1 { font-size: 22px; margin: 0 0 4px; letter-spacing: -0.02em; }
  .sub { color: #525660; font-size: 12.5px; margin-bottom: 22px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
  .kpi { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; background: #f8fafc; }
  .kpi-l { font-size: 11px; color: #64748b; }
  .kpi-v { font-size: 17px; font-weight: 700; margin-top: 4px; font-family: monospace; }
  h2 { font-size: 14px; margin: 22px 0 8px; color: #101216; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { padding: 8px 10px; border-bottom: 1px solid #edf2f7; text-align: left; }
  th { font-size: 11px; color: #64748b; font-weight: 600; background: #f8fafc; }
</style></head><body>
  <h1>${escapeHtml(activeCol.name)} — Collection Ledger</h1>
  <div class="sub">SpendTrace · ${escapeHtml(activeCol.sector || "General")} · Generated ${new Date().toLocaleDateString()}</div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-l">Total Collection Spend</div><div class="kpi-v">${escapeHtml(formatMoney(stats.libraryVal, state.currency, false))}</div></div>
    <div class="kpi"><div class="kpi-l">${escapeHtml(MONTHS_SHORT[activeMonth.month - 1])} Spend</div><div class="kpi-v">${escapeHtml(formatMoney(stats.spentThisMonth, state.currency, false))}</div></div>
    <div class="kpi"><div class="kpi-l">Monthly Average</div><div class="kpi-v">${escapeHtml(formatMoney(stats.avgPerMonth, state.currency, false))}</div></div>
    <div class="kpi"><div class="kpi-l">Entries Logged</div><div class="kpi-v">${stats.items.length}</div></div>
  </div>
  ${monthRowsHtml ? `<h2>Monthly Breakdown</h2><table><thead><tr><th>Month</th><th style="text-align:center">Entries</th><th style="text-align:right">Spent</th></tr></thead><tbody>${monthRowsHtml}</tbody></table>` : ""}
  <h2>All Entries (${stats.items.length})</h2>
  <table><thead><tr><th>Date</th><th>Item</th><th>Status</th><th style="text-align:right">Amount</th></tr></thead><tbody>${itemRowsHtml || '<tr><td colspan="4">No entries</td></tr>'}</tbody></table>
</body></html>`;

      await api.exportCustomPdf(
        html,
        `SpendTrace-${activeCol.name.replace(/[^a-zA-Z0-9_-]/g, "_")}-${todayIntDate()}.pdf`
      );
    } catch (e) {
      onError?.(e instanceof Error ? e.message : String(e));
    } finally {
      setExportingPdf(false);
    }
  };

  if (!activeCol || !stats) {
    return (
      <div className="m-card p-12 text-center space-y-4">
        <h3 className="text-lg font-semibold">No collections yet</h3>
        <p className="text-sm text-[var(--text-muted)] max-w-[44ch] mx-auto">
          Create a collection to track multi-month purchases, allowances, CSV imports, and monthly spending charts for any category.
        </p>
        <button type="button" onClick={onNewCollection} className="m-btn-primary">
          <Plus size={16} />
          <span>New Collection</span>
        </button>
      </div>
    );
  }

  const wishStatusName = statusOptions.find((s) => s.toLowerCase() !== "purchased") || "Wishlist";
  const q = search.trim().toLowerCase();
  const visibleItems = stats.items.filter((i) => {
    if (monthScope === "month") {
      if (i.purchased_month !== ym) return false;
    }
    if (filter === "bought_month") {
      if (!(i.status.toLowerCase() === "purchased" && i.purchased_month === ym)) return false;
    } else if (filter !== "all") {
      if (i.status.toLowerCase() !== filter.toLowerCase()) return false;
    }
    if (
      q &&
      !i.name.toLowerCase().includes(q) &&
      !i.subtitle.toLowerCase().includes(q) &&
      !i.notes.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-4 pb-24">
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportCsvFile(f);
          e.target.value = "";
        }}
      />

      {/* 1. Collection Switcher Chips */}
      <div className="flex items-center gap-2 flex-wrap">
        {state.collections.map((c) => {
          const active = c.id === activeCol.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                onSelectCollection(c.id);
                setFilter("all");
              }}
              className={`h-[34px] px-3.5 rounded-[10px] text-[13px] font-medium border inline-flex items-center gap-2 cursor-pointer transition-colors ${
                active
                  ? "bg-[var(--accent-btn)] border-transparent text-[var(--accent-btn-fg)]"
                  : "bg-[var(--bg-card)] border-[var(--border-outer)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: active ? "currentColor" : c.color }}
              />
              {c.name}
            </button>
          );
        })}
        <button
          type="button"
          onClick={onNewCollection}
          title="New Collection"
          className="h-[34px] w-[34px] rounded-[10px] bg-[var(--bg-card)] border border-[var(--border-outer)] flex items-center justify-center text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
        >
          <Plus size={15} />
        </button>
      </div>

      {/* 2. Collection Header, Actions (CSV / PDF / AI Statuses) & 4 KPIs */}
      <div className="m-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-[18px] font-semibold tracking-tight text-[var(--text-primary)]">
                {activeCol.name}
              </h2>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                {activeCol.sector || "General"}
              </span>
            </div>
            {activeCol.description && (
              <p className="text-xs text-[var(--text-muted)] mt-0.5">{activeCol.description}</p>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              disabled={importingCsv}
              onClick={() => csvInputRef.current?.click()}
              className="m-btn-secondary !h-[34px] !px-3 !text-xs"
              title="Import CSV entries into this collection"
            >
              <FileSpreadsheet size={13.5} className="text-[var(--accent)]" />
              <span>{importingCsv ? "Importing..." : "Import CSV"}</span>
            </button>
            <button
              type="button"
              disabled={exportingPdf}
              onClick={handleExportPdf}
              className="m-btn-secondary !h-[34px] !px-3 !text-xs"
              title="Export collection statement as PDF"
            >
              <FileText size={13.5} />
              <span>{exportingPdf ? "PDF..." : "PDF"}</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="m-icon-btn !w-[34px] !h-[34px] !bg-[var(--bg-elevated)] !border-[var(--border-outer)]"
              title="Export collection as CSV"
            >
              <Download size={14} />
            </button>
            <button
              type="button"
              disabled={aiStatusBusy}
              onClick={async () => {
                setAiStatusBusy(true);
                await onAiRefreshStatuses(activeCol);
                setAiStatusBusy(false);
              }}
              className="m-btn-secondary !h-[34px] !px-3 !text-xs"
              title="Generate tailored statuses with SpendTrace AI"
            >
              <SpendTracePulseSvg size={13.5} />
              <span>{aiStatusBusy ? "..." : "AI Statuses"}</span>
            </button>
            <button
              type="button"
              onClick={() => onEditCollection(activeCol)}
              title="Edit collection"
              className="m-icon-btn !w-[34px] !h-[34px]"
            >
              <Pencil size={14} />
            </button>
            <button
              type="button"
              onClick={() => onDeleteCollection(activeCol.id)}
              title="Delete collection"
              className="m-icon-btn !w-[34px] !h-[34px] hover:!text-[var(--red)]"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 items-stretch">
          <div className="m-elevated p-3.5 flex flex-col justify-between min-h-[96px]">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                {MONTHS_SHORT[activeMonth.month - 1]} Allowance
              </span>
              <button
                type="button"
                onClick={() => onEditAllowance(activeCol, stats.allowance)}
                title="Edit monthly allowance"
                className="m-icon-btn !w-6 !h-6"
              >
                <Pencil size={12} />
              </button>
            </div>
            <div className="text-[20px] font-semibold text-[var(--text-primary)] tabular-nums">
              {formatMoney(stats.allowance, state.currency, state.privacy_mode)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">Monthly target</div>
          </div>

          <div className="m-elevated p-3.5 flex flex-col justify-between min-h-[96px]">
            <div className="h-6 flex items-center text-[11.5px] font-medium text-[var(--text-secondary)]">
              Spent in {MONTHS_SHORT[activeMonth.month - 1]}
            </div>
            <div className="text-[20px] font-semibold text-[var(--text-primary)] tabular-nums">
              {formatMoney(stats.spentThisMonth, state.currency, state.privacy_mode)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {stats.boughtCount} entr{stats.boughtCount === 1 ? "y" : "ies"}
            </div>
          </div>

          <div className="m-elevated p-3.5 flex flex-col justify-between min-h-[96px]">
            <div className="h-6 flex items-center text-[11.5px] font-medium text-[var(--text-secondary)]">
              Remaining
            </div>
            <div
              className={`text-[20px] font-semibold tabular-nums ${
                stats.remaining >= 0 ? "text-[var(--green)]" : "text-[var(--red)]"
              }`}
            >
              {formatMoney(stats.remaining, state.currency, state.privacy_mode)}
            </div>
            <div
              className={`text-[11px] font-medium ${
                stats.remaining >= 0 ? "text-[var(--text-muted)]" : "text-[var(--red)]"
              }`}
            >
              {stats.remaining >= 0 ? "Within allowance" : "Over allowance"}
            </div>
          </div>

          <div className="m-elevated p-3.5 flex flex-col justify-between min-h-[96px]">
            <div className="h-6 flex items-center text-[11.5px] font-medium text-[var(--text-secondary)]">
              All-Time Total
            </div>
            <div className="text-[20px] font-semibold text-[var(--text-primary)] tabular-nums">
              {formatMoney(stats.libraryVal, state.currency, state.privacy_mode)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate tabular-nums">
              Avg {formatMoney(stats.avgPerMonth, state.currency, state.privacy_mode)}/mo · {stats.libraryCount} logged
            </div>
          </div>
        </div>

        <div className="w-full h-1.5 rounded-full bg-[var(--bg-input)] overflow-hidden">
          <div
            className="h-full rounded-full transition-[width] duration-500 ease-out"
            style={{
              width: `${stats.pct}%`,
              backgroundColor: stats.remaining < 0 ? "var(--red)" : "var(--accent)",
            }}
          />
        </div>
      </div>

      {/* 3. Interactive Multi-Month Collection Charts */}
      <div className="m-card p-4 sm:p-5 space-y-3">
        <button
          type="button"
          onClick={() => setShowCharts((v) => !v)}
          className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <BarChart3 size={15} className="text-[var(--accent)]" />
            <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              Monthly Spending &amp; Repeat Item Insights
            </span>
          </div>
          <span className="text-[var(--text-muted)]">
            {showCharts ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
        </button>

        {showCharts && (
          <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-4 pt-1">
            {/* Monthly Bar Chart */}
            <div className="m-elevated p-3.5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Spend by Month ({stats.monthlySeries.length} mo)
                </span>
                {stats.allowance > 0 && (
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    Target: {formatMoney(stats.allowance, state.currency, state.privacy_mode)}
                  </span>
                )}
              </div>
              <div className="h-[175px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.monthlySeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: "var(--text-muted)" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "var(--text-muted)" }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => (state.privacy_mode ? "••" : `${state.currency}${v}`)}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--bg-card-solid)",
                        border: "1px solid var(--border-strong)",
                        borderRadius: "10px",
                        fontSize: "12px",
                      }}
                      formatter={(val: number) => [
                        state.privacy_mode ? `${state.currency}••••` : `${state.currency}${Number(val).toFixed(2)}`,
                        "Spent",
                      ]}
                    />
                    {stats.allowance > 0 && (
                      <ReferenceLine
                        y={stats.allowance / 100}
                        stroke="var(--amber)"
                        strokeDasharray="4 4"
                      />
                    )}
                    <Bar dataKey="spent" fill="var(--accent)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Top / Repeated Items Breakdown */}
            <div className="m-elevated p-3.5 flex flex-col justify-between gap-2.5">
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                Top Items in {activeCol.name}
              </div>
              {stats.topRepeated.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] py-8 text-center">
                  Log purchased entries or import a CSV to populate trends.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {stats.topRepeated.map((entry) => {
                    const share = stats.libraryVal > 0 ? Math.round((entry.total / stats.libraryVal) * 100) : 0;
                    return (
                      <div key={entry.name} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--text-primary)] truncate">
                            {entry.name}
                            {entry.count > 1 && (
                              <span className="ml-1.5 text-[10.5px] text-[var(--accent)] tabular-nums">
                                ×{entry.count}
                              </span>
                            )}
                          </span>
                          <span className="font-mono-code text-[11.5px] text-[var(--text-secondary)] shrink-0">
                            {formatMoney(entry.total, state.currency, state.privacy_mode)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[var(--bg-input)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${Math.max(4, share)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 4. Multi-Month Transaction Quick Add Bar */}
      <form onSubmit={handleQuickAdd} className="m-card p-3.5 sm:px-4 sm:py-3.5">
        <div className="grid grid-cols-2 sm:flex items-center gap-2 flex-wrap">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={`Log transaction in ${activeCol.name}...`}
            className="m-input col-span-2 sm:flex-1 sm:min-w-[170px]"
          />
          <input
            type="text"
            value={priceStr}
            onChange={(e) => setPriceStr(e.target.value)}
            placeholder="Amount"
            className="m-input w-full sm:w-[104px] shrink-0"
          />
          <input
            type="date"
            value={itemDateStr}
            onChange={(e) => setItemDateStr(e.target.value)}
            title="Transaction date (supports multi-month tracking)"
            className="m-input w-full sm:w-[138px] shrink-0 !text-xs font-mono-code"
          />
          <input
            type="text"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="Vendor / Tag"
            className="m-input w-full sm:w-[130px] shrink-0"
          />
          <GlassSelect
            value={selectedStatus}
            onChange={setSelectedStatus}
            title="Entry status"
            className="w-full sm:w-[132px] shrink-0 font-medium"
            options={statusOptions.map((st) => ({ value: st, label: st }))}
          />
          <button type="submit" className="m-btn-primary col-span-2 sm:col-span-1 sm:w-auto shrink-0">
            <Plus size={15} />
            <span>Add</span>
          </button>
        </div>
      </form>

      {/* 5. Month Scope + Status Filter + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="w-full sm:w-auto max-w-full flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5">
          <div className="h-[32px] p-0.5 rounded-[9px] bg-[var(--bg-input)] border border-[var(--border-subtle)] inline-flex items-center shrink-0 mr-1">
            <button
              type="button"
              onClick={() => setMonthScope("all")}
              className={`h-full px-2.5 rounded-[7px] text-[11.5px] font-medium cursor-pointer transition-colors ${
                monthScope === "all"
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              All Months
            </button>
            <button
              type="button"
              onClick={() => setMonthScope("month")}
              className={`h-full px-2.5 rounded-[7px] text-[11.5px] font-medium cursor-pointer transition-colors ${
                monthScope === "month"
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              {MONTHS_SHORT[activeMonth.month - 1]}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`h-[30px] px-3 rounded-full text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              filter === "all"
                ? "bg-[var(--accent-btn)] border-transparent text-[var(--accent-btn-fg)]"
                : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            All ({stats.items.length})
          </button>
          {statusOptions.map((st) => {
            const cnt = stats.items.filter(
              (i) => i.status.toLowerCase() === st.toLowerCase()
            ).length;
            const active = filter.toLowerCase() === st.toLowerCase();
            return (
              <button
                key={st}
                type="button"
                onClick={() => setFilter(st)}
                className={`h-[30px] px-3 rounded-full text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? "bg-[var(--accent-btn)] border-transparent text-[var(--accent-btn-fg)]"
                    : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {st} ({cnt})
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-[200px] shrink-0">
          <Search
            size={13.5}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search entries..."
            className="m-input w-full !pl-8 !h-[32px] !text-xs"
          />
        </div>
      </div>

      {/* 6. Collection Ledger Rows */}
      <div className="space-y-1.5">
        {visibleItems.length === 0 ? (
          <div className="m-card p-10 text-center text-sm text-[var(--text-muted)]">
            No entries match this filter. Log a transaction above or import a CSV.
          </div>
        ) : (
          visibleItems.map((item) => {
            const isWishlistLike =
              item.status.toLowerCase() === wishStatusName.toLowerCase() ||
              ["wishlist", "planned", "to procure", "to restock", "to order", "requisition"].includes(
                item.status.toLowerCase()
              );
            const isRefunded = ["refunded", "returned"].includes(item.status.toLowerCase());
            const repeatCount = stats.repeatCountMap.get(item.name.trim().toLowerCase()) || 1;

            return (
              <div
                key={item.id}
                className="m-row-card p-3.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4"
              >
                <div className="flex items-start justify-between gap-3 min-w-0 flex-1">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <span
                      className={`mt-0.5 h-[24px] px-2 rounded-md text-[11px] font-medium border inline-flex items-center shrink-0 select-none ${
                        item.status.toLowerCase() === "purchased"
                          ? "bg-[var(--accent-soft)] border-[var(--accent)]/30 text-[var(--accent)]"
                          : isRefunded
                          ? "bg-[var(--red-soft)] border-[var(--red)]/30 text-[var(--red)]"
                          : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {item.status}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[14px] font-medium text-[var(--text-primary)] truncate">
                          {item.name}
                        </span>
                        {repeatCount > 1 && (
                          <span
                            title={`Logged ${repeatCount} times in this collection`}
                            className="px-1.5 py-0.5 rounded text-[10px] font-mono-code bg-[var(--bg-elevated)] text-[var(--text-muted)] shrink-0"
                          >
                            ×{repeatCount}
                          </span>
                        )}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)] truncate mt-0.5 tabular-nums">
                        {[
                          item.purchased_date
                            ? formatIntDatePretty(item.purchased_date)
                            : item.purchased_month || "",
                          item.subtitle,
                          item.notes && item.notes !== "Imported CSV" ? item.notes : "",
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Planned item"}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`text-[14.5px] font-semibold tabular-nums shrink-0 sm:hidden ${
                      isRefunded ? "line-through text-[var(--text-muted)]" : "text-[var(--text-primary)]"
                    }`}
                  >
                    {formatMoney(item.price, state.currency, state.privacy_mode)}
                  </span>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-1.5 pt-2 sm:pt-0 border-t border-[var(--border-subtle)] sm:border-t-0 shrink-0">
                  <span
                    className={`hidden sm:inline text-[14.5px] font-semibold tabular-nums mr-1.5 ${
                      isRefunded ? "line-through text-[var(--text-muted)]" : "text-[var(--text-primary)]"
                    }`}
                  >
                    {formatMoney(item.price, state.currency, state.privacy_mode)}
                  </span>

                  <div className="flex items-center gap-1 w-full sm:w-auto justify-end">
                    {isWishlistLike && (
                      <button
                        type="button"
                        onClick={() => onBuyItem(item, activeCol)}
                        className="m-btn-primary !h-[30px] !px-2.5 !text-xs mr-auto sm:mr-0"
                        title="Buy in selected month"
                      >
                        <ShoppingBag size={13} />
                        <span>Buy {MONTHS_SHORT[activeMonth.month - 1]}</span>
                      </button>
                    )}

                    {item.status.toLowerCase() === "purchased" && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleRepeatInCurrentMonth(item)}
                          title={`Log another transaction of "${item.name}" in ${MONTHS_SHORT[activeMonth.month - 1]}`}
                          className="h-[30px] px-2 rounded-[8px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Repeat2 size={12.5} />
                          <span>Log Again</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onUndoBuy(item)}
                          title="Undo purchase"
                          className="m-icon-btn !w-[30px] !h-[30px]"
                        >
                          <Undo2 size={13.5} />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => onEditItem(item)}
                      title="Edit entry"
                      className="m-icon-btn !w-[30px] !h-[30px]"
                    >
                      <Pencil size={13.5} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      title="Delete entry"
                      className="m-icon-btn !w-[30px] !h-[30px] hover:!text-[var(--red)]"
                    >
                      <Trash2 size={13.5} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});
