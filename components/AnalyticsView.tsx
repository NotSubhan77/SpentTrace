"use client";

import React, { useMemo, useState } from "react";
import {
  ResponsiveContainer,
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
} from "recharts";
import { Target, Repeat, Plus, Trash2, Check, Pencil, Zap, CheckCircle2 } from "lucide-react";
import {
  AppStatePayload,
  Cents,
  MonthKey,
  MONTHS_SHORT,
  SavingsGoal,
  Subscription,
  addMonths,
  daysInMonth,
  formatMoney,
  monthAsYm,
  monthEndDate,
  monthStartDate,
  parseMoneyInput,
} from "@/lib/types";
import { FormattedMarkdown, SpendTraceAiLogo, SpendTracePulseSvg } from "./BrandLogos";

interface AnalyticsViewProps {
  state: AppStatePayload;
  activeMonth: MonthKey;
  aiConclusion: string | null;
  aiBusy: boolean;
  onGenerateConclusion: () => Promise<void>;
  onAddGoalModal: () => void;
  onEditGoal: (g: SavingsGoal) => void;
  onAddGoalContrib: (g: SavingsGoal, delta: Cents) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
  onAddSubModal: () => void;
  onEditSub: (s: Subscription) => void;
  onPaySub: (s: Subscription) => Promise<void>;
  onToggleSubAutoPay: (s: Subscription) => Promise<void>;
  onDeleteSub: (id: string) => Promise<void>;
}

