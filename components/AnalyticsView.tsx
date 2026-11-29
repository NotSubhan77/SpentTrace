"use client";

import React, { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
  Line,
  PieChart,
  Pie,
  Cell,
  ReferenceLine,
} from "recharts";
import { Layers, TrendingUp, CalendarDays, Wallet, BarChart3 } from "lucide-react";
import { GlassSelect } from "./GlassSelect";
import {
  AppStatePayload,
  Cents,
  MonthKey,
  MONTHS_SHORT,
  addMonths,
  daysInMonth,
  formatMoney,
  monthAsYm,
  monthEndDate,
  monthStartDate,
} from "@/lib/types";
import { FormattedMarkdown, SpendTraceAiLogo, SpendTracePulseSvg } from "./BrandLogos";

interface AnalyticsViewProps {
  state: AppStatePayload;
  activeMonth: MonthKey;
  aiConclusion: string | null;
  aiBusy: boolean;
  onGenerateConclusion: () => Promise<void>;
}

const CHART_PALETTE = [
  "#10b981",
  "#3b82f6",
  "#f59e0b",
  "#f43f5e",
  "#06b6d4",
  "#8b5cf6",
  "#84cc16",
  "#64748b",
];

const GRAY_HEX = new Set([
  "#f8fafc",
  "#e2e8f0",
  "#cbd5e1",
  "#94a3b8",
  "#64748b",
  "#475569",
  "#334155",
  "#1e293b",
]);

function sliceColor(hex: string | undefined, idx: number): string {
  const clean = (hex || "").trim().toLowerCase();
  if (!clean || GRAY_HEX.has(clean)) {
    return CHART_PALETTE[idx % CHART_PALETTE.length];
  }
  return hex!;
}

const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_INITIAL = ["S", "M", "T", "W", "T", "F", "S"];

const TOOLTIP_CONTENT_STYLE: React.CSSProperties = {
  background: "var(--bg-card-solid)",
  border: "1px solid var(--border-strong)",
  borderRadius: "10px",
  fontSize: "12px",
  color: "var(--text-primary)",
  boxShadow: "var(--card-shadow)",
};

const TOOLTIP_ITEM_STYLE: React.CSSProperties = {
  color: "var(--text-primary)",
  fontWeight: 500,
};

const TOOLTIP_LABEL_STYLE: React.CSSProperties = {
  color: "var(--text-secondary)",
  fontWeight: 600,
  marginBottom: "4px",
};

function intDateToYm(d: number): string {
  const y = Math.floor(d / 10000);
  const m = Math.floor((d % 10000) / 100);
  return `${y}-${String(Math.max(1, Math.min(12, m))).padStart(2, "0")}`;
}

function formatYmShort(ym: string): string {
  const [y, m] = ym.split("-");
  return `${MONTHS_SHORT[Number(m) - 1] || m} '${(y || "").slice(-2)}`;
}