const VIBRANT_PALETTE = [
  "#a78bfa",
  "#818cf8",
  "#f472b6",
  "#fbbf24",
  "#2dd4bf",
  "#c084fc",
  "#fb7185",
  "#6366f1",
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

function vibrantSliceColor(hex: string | undefined, idx: number): string {
  const clean = (hex || "").trim().toLowerCase();
  if (!clean || GRAY_HEX.has(clean)) {
    return VIBRANT_PALETTE[idx % VIBRANT_PALETTE.length];
  }
  return hex!;
}

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

const TOOLTIP_CONTENT_STYLE: React.CSSProperties = {
  background: "var(--bg-card-solid)",
  border: "1px solid var(--border-strong)",
  borderRadius: "12px",
  fontSize: "12.5px",
  color: "var(--text-primary)",
  boxShadow: "var(--card-shadow)",
  backdropFilter: "blur(18px)",
};

const TOOLTIP_ITEM_STYLE: React.CSSProperties = {
  color: "var(--text-primary)",
  fontWeight: 600,
};

const TOOLTIP_LABEL_STYLE: React.CSSProperties = {
  color: "var(--text-secondary)",
  fontWeight: 700,
  marginBottom: "4px",
};

function CircularRing({ fraction, color }: { fraction: number; color: string }) {
  const clamped = Math.max(0, Math.min(1, fraction));
  const r = 21;
  const circ = 2 * Math.PI * r;
  const dash = circ * clamped;
  return (
    <div className="relative w-[52px] h-[52px] shrink-0 flex items-center justify-center">
      <svg width="52" height="52" className="-rotate-90">
        <circle
          cx="26"
          cy="26"
          r={r}
          fill="none"
          stroke="var(--bg-input)"
          strokeWidth="4.5"
        />
        <circle
          cx="26"
          cy="26"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circ}`}
          className="transition-all duration-500"
        />
      </svg>
      <span className="absolute text-[10.5px] font-bold text-[var(--text-primary)]">
        {Math.round(fraction * 100)}%
      </span>
    </div>
  );
}

export const AnalyticsView = React.memo(function AnalyticsView({
  state,
  activeMonth,
  aiConclusion,
  aiBusy,
  onGenerateConclusion,
  onAddGoalModal,
  onEditGoal,
  onAddGoalContrib,
  onDeleteGoal,
  onAddSubModal,
  onEditSub,
  onPaySub,
  onToggleSubAutoPay,
  onDeleteSub,
}: AnalyticsViewProps) {
  const [catFilter, setCatFilter] = useState<"all" | "active">("all");
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);
  const [goalInputs, setGoalInputs] = useState<Record<string, string>>({});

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

  const {
    grouped6m,
    dailySpend,
    dailyCum,
    catSpend,
    totalSpent,
    totalIncome,
    donutSlices,
  } = useMemo(() => {
    const daily = new Array<number>(days).fill(0);
    const byCat = new Map<string, Cents>();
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
          const idx = Math.max(0, Math.min(days - 1, (e.date % 100) - 1));
          daily[idx] += absAmt / 100;

          const linkedItem = e.linked_item_id ? itemLookup.get(e.linked_item_id) : null;
          const linkedCol = linkedItem ? colLookup.get(linkedItem.collection_id) : null;
          if (linkedCol) {
            const key = `col:${linkedCol.id}`;
            const prev = bySlice.get(key);
            bySlice.set(key, {
              name: linkedCol.name,
              color: linkedCol.color || "#CBD5E1",
              value: (prev?.value ?? 0) + absAmt / 100,
            });
          } else {
            const cat = catMap.get(e.category_id);
            const key = `cat:${e.category_id}`;
            const prev = bySlice.get(key);
            bySlice.set(key, {
              name: cat?.name ?? "Other",
              color: cat?.color ?? "#94A3B8",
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
        day: `D${i + 1}`,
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
      return {
        month: MONTHS_SHORT[mk.month - 1],
        income: Number((inc / 100).toFixed(2)),
        spent: Number((sp / 100).toFixed(2)),
      };
    });

    const slices = Array.from(bySlice.values())
      .filter((s) => s.value > 0)
      .sort((a, b) => b.value - a.value)
      .map((s, idx) => ({ ...s, color: vibrantSliceColor(s.color, idx) }));

    return {
      grouped6m: six,
      dailySpend: daily,
      dailyCum: cum,
      catSpend: byCat,
      totalSpent: spent,
      totalIncome: incTotal,
      donutSlices: slices,
    };
  }, [
    state.expenses,
    state.collections,
    state.collection_items,
    catMap,
    activeMonth,
    start,
    end,
    days,
    budget,
  ]);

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
        const barWidth = Math.min(100, pct);
        return { cat: c, spent, limit, over, near, pct, barWidth };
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

  // Detect whether each recurring bill is already paid in activeMonth
  const isSubPaidInMonth = (s: Subscription) => {
    if (s.paid_months && s.paid_months.includes(ym)) return true;
    return state.expenses.some(
      (e) =>
        e.date >= start &&
        e.date <= end &&
        e.amount < 0 &&
        e.title.toLowerCase() === s.name.toLowerCase() &&
        Math.abs(-e.amount - s.amount) <= 100
    );
  };

  const maxDay = Math.max(1, ...dailySpend);
  const noSpendDays = dailySpend.filter((d) => d === 0).length;
  const subTotal = state.subscriptions
    .filter((s) => s.active)
    .reduce((a, s) => a + s.amount, 0);
  const paidSubCount = state.subscriptions.filter((s) => isSubPaidInMonth(s)).length;

  const budgetPct = budget > 0 ? Math.round((totalSpent / budget) * 100) : 0;
  const topDriver = donutSlices[0];
  const todayDate = new Date();
  const isCurrentMonth =
    todayDate.getFullYear() === activeMonth.year &&
    todayDate.getMonth() + 1 === activeMonth.month;
  const todayDayNum = todayDate.getDate();

  return (
    <div className="space-y-3.5 pb-16">
      {/* 0. SpendTrace AI Conclusion Banner (Live Snapshot + Deep AI Verdict) */}
      <div className="m-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <SpendTraceAiLogo size={36} active={aiBusy} />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-bold text-[var(--text-primary)]">
                  SpendTrace AI Conclusion
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  {MONTHS_SHORT[activeMonth.month - 1]} {activeMonth.year}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {totalSpent === 0 && totalIncome === 0
                  ? `No spending recorded yet in ${MONTHS_SHORT[activeMonth.month - 1]} — budget stands at ${formatMoney(budget, state.currency, state.privacy_mode)}.`
                  : `Used ${budgetPct}% of your ${formatMoney(budget, state.currency, state.privacy_mode)} budget${
                      topDriver ? ` • Top driver: ${topDriver.name}` : ""
                    }${
                      subTotal > 0
                        ? ` • Recurring bills: ${formatMoney(subTotal, state.currency, state.privacy_mode)}/mo (${paidSubCount}/${state.subscriptions.length} paid)`
                        : ""
                    }.`}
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

      {/* Row 1: 6-Month Bars + Daily Burn Curve — EQUAL 300px height */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
        <div className="m-card p-5 h-[300px] flex flex-col">
          <div className="flex items-center justify-between mb-3 shrink-0">
            <span className="text-[15px] font-semibold">Income vs. Spending (6 Months)</span>
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[var(--green-soft)] text-[var(--green)]">
                Income
              </span>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)]">
                Spent
              </span>
            </div>
          </div>
          <div className="flex-1 min-h-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={grouped6m}
                barGap={6}
                margin={{ top: 6, right: 6, left: -18, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fill: "var(--text-muted)", fontSize: 11.5 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  hide={state.privacy_mode}
                />
                <Tooltip
                  wrapperStyle={{ zIndex: 40 }}
                  cursor={{
                    fill:
                      state.theme === "dark"
                        ? "rgba(255, 255, 255, 0.06)"
                        : "rgba(15, 23, 42, 0.05)",
                    radius: 8,
                  }}
                  formatter={(v: number, n: string) => [
                    formatMoney(Math.round(v * 100), state.currency, state.privacy_mode),
                    n === "income" ? "Income" : "Spent",
                  ]}
                  contentStyle={TOOLTIP_CONTENT_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                />
                <Bar
                  dataKey="income"
                  fill="#2dd4bf"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="spent"
                  fill={state.theme === "dark" ? "#a78bfa" : "#7c3aed"}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="m-card p-5 h-[300px] flex flex-col">
          <div className="flex items-center justify-between mb-3 shrink-0">
            <span className="text-[15px] font-semibold">
              {MONTHS_SHORT[activeMonth.month - 1]} Daily Burn Curve
            </span>
            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)]">
              Cumulative
            </span>
          </div>
          <div className="flex-1 min-h-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyCum} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="anaBurnGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor={state.theme === "dark" ? "#a78bfa" : "#7c3aed"}
                      stopOpacity={0.32}
                    />
                    <stop
                      offset="58%"
                      stopColor={state.theme === "dark" ? "#f472b6" : "#ec4899"}
                      stopOpacity={0.12}
                    />
                    <stop
                      offset="100%"
                      stopColor={state.theme === "dark" ? "#f472b6" : "#ec4899"}
                      stopOpacity={0.01}
                    />
                  </linearGradient>
                  <linearGradient id="anaBurnStroke" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#6366f1" />
                    <stop offset="50%" stopColor="#a855f7" />
                    <stop offset="100%" stopColor="#f472b6" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis
                  dataKey="day"
                  tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  hide={state.privacy_mode}
                />
                <Tooltip
                  wrapperStyle={{ zIndex: 40 }}
                  formatter={(v: number, n: string) => [
                    formatMoney(Math.round(v * 100), state.currency, state.privacy_mode),
                    n === "spent" ? "Cumulative" : "Ideal",
                  ]}
                  contentStyle={TOOLTIP_CONTENT_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                />
                <Line
                  type="monotone"
                  dataKey="ideal"
                  stroke="var(--text-muted)"
                  strokeDasharray="5 5"
                  strokeWidth={1.5}
                  dot={false}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="spent"
                  stroke="url(#anaBurnStroke)"
                  strokeWidth={2.4}
                  fill="url(#anaBurnGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 2: At-a-Glance Category Limits vs Actual + Weekday-Aligned Daily Heatmap & Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
        <div className="m-card p-5 h-[356px] flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-semibold">Category Limits vs. Actual</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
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
                  className={`h-full px-2.5 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-colors ${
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
              <div className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
                Spent
              </div>
              <div className="text-[13px] font-bold text-[var(--text-primary)] truncate">
                {formatMoney(totalSpent, state.currency, state.privacy_mode)}
              </div>
            </div>
            <div className="m-elevated px-3 py-2">
              <div className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
                Total Limits
              </div>
              <div className="text-[13px] font-bold text-[var(--text-primary)] truncate">
                {totalCapped > 0
                  ? formatMoney(totalCapped, state.currency, state.privacy_mode)
                  : "No caps"}
              </div>
            </div>
            <div className="m-elevated px-3 py-2">
              <div className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
                Cap Left
              </div>
              <div
                className={`text-[13px] font-bold truncate ${
                  totalCapped > 0 && totalCapped - totalCappedSpent < 0
                    ? "text-[var(--red)]"
                    : "text-[var(--text-primary)]"
                }`}
              >
                {totalCapped > 0
                  ? formatMoney(
                      totalCapped - totalCappedSpent,
                      state.currency,
                      state.privacy_mode
                    )
                  : "—"}
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
            {displayedCatRows.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                {catFilter === "active"
                  ? "No active category spending this month."
                  : "No spending categories yet."}
              </p>
            ) : (
              displayedCatRows.map(({ cat, spent, limit, over, near, pct, barWidth }) => {
                const diff = limit - spent;
                return (
                  <div
                    key={cat.id}
                    className="px-3 py-2 rounded-[11px] bg-[var(--bg-elevated)] border border-[var(--border-outer)] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[12.5px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0 border border-[var(--border-strong)]"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="font-semibold text-[var(--text-primary)] truncate">
                          {cat.name}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                            over
                              ? "bg-[var(--red-soft)] text-[var(--red)]"
                              : near
                              ? "bg-[var(--amber-soft)] text-[var(--amber)]"
                              : "bg-[var(--bg-card)] text-[var(--text-muted)]"
                          }`}
                        >
                          {limit > 0 ? (over ? `Over ${pct}%` : `${pct}%`) : "No cap"}
                        </span>
                      </div>

                      <div className="shrink-0 text-right">
                        <span
                          className={`font-bold ${
                            over ? "text-[var(--red)]" : "text-[var(--text-primary)]"
                          }`}
                        >
                          {formatMoney(spent, state.currency, state.privacy_mode)}
                        </span>
                        {limit > 0 ? (
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {" "}
                            / {formatMoney(limit, state.currency, state.privacy_mode)}
                          </span>
                        ) : (
                          spent > 0 && (
                            <span className="text-[11px] text-[var(--text-muted)]">
                              {" "}
                              ({pct}%)
                            </span>
                          )
                        )}
                      </div>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-[var(--bg-input)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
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

                    {limit > 0 && spent > 0 && (
                      <div className="text-[10.5px] text-[var(--text-muted)] flex justify-end">
                        {over
                          ? `Exceeded by ${formatMoney(-diff, state.currency, state.privacy_mode)}`
                          : `${formatMoney(diff, state.currency, state.privacy_mode)} remaining`}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="m-card p-4 sm:p-5 min-h-[356px] sm:h-[356px] flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
            <span className="text-[14.5px] sm:text-[15px] font-semibold">
              {MONTHS_SHORT[activeMonth.month - 1]} Daily Intensity Calendar
            </span>
            <span className="text-[11px] text-[var(--text-muted)] shrink-0">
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
                {WEEKDAYS.map((w, idx) => (
                  <span key={idx} className="w-7 sm:w-7 mx-auto text-[10px] font-bold text-[var(--text-muted)]">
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
                      className={`w-7 h-7 mx-auto rounded-md flex items-center justify-center text-[10.5px] font-semibold border transition-transform hover:scale-110 cursor-pointer ${
                        isToday ? "ring-1 ring-[var(--accent)]" : "border-[var(--border-subtle)]"
                      }`}
                      style={{
                        backgroundColor:
                          val > 0
                            ? state.theme === "dark"
                              ? `rgba(167, 139, 250, ${intensity.toFixed(2)})`
                              : `rgba(124, 58, 237, ${intensity.toFixed(2)})`
                            : "var(--bg-elevated)",
                        color:
                          val > 0
                            ? "#ffffff"
                            : "var(--text-muted)",
                      }}
                    >
                      {i + 1}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="relative w-[172px] h-[172px] shrink-0">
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
                    innerRadius={52}
                    outerRadius={76}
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
                <span className="text-[13.5px] font-bold text-[var(--text-primary)]">
                  {formatMoney(totalSpent, state.currency, state.privacy_mode)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Upgraded Savings Goals (Custom Deposits!) + Smart Recurring Bills (Auto-Pay & Paid Lock!) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
        <div className="m-card p-4 sm:p-5 lg:h-[360px] flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Target size={16} className="text-[var(--green)] shrink-0" />
              <span className="text-[15px] font-semibold truncate">Savings Goals</span>
            </div>
            <button
              type="button"
              onClick={onAddGoalModal}
              title="Add savings goal"
              className="m-btn-secondary !h-[32px] !px-3 !text-xs whitespace-nowrap shrink-0"
            >
              <Plus size={14} />
              <span>New Goal</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 lg:overflow-y-auto space-y-2.5 lg:pr-1">
            {state.goals.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-8 text-center">
                No savings goals yet — create one to track targets &amp; custom contributions.
              </p>
            ) : (
              state.goals.map((g) => {
                const frac = g.target_amount > 0 ? g.saved_amount / g.target_amount : 0;
                const remainingGoal = Math.max(0, g.target_amount - g.saved_amount);
                const reached = g.target_amount > 0 && g.saved_amount >= g.target_amount;
                const customVal = goalInputs[g.id] ?? "";

                return (
                  <div key={g.id} className="m-elevated p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <CircularRing fraction={frac} color={g.color} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[14px] font-bold truncate">{g.name}</span>
                            {reached && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--green-soft)] text-[var(--green)] shrink-0">
                                Reached!
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                            <strong className="text-[var(--text-primary)]">
                              {formatMoney(g.saved_amount, state.currency, state.privacy_mode)}
                            </strong>{" "}
                            of {formatMoney(g.target_amount, state.currency, state.privacy_mode)}
                            {!reached && (
                              <span className="text-[var(--text-muted)]">
                                {" "}
                                • {formatMoney(remainingGoal, state.currency, state.privacy_mode)} left
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onEditGoal(g)}
                          title="Edit savings goal"
                          className="m-icon-btn !w-7 !h-7"
                        >
                          <Pencil size={13.5} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteGoal(g.id)}
                          title="Delete goal"
                          className="m-icon-btn !w-7 !h-7 hover:!text-[var(--red)]"
                        >
                          <Trash2 size={13.5} />
                        </button>
                      </div>
                    </div>

                    {/* Linear progress bar */}
                    <div className="w-full h-1.5 rounded-full bg-[var(--bg-input)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.min(100, Math.round(frac * 100))}%`,
                          backgroundColor: g.color,
                        }}
                      />
                    </div>

                    {/* Full-width Quick Chips + Full-width Custom Contribution Row */}
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-1.5">
                        {[10000, 50000, 100000].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => onAddGoalContrib(g, amt)}
                            className="h-8 px-2 rounded-lg text-[11.5px] font-semibold bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
                          >
                            +{state.currency.trim()}
                            {amt / 100}
                          </button>
                        ))}
                      </div>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const parsed = parseMoneyInput(customVal);
                          if (parsed && parsed > 0) {
                            await onAddGoalContrib(g, parsed);
                            setGoalInputs((prev) => ({ ...prev, [g.id]: "" }));
                          }
                        }}
                        className="flex items-center gap-2 w-full"
                      >
                        <input
                          type="text"
                          value={customVal}
                          onChange={(e) =>
                            setGoalInputs((prev) => ({ ...prev, [g.id]: e.target.value }))
                          }
                          placeholder="Custom deposit amount..."
                          className="m-input !h-8 flex-1 min-w-0 !px-3 !text-xs !rounded-lg"
                        />
                        <button
                          type="submit"
                          className="h-8 px-3.5 rounded-lg text-xs font-semibold bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          + Add
                        </button>
                      </form>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="m-card p-4 sm:p-5 lg:h-[360px] flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Repeat size={16} className="text-[var(--accent)] shrink-0" />
                <span className="text-[15px] font-semibold truncate">Recurring Bills</span>
              </div>
              {state.subscriptions.length > 0 && (
                <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5 flex items-center gap-1.5">
                  <span>
                    {paidSubCount}/{state.subscriptions.length} paid
                  </span>
                  <span>•</span>
                  <span className="font-semibold text-[var(--accent)]">
                    {formatMoney(subTotal, state.currency, state.privacy_mode)}/mo
                  </span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onAddSubModal}
              title="Add recurring bill"
              className="m-btn-secondary !h-[32px] !px-3 !text-xs whitespace-nowrap shrink-0"
            >
              <Plus size={14} />
              <span>Add Bill</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 lg:overflow-y-auto space-y-2.5 lg:pr-1">
            {state.subscriptions.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-8 text-center">
                No recurring bills added — track rent, SaaS, utilities &amp; auto-pay dates here.
              </p>
            ) : (
              state.subscriptions.map((s) => {
                const paid = isSubPaidInMonth(s);
                const cat = catMap.get(s.category_id);
                const daysUntil = s.billing_day - todayDayNum;
                const dueLabel = paid
                  ? `Paid for ${MONTHS_SHORT[activeMonth.month - 1]}`
                  : isCurrentMonth
                  ? daysUntil === 0
                    ? "Due today"
                    : daysUntil > 0
                    ? `Due in ${daysUntil}d (Day ${s.billing_day})`
                    : `Overdue ${Math.abs(daysUntil)}d (Day ${s.billing_day})`
                  : `Day ${s.billing_day} every month`;

                return (
                  <div
                    key={s.id}
                    className={`m-elevated p-3.5 flex flex-col gap-2.5 transition-opacity ${
                      paid ? "opacity-90" : ""
                    }`}
                  >
                    {/* Top Row: Name + Category Badge + Right-Aligned Amount */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                            {s.name}
                          </span>
                          {cat && (
                            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)] whitespace-nowrap shrink-0">
                              {cat.name}
                            </span>
                          )}
                        </div>
                        <div
                          className={`text-[11.5px] mt-0.5 ${
                            paid
                              ? "text-[var(--green)] font-semibold"
                              : isCurrentMonth && daysUntil < 0
                              ? "text-[var(--red)] font-semibold"
                              : "text-[var(--text-muted)]"
                          }`}
                        >
                          {dueLabel}
                        </div>
                      </div>

                      <span className="text-[15px] font-bold text-[var(--text-primary)] shrink-0">
                        {formatMoney(s.amount, state.currency, state.privacy_mode)}
                      </span>
                    </div>

                    {/* Bottom Row: Auto-Pay Toggle + Pay/Paid + Edit + Delete */}
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                      <button
                        type="button"
                        onClick={() => onToggleSubAutoPay(s)}
                        title="Toggle automatic payment on billing day"
                        className={`h-[30px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          s.auto_pay
                            ? "bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]"
                            : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <Zap size={11} />
                        <span>{s.auto_pay ? "Auto-Pay On" : "Auto-Pay Off"}</span>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {paid ? (
                          <button
                            type="button"
                            disabled
                            title="Already paid for this month"
                            className="h-[30px] px-2.5 rounded-lg text-[11px] font-semibold bg-[var(--green-soft)] border border-[var(--green)]/35 text-[var(--green)] inline-flex items-center gap-1 whitespace-nowrap cursor-not-allowed"
                          >
                            <CheckCircle2 size={12.5} />
                            <span>Paid</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onPaySub(s)}
                            title={`Mark paid for ${MONTHS_SHORT[activeMonth.month - 1]}`}
                            className="h-[30px] px-3 rounded-lg text-[11px] font-semibold bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer hover:opacity-90"
                          >
                            <Check size={12.5} />
                            <span>Pay</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onEditSub(s)}
                          title="Edit recurring bill"
                          className="m-icon-btn !w-[30px] !h-[30px]"
                        >
                          <Pencil size={13.5} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSub(s.id)}
                          title="Remove"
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
      </div>
    </div>
  );
});