export const AnalyticsView = React.memo(function AnalyticsView({
  state,
  activeMonth,
  aiConclusion,
  aiBusy,
  onGenerateConclusion,
}: AnalyticsViewProps) {
  const [catFilter, setCatFilter] = useState<"all" | "active">("all");
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);
  const [selectedColId, setSelectedColId] = useState<string>("all");

  const ym = monthAsYm(activeMonth);
  const start = monthStartDate(activeMonth);
  const end = monthEndDate(activeMonth);
  const days = daysInMonth(activeMonth);
  const firstWeekday = new Date(activeMonth.year, activeMonth.month - 1, 1).getDay();
  const budget = state.monthly_budgets[ym] ?? state.default_monthly_budget;

  const catMap = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories]
  );
  const accMap = useMemo(
    () => new Map(state.accounts.map((a) => [a.id, a])),
    [state.accounts]
  );

  const {
    cashflow6m,
    dailySpend,
    dailyCum,
    weekdayData,
    accountSpend,
    catSpend,
    totalSpent,
    totalIncome,
    donutSlices,
    avgDailySpend,
    savingsRatePct,
  } = useMemo(() => {
    const daily = new Array<number>(days).fill(0);
    const byWeekday = new Array<number>(7).fill(0);
    const byCat = new Map<string, Cents>();
    const byAcc = new Map<string, Cents>();
    const bySlice = new Map<string, { name: string; color: string; value: number }>();
    let spent = 0;
    let incTotal = 0;

    const colLookup = new Map(state.collections.map((c) => [c.id, c]));
    const itemLookup = new Map(state.collection_items.map((i) => [i.id, i]));

    for (const e of state.expenses) {
      if (e.date >= start && e.date <= end) {
        if (e.amount < 0) {
          const absAmt = -e.amount;
          spent += absAmt;
          byCat.set(e.category_id, (byCat.get(e.category_id) ?? 0) + absAmt);
          const accKey = e.account_id || "acc_main";
          byAcc.set(accKey, (byAcc.get(accKey) ?? 0) + absAmt);

          const dayNum = Math.max(1, Math.min(days, e.date % 100));
          daily[dayNum - 1] += absAmt / 100;
          const wd = new Date(activeMonth.year, activeMonth.month - 1, dayNum).getDay();
          byWeekday[wd] += absAmt / 100;

          const linkedItem = e.linked_item_id ? itemLookup.get(e.linked_item_id) : null;
          const linkedCol = linkedItem ? colLookup.get(linkedItem.collection_id) : null;
          if (linkedCol) {
            const key = `col:${linkedCol.id}`;
            const prev = bySlice.get(key);
            bySlice.set(key, {
              name: linkedCol.name,
              color: linkedCol.color,
              value: (prev?.value ?? 0) + absAmt / 100,
            });
          } else {
            const cat = catMap.get(e.category_id);
            const key = `cat:${e.category_id}`;
            const prev = bySlice.get(key);
            bySlice.set(key, {
              name: cat?.name ?? "Other",
              color: cat?.color ?? "#64748b",
              value: (prev?.value ?? 0) + absAmt / 100,
            });
          }
        } else {
          incTotal += e.amount;
        }
      }
    }

    let acc = 0;
    const idealStep = budget > 0 ? budget / 100 / days : 0;
    const cum = daily.map((v, i) => {
      acc += v;
      return {
        day: `${i + 1}`,
        spent: Number(acc.toFixed(2)),
        ideal: Number((idealStep * (i + 1)).toFixed(2)),
      };
    });

    const six = Array.from({ length: 6 }, (_, i) => {
      const mk = addMonths(activeMonth, i - 5);
      const s = monthStartDate(mk);
      const en = monthEndDate(mk);
      let inc = 0;
      let sp = 0;
      for (const e of state.expenses) {
        if (e.date >= s && e.date <= en) {
          if (e.amount > 0) inc += e.amount;
          else sp += -e.amount;
        }
      }
      const net = inc - sp;
      return {
        month: `${MONTHS_SHORT[mk.month - 1]} '${String(mk.year).slice(-2)}`,
        income: Number((inc / 100).toFixed(2)),
        spent: Number((sp / 100).toFixed(2)),
        net: Number((net / 100).toFixed(2)),
      };
    });

    const slices = Array.from(bySlice.values())
      .filter((s) => s.value > 0)
      .sort((a, b) => b.value - a.value)
      .map((s, idx) => ({ ...s, color: sliceColor(s.color, idx) }));

    const wdRows = WEEKDAYS_SHORT.map((day, idx) => ({
      day,
      spent: Number(byWeekday[idx].toFixed(2)),
    }));

    const accRows = Array.from(byAcc.entries())
      .map(([id, amt], idx) => ({
        name: accMap.get(id)?.name || "Main Account",
        spent: Number((amt / 100).toFixed(2)),
        cents: amt,
        color: CHART_PALETTE[idx % CHART_PALETTE.length],
      }))
      .sort((a, b) => b.cents - a.cents);

    const activeDays = Math.max(1, daily.filter((d) => d > 0).length);
    const avgDaily = Math.round(spent / activeDays);
    const savRate = incTotal > 0 ? Math.round(((incTotal - spent) / incTotal) * 100) : 0;

    return {
      cashflow6m: six,
      dailySpend: daily,
      dailyCum: cum,
      weekdayData: wdRows,
      accountSpend: accRows,
      catSpend: byCat,
      totalSpent: spent,
      totalIncome: incTotal,
      donutSlices: slices,
      avgDailySpend: avgDaily,
      savingsRatePct: savRate,
    };
  }, [
    state.expenses,
    state.collections,
    state.collection_items,
    catMap,
    accMap,
    activeMonth,
    start,
    end,
    days,
    budget,
  ]);

  // Collections Multi-Month Analytics (moved cleanly from CollectionsView!)
  const collectionAnalytics = useMemo(() => {
    const isOutflowStatus = (s: string) =>
      !["wishlist", "planned", "to procure", "to restock", "to order", "requisition", "refunded", "returned"].includes(
        s.toLowerCase()
      );
    const scopedItems = state.collection_items.filter((i) => {
      if (selectedColId !== "all" && i.collection_id !== selectedColId) return false;
      return isOutflowStatus(i.status);
    });

    const monthMap = new Map<string, { ym: string; spent: number; count: number }>();
    const itemMap = new Map<string, { name: string; total: number; count: number }>();
    let totalAllTime = 0;

    for (const it of scopedItems) {
      totalAllTime += it.price;
      const itemYm =
        it.purchased_month || (it.purchased_date ? intDateToYm(it.purchased_date) : null);
      if (itemYm) {
        const prev = monthMap.get(itemYm) || { ym: itemYm, spent: 0, count: 0 };
        prev.spent += it.price;
        prev.count += 1;
        monthMap.set(itemYm, prev);
      }
      const key = it.name.trim().toLowerCase();
      const prevI = itemMap.get(key) || { name: it.name.trim(), total: 0, count: 0 };
      prevI.total += it.price;
      prevI.count += 1;
      itemMap.set(key, prevI);
    }

    if (!monthMap.has(ym)) {
      monthMap.set(ym, { ym, spent: 0, count: 0 });
    }

    const monthlySeries = Array.from(monthMap.values())
      .sort((a, b) => a.ym.localeCompare(b.ym))
      .slice(-12)
      .map((m) => ({
        ym: m.ym,
        label: formatYmShort(m.ym),
        spent: Number((m.spent / 100).toFixed(2)),
        count: m.count,
      }));

    const topItems = Array.from(itemMap.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);

    const activeColObj =
      selectedColId !== "all"
        ? state.collections.find((c) => c.id === selectedColId) || null
        : null;
    const allowance = activeColObj
      ? state.collection_month_budgets[`${activeColObj.id}|${ym}`] ??
        activeColObj.default_monthly_budget
      : 0;

    return {
      monthlySeries,
      topItems,
      totalAllTime,
      entryCount: scopedItems.length,
      allowance,
    };
  }, [state.collection_items, state.collections, state.collection_month_budgets, selectedColId, ym]);

  const { categoryRows, totalCapped, totalCappedSpent, overCount } = useMemo(() => {
    let cappedSum = 0;
    let cappedSpentSum = 0;

    const rows = state.categories
      .filter((c) => c.name.toLowerCase() !== "income")
      .map((c) => {
        const spent = catSpend.get(c.id) ?? 0;
        const limit = c.monthly_limit ?? 0;
        if (limit > 0) {
          cappedSum += limit;
          cappedSpentSum += spent;
        }
        const over = limit > 0 && spent > limit;
        const near = limit > 0 && !over && spent / limit >= 0.8;
        const pct =
          limit > 0
            ? Math.round((spent / limit) * 100)
            : totalSpent > 0 && spent > 0
            ? Math.round((spent / totalSpent) * 100)
            : 0;
        return { cat: c, spent, limit, over, near, pct, barWidth: Math.min(100, pct) };
      });

    rows.sort((a, b) => {
      if (a.over !== b.over) return a.over ? -1 : 1;
      if (a.spent !== b.spent) return b.spent - a.spent;
      if ((a.limit > 0) !== (b.limit > 0)) return a.limit > 0 ? -1 : 1;
      return a.cat.name.localeCompare(b.cat.name);
    });

    return {
      categoryRows: rows,
      totalCapped: cappedSum,
      totalCappedSpent: cappedSpentSum,
      overCount: rows.filter((r) => r.over).length,
    };
  }, [state.categories, catSpend, totalSpent]);

  const displayedCatRows =
    catFilter === "active"
      ? categoryRows.filter((r) => r.spent > 0 || r.over)
      : categoryRows;

  const maxDay = Math.max(1, ...dailySpend);
  const noSpendDays = dailySpend.filter((d) => d === 0).length;
  const budgetPct = budget > 0 ? Math.round((totalSpent / budget) * 100) : 0;
  const netCashflow = totalIncome - totalSpent;
  const topDriver = donutSlices[0];
  const todayDate = new Date();
  const isCurrentMonth =
    todayDate.getFullYear() === activeMonth.year &&
    todayDate.getMonth() + 1 === activeMonth.month;
  const todayDayNum = todayDate.getDate();

  const emeraldHex = state.theme === "dark" ? "#10b981" : "#059669";
  const spendBlueHex = state.theme === "dark" ? "#60a5fa" : "#2563eb";
  const netAmberHex = state.theme === "dark" ? "#fbbf24" : "#d97706";
  const barHoverCursor = {
    fill: state.theme === "dark" ? "rgba(255,255,255,0.045)" : "rgba(15,23,42,0.045)",
    radius: 6,
  };
  const lineHoverCursor = {
    stroke: state.theme === "dark" ? "rgba(255,255,255,0.22)" : "rgba(15,23,42,0.20)",
    strokeWidth: 1,
    strokeDasharray: "4 4",
  };

  return (
    <div className="space-y-4 pb-24 md:pb-10">
      {/* 1. Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
        <div className="m-card p-4 flex flex-col justify-between min-h-[96px]">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Net Cashflow</span>
          <span
            className={`text-[21px] font-semibold tabular-nums tracking-tight ${
              netCashflow >= 0 ? "text-[var(--green)]" : "text-[var(--red)]"
            }`}
          >
            {netCashflow > 0 ? "+" : ""}
            {formatMoney(netCashflow, state.currency, state.privacy_mode)}
          </span>
          <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
            Savings rate: {totalIncome > 0 ? `${savingsRatePct}%` : "—"}
          </span>
        </div>

        <div className="m-card p-4 flex flex-col justify-between min-h-[96px]">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Avg Spend / Active Day</span>
          <span className="text-[21px] font-semibold tabular-nums tracking-tight text-[var(--text-primary)]">
            {formatMoney(avgDailySpend, state.currency, state.privacy_mode)}
          </span>
          <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
            {noSpendDays} zero-spend days in {MONTHS_SHORT[activeMonth.month - 1]}
          </span>
        </div>

        <div className="m-card p-4 flex flex-col justify-between min-h-[96px]">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Budget Utilization</span>
          <span
            className={`text-[21px] font-semibold tabular-nums tracking-tight ${
              budgetPct > 100 ? "text-[var(--red)]" : "text-[var(--text-primary)]"
            }`}
          >
            {budgetPct}%
          </span>
          <span className="text-[11px] text-[var(--text-muted)] truncate tabular-nums">
            {formatMoney(totalSpent, state.currency, state.privacy_mode)} of{" "}
            {formatMoney(budget, state.currency, state.privacy_mode)}
          </span>
        </div>

        <div className="m-card p-4 flex flex-col justify-between min-h-[96px]">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Top Spend Driver</span>
          <span className="text-[18px] font-semibold tracking-tight text-[var(--text-primary)] truncate">
            {topDriver ? topDriver.name : "No spending"}
          </span>
          <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
            {topDriver
              ? formatMoney(Math.round(topDriver.value * 100), state.currency, state.privacy_mode)
              : `No debits in ${MONTHS_SHORT[activeMonth.month - 1]}`}
          </span>
        </div>
      </div>

      {/* 2. SpendTrace AI Conclusion Banner (Full-Width CTA on Mobile) */}
      <div className="m-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <SpendTraceAiLogo size={36} active={aiBusy} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                  SpendTrace AI Verdict
                </span>
                <span className="px-2 py-0.5 rounded-md text-[10.5px] font-mono-code bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  {MONTHS_SHORT[activeMonth.month - 1]} {activeMonth.year}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                AI analysis of your cashflow velocity, category caps, and savings margin
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={aiBusy}
            onClick={onGenerateConclusion}
            className="m-btn-primary w-full sm:w-auto shrink-0"
          >
            <SpendTracePulseSvg size={14} />
            <span>
              {aiBusy
                ? "Analyzing..."
                : aiConclusion
                ? "Refresh AI Conclusion"
                : "Generate AI Conclusion"}
            </span>
          </button>
        </div>

        {aiConclusion && (
          <div className="m-elevated p-4">
            <FormattedMarkdown text={aiConclusion} />
          </div>
        )}
      </div>

      {/* 3. Graph Row 1: 6-Month Cashflow (Income + Spent Bars + Net Trend Line) & Daily Burn Curve */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <div className="m-card p-5 h-[315px] flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3 shrink-0 flex-wrap">
            <div>
              <div className="text-[14.5px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <TrendingUp size={15} className="text-[var(--accent)]" />
                <span>6-Month Cashflow &amp; Net Margin</span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Monthly credits vs. debits with net savings trendline
              </div>
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                <span className="w-2 h-2 rounded-full" style={{ background: emeraldHex }} /> Income
              </span>
              <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                <span className="w-2 h-2 rounded-full" style={{ background: spendBlueHex }} /> Spent
              </span>
              <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                <span className="w-2 h-0.5" style={{ background: netAmberHex }} /> Net
              </span>
            </div>
          </div>
          <div className="flex-1 min-h-0">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={cashflow6m} barGap={5} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="month" tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} hide={state.privacy_mode} />
                <Tooltip
                  wrapperStyle={{ zIndex: 40, pointerEvents: "none" }}
                  cursor={barHoverCursor}
                  formatter={(v: number, n: string) => [
                    formatMoney(Math.round(v * 100), state.currency, state.privacy_mode),
                    n === "income" ? "Income" : n === "spent" ? "Spent" : "Net Savings",
                  ]}
                  contentStyle={TOOLTIP_CONTENT_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                />
                <ReferenceLine y={0} stroke="var(--border-strong)" />
                <Bar dataKey="income" fill={emeraldHex} radius={[5, 5, 0, 0]} maxBarSize={22} activeBar={{ fillOpacity: 0.86 }} isAnimationActive={false} />
                <Bar dataKey="spent" fill={spendBlueHex} radius={[5, 5, 0, 0]} maxBarSize={22} activeBar={{ fillOpacity: 0.86 }} isAnimationActive={false} />
                <Line type="monotone" dataKey="net" stroke={netAmberHex} strokeWidth={2} dot={{ r: 3, fill: netAmberHex }} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="m-card p-5 h-[315px] flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
            <div>
              <div className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                {MONTHS_SHORT[activeMonth.month - 1]} Cumulative Burn vs. Ideal Pace
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Solid line = actual cumulative outflow · Dashed = linear monthly budget
              </div>
            </div>
          </div>
          <div className="flex-1 min-h-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyCum} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="anaEmeraldGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={emeraldHex} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={emeraldHex} stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="day" tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} hide={state.privacy_mode} />
                <Tooltip
                  wrapperStyle={{ zIndex: 40, pointerEvents: "none" }}
                  cursor={lineHoverCursor}
                  formatter={(v: number, n: string) => [
                    formatMoney(Math.round(v * 100), state.currency, state.privacy_mode),
                    n === "spent" ? "Actual Cumulative" : "Ideal Budget Pace",
                  ]}
                  contentStyle={TOOLTIP_CONTENT_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                />
                <Line type="monotone" dataKey="ideal" stroke="var(--text-muted)" strokeDasharray="5 5" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                <Area type="monotone" dataKey="spent" stroke={emeraldHex} strokeWidth={2.2} fill="url(#anaEmeraldGrad)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 4. Graph Row 2: Collections Multi-Month Analytics (Moved cleanly from Collections!) */}
      <div className="m-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="text-[15px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Layers size={15} className="text-[var(--accent)]" />
              <span>Collections Multi-Month Trends</span>
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
              {collectionAnalytics.entryCount} tracked entries · All-time total:{" "}
              <strong className="text-[var(--text-primary)]">
                {formatMoney(collectionAnalytics.totalAllTime, state.currency, state.privacy_mode)}
              </strong>
            </div>
          </div>

          <GlassSelect
            value={selectedColId}
            onChange={setSelectedColId}
            className="!h-[34px] w-full sm:w-[210px] !text-xs"
            options={[
              { value: "all", label: "All Collections Combined" },
              ...state.collections.map((c) => ({
                value: c.id,
                label: c.name,
                dotColor: c.color,
              })),
            ]}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-4 items-stretch">
          <div className="m-elevated p-4 flex flex-col h-[240px]">
            <div className="flex items-center justify-between mb-2 shrink-0">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Monthly Collection Spend ({collectionAnalytics.monthlySeries.length} mo)
              </span>
              {collectionAnalytics.allowance > 0 && (
                <span className="text-[11px] text-[var(--amber)] font-medium tabular-nums">
                  Target: {formatMoney(collectionAnalytics.allowance, state.currency, state.privacy_mode)}
                </span>
              )}
            </div>
            <div className="flex-1 min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={collectionAnalytics.monthlySeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} hide={state.privacy_mode} />
                  <Tooltip
                    wrapperStyle={{ zIndex: 40, pointerEvents: "none" }}
                    cursor={barHoverCursor}
                    formatter={(val: number) => [
                      formatMoney(Math.round(val * 100), state.currency, state.privacy_mode),
                      "Collection Spend",
                    ]}
                    contentStyle={TOOLTIP_CONTENT_STYLE}
                    itemStyle={TOOLTIP_ITEM_STYLE}
                    labelStyle={TOOLTIP_LABEL_STYLE}
                  />
                  {collectionAnalytics.allowance > 0 && (
                    <ReferenceLine y={collectionAnalytics.allowance / 100} stroke={netAmberHex} strokeDasharray="4 4" />
                  )}
                  <Bar dataKey="spent" fill={emeraldHex} radius={[6, 6, 0, 0]} maxBarSize={34} activeBar={{ fillOpacity: 0.86 }} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="m-elevated p-4 flex flex-col justify-between h-[240px]">
            <div className="text-xs font-medium text-[var(--text-secondary)] mb-2 shrink-0">
              Top &amp; Repeat Collection Items
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
              {collectionAnalytics.topItems.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] py-10 text-center">
                  Log purchased items or import a CSV in Collections to visualize multi-month trends.
                </div>
              ) : (
                collectionAnalytics.topItems.map((entry) => {
                  const share =
                    collectionAnalytics.totalAllTime > 0
                      ? Math.round((entry.total / collectionAnalytics.totalAllTime) * 100)
                      : 0;
                  return (
                    <div key={entry.name} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[var(--text-primary)] truncate">
                          {entry.name}
                          {entry.count > 1 && (
                            <span className="ml-1.5 text-[10.5px] font-mono-code text-[var(--accent)]">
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
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 5. Graph Row 3: Spending by Day of Week + Wallet / Account Spend Share */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <div className="m-card p-5 h-[280px] flex flex-col">
          <div className="mb-3 shrink-0">
            <div className="text-[14.5px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <CalendarDays size={15} className="text-[var(--accent)]" />
              <span>Spending Pattern by Weekday</span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Which days of the week drive the most spending in {MONTHS_SHORT[activeMonth.month - 1]}
            </div>
          </div>
          <div className="flex-1 min-h-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weekdayData} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="day" tick={{ fill: "var(--text-muted)", fontSize: 11.5 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "var(--text-muted)", fontSize: 11 }} axisLine={false} tickLine={false} hide={state.privacy_mode} />
                <Tooltip
                  wrapperStyle={{ zIndex: 40, pointerEvents: "none" }}
                  cursor={barHoverCursor}
                  formatter={(v: number) => [
                    formatMoney(Math.round(v * 100), state.currency, state.privacy_mode),
                    "Spent",
                  ]}
                  contentStyle={TOOLTIP_CONTENT_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                />
                <Bar dataKey="spent" fill={spendBlueHex} radius={[6, 6, 0, 0]} maxBarSize={32} activeBar={{ fillOpacity: 0.86 }} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="m-card p-5 h-[280px] flex flex-col">
          <div className="mb-3 shrink-0">
            <div className="text-[14.5px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Wallet size={15} className="text-[var(--accent)]" />
              <span>Outflow by Wallet / Account</span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Distribution of debits across your wallets in {MONTHS_SHORT[activeMonth.month - 1]}
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
            {accountSpend.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)] py-12 text-center">
                No wallet outflows recorded for {MONTHS_SHORT[activeMonth.month - 1]}.
              </div>
            ) : (
              accountSpend.map((a) => {
                const pct = totalSpent > 0 ? Math.round((a.cents / totalSpent) * 100) : 0;
                return (
                  <div key={a.name} className="m-elevated p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--text-primary)]">{a.name}</span>
                      <span className="font-mono-code font-semibold text-[var(--text-primary)]">
                        {formatMoney(a.cents, state.currency, state.privacy_mode)}{" "}
                        <span className="text-[var(--text-muted)] font-normal">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[var(--bg-input)] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.max(3, pct)}%`, backgroundColor: a.color }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* 6. Graph Row 4: Category Limits vs. Actual + Daily Intensity Calendar & Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <div className="m-card p-5 h-[360px] flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
            <div className="flex items-center gap-2">
              <BarChart3 size={15} className="text-[var(--accent)]" />
              <span className="text-[14.5px] font-semibold">Category Limits vs. Actual</span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium ${
                  overCount > 0
                    ? "bg-[var(--red-soft)] text-[var(--red)]"
                    : "bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                }`}
              >
                {overCount > 0 ? `${overCount} over` : "Healthy"}
              </span>
            </div>

            <div className="h-[28px] p-0.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] inline-flex items-center shrink-0">
              {(
                [
                  ["all", `All (${categoryRows.length})`],
                  ["active", "Active"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCatFilter(key)}
                  className={`h-full px-2.5 rounded-[6px] text-[11px] font-medium cursor-pointer transition-colors ${
                    catFilter === key
                      ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 mb-3 shrink-0">
            <div className="m-elevated px-3 py-2">
              <div className="text-[10.5px] text-[var(--text-muted)]">Spent</div>
              <div className="text-[13px] font-semibold tabular-nums text-[var(--text-primary)] truncate">
                {formatMoney(totalSpent, state.currency, state.privacy_mode)}
              </div>
            </div>
            <div className="m-elevated px-3 py-2">
              <div className="text-[10.5px] text-[var(--text-muted)]">Total Caps</div>
              <div className="text-[13px] font-semibold tabular-nums text-[var(--text-primary)] truncate">
                {totalCapped > 0
                  ? formatMoney(totalCapped, state.currency, state.privacy_mode)
                  : "No caps"}
              </div>
            </div>
            <div className="m-elevated px-3 py-2">
              <div className="text-[10.5px] text-[var(--text-muted)]">Cap Left</div>
              <div
                className={`text-[13px] font-semibold tabular-nums truncate ${
                  totalCapped > 0 && totalCapped - totalCappedSpent < 0
                    ? "text-[var(--red)]"
                    : "text-[var(--text-primary)]"
                }`}
              >
                {totalCapped > 0
                  ? formatMoney(totalCapped - totalCappedSpent, state.currency, state.privacy_mode)
                  : "—"}
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
            {displayedCatRows.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                No active category spending this month.
              </p>
            ) : (
              displayedCatRows.map(({ cat, spent, limit, over, near, pct, barWidth }) => (
                <div
                  key={cat.id}
                  className="px-3 py-2 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[12.5px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="font-medium text-[var(--text-primary)] truncate">
                        {cat.name}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 ${
                          over
                            ? "bg-[var(--red-soft)] text-[var(--red)]"
                            : near
                            ? "bg-[var(--amber-soft)] text-[var(--amber)]"
                            : "bg-[var(--bg-card)] text-[var(--text-muted)]"
                        }`}
                      >
                        {limit > 0 ? (over ? `Over ${pct}%` : `${pct}%`) : `${pct}% share`}
                      </span>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <span className={`font-semibold ${over ? "text-[var(--red)]" : "text-[var(--text-primary)]"}`}>
                        {formatMoney(spent, state.currency, state.privacy_mode)}
                      </span>
                      {limit > 0 && (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {" "}
                          / {formatMoney(limit, state.currency, state.privacy_mode)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[var(--bg-input)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-500"
                      style={{
                        width: `${barWidth}%`,
                        backgroundColor: over
                          ? "var(--red)"
                          : limit > 0
                          ? "var(--accent)"
                          : "var(--text-secondary)",
                      }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="m-card p-5 min-h-[360px] sm:h-[360px] flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
            <span className="text-[14.5px] font-semibold">
              {MONTHS_SHORT[activeMonth.month - 1]} Daily Intensity &amp; Mix
            </span>
            <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums shrink-0">
              {hoveredDay !== null
                ? `${MONTHS_SHORT[activeMonth.month - 1]} ${hoveredDay + 1}: ${formatMoney(
                    Math.round((dailySpend[hoveredDay] || 0) * 100),
                    state.currency,
                    state.privacy_mode
                  )}`
                : `${noSpendDays} no-spend days`}
            </span>
          </div>

          <div className="flex-1 min-h-0 flex flex-col sm:flex-row items-center justify-between gap-5 sm:gap-4">
            <div className="space-y-1.5 w-full sm:w-auto max-w-[260px]">
              <div className="grid grid-cols-7 gap-1.5 text-center">
                {WEEKDAYS_INITIAL.map((w, idx) => (
                  <span key={idx} className="w-7 mx-auto text-[10px] font-medium text-[var(--text-muted)]">
                    {w}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: firstWeekday }).map((_, idx) => (
                  <div key={`pad-${idx}`} className="w-7 h-7 mx-auto" />
                ))}
                {dailySpend.map((val, i) => {
                  const intensity = val > 0 ? 0.25 + (val / maxDay) * 0.75 : 0;
                  const isToday = isCurrentMonth && i + 1 === todayDayNum;
                  return (
                    <div
                      key={i}
                      onMouseEnter={() => setHoveredDay(i)}
                      onMouseLeave={() => setHoveredDay(null)}
                      onClick={() => setHoveredDay((prev) => (prev === i ? null : i))}
                      title={`${MONTHS_SHORT[activeMonth.month - 1]} ${i + 1}: ${formatMoney(
                        Math.round(val * 100),
                        state.currency,
                        state.privacy_mode
                      )}`}
                      className={`w-7 h-7 mx-auto rounded-md flex items-center justify-center text-[10.5px] font-medium tabular-nums border transition-colors hover:border-[var(--accent)] cursor-pointer ${
                        isToday ? "ring-1 ring-[var(--accent)]" : "border-[var(--border-subtle)]"
                      }`}
                      style={{
                        backgroundColor:
                          val > 0
                            ? state.theme === "dark"
                              ? `rgba(16, 185, 129, ${intensity.toFixed(2)})`
                              : `rgba(5, 150, 105, ${intensity.toFixed(2)})`
                            : "var(--bg-elevated)",
                        color: val > 0 ? "#ffffff" : "var(--text-muted)",
                      }}
                    >
                      {i + 1}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="relative w-[176px] h-[176px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={
                      donutSlices.length > 0
                        ? donutSlices
                        : [{ name: "Empty", value: 1, color: "rgba(128,128,128,0.18)" }]
                    }
                    dataKey="value"
                    nameKey="name"
                    innerRadius={54}
                    outerRadius={78}
                    paddingAngle={donutSlices.length > 1 ? 3 : 0}
                    stroke="none"
                    isAnimationActive={false}
                  >
                    {(donutSlices.length > 0
                      ? donutSlices
                      : [{ name: "Empty", value: 1, color: "rgba(128,128,128,0.18)" }]
                    ).map((s, idx) => (
                      <Cell key={idx} fill={s.color} />
                    ))}
                  </Pie>
                  {donutSlices.length > 0 && (
                    <Tooltip
                      wrapperStyle={{ zIndex: 40, pointerEvents: "none" }}
                      formatter={(val: number) =>
                        formatMoney(Math.round(val * 100), state.currency, state.privacy_mode)
                      }
                      contentStyle={TOOLTIP_CONTENT_STYLE}
                      itemStyle={TOOLTIP_ITEM_STYLE}
                      labelStyle={TOOLTIP_LABEL_STYLE}
                    />
                  )}
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[10.5px] text-[var(--text-muted)]">Total</span>
                <span className="text-[13.5px] font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatMoney(totalSpent, state.currency, state.privacy_mode)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
