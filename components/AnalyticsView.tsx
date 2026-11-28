"use client";

import React, { useMemo } from "react";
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
import { Target, Repeat, Plus, Trash2, Check, Pencil } from "lucide-react";
import {
  AppStatePayload,
  Category,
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
} from "@/lib/types";

interface AnalyticsViewProps {
  state: AppStatePayload;
  activeMonth: MonthKey;
  onAddGoalModal: () => void;
  onEditGoal: (g: SavingsGoal) => void;
  onAddGoalContrib: (g: SavingsGoal, delta: Cents) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
  onAddSubModal: () => void;
  onEditSub: (s: Subscription) => void;
  onPaySub: (s: Subscription) => Promise<void>;
  onDeleteSub: (id: string) => Promise<void>;
  onEditCategory: (c: Category) => void;
}

function CircularRing({ fraction, color }: { fraction: number; color: string }) {
  const clamped = Math.max(0, Math.min(1, fraction));
  const r = 20;
  const circ = 2 * Math.PI * r;
  const dash = circ * clamped;
  return (
    <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
      <svg width="48" height="48" className="-rotate-90">
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke="var(--bg-input)"
          strokeWidth="4.5"
        />
        <circle
          cx="24"
          cy="24"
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
        {Math.round(clamped * 100)}%
      </span>
    </div>
  );
}

export function AnalyticsView({
  state,
  activeMonth,
  onAddGoalModal,
  onEditGoal,
  onAddGoalContrib,
  onDeleteGoal,
  onAddSubModal,
  onEditSub,
  onPaySub,
  onDeleteSub,
  onEditCategory,
}: AnalyticsViewProps) {
  const ym = monthAsYm(activeMonth);
  const start = monthStartDate(activeMonth);
  const end = monthEndDate(activeMonth);
  const days = daysInMonth(activeMonth);
  const budget = state.monthly_budgets[ym] ?? state.default_monthly_budget;

  const { grouped6m, dailySpend, dailyCum, catSpend, totalSpent, donutSlices } = useMemo(() => {
    const daily = new Array<number>(days).fill(0);
    const byCat = new Map<string, Cents>();
    let spent = 0;

    for (const e of state.expenses) {
      if (e.date >= start && e.date <= end && e.amount < 0) {
        spent += -e.amount;
        byCat.set(e.category_id, (byCat.get(e.category_id) ?? 0) + -e.amount);
        const idx = Math.max(0, Math.min(days - 1, (e.date % 100) - 1));
        daily[idx] += -e.amount / 100;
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

    const slices = state.categories
      .map((c) => ({
        name: c.name,
        color: c.color,
        value: (byCat.get(c.id) ?? 0) / 100,
      }))
      .filter((s) => s.value > 0);

    return {
      grouped6m: six,
      dailySpend: daily,
      dailyCum: cum,
      catSpend: byCat,
      totalSpent: spent,
      donutSlices: slices,
    };
  }, [state.expenses, state.categories, activeMonth, start, end, days, budget]);

  // Optimized Category Limits vs. Actual: show ALL non-Income categories (including newly created ones!)
  const categoryRows = useMemo(() => {
    const rows = state.categories
      .filter((c) => c.name.toLowerCase() !== "income")
      .map((c) => {
        const spent = catSpend.get(c.id) ?? 0;
        const limit = c.monthly_limit ?? 0;
        const over = limit > 0 && spent > limit;
        const pct =
          limit > 0
            ? Math.round((spent / limit) * 100)
            : totalSpent > 0 && spent > 0
            ? Math.round((spent / totalSpent) * 100)
            : 0;
        const barWidth = Math.min(100, pct);
        return { cat: c, spent, limit, over, pct, barWidth };
      });

    // Sort: over-budget first -> active spend -> has limit -> newly created (0 spend, no limit)
    rows.sort((a, b) => {
      if (a.over !== b.over) return a.over ? -1 : 1;
      if (a.spent !== b.spent) return b.spent - a.spent;
      if ((a.limit > 0) !== (b.limit > 0)) return a.limit > 0 ? -1 : 1;
      return a.cat.name.localeCompare(b.cat.name);
    });
    return rows;
  }, [state.categories, catSpend, totalSpent]);

  const overCount = categoryRows.filter((r) => r.over).length;
  const maxDay = Math.max(1, ...dailySpend);
  const noSpendDays = dailySpend.filter((d) => d === 0).length;
  const subTotal = state.subscriptions
    .filter((s) => s.active)
    .reduce((a, s) => a + s.amount, 0);

  return (
    <div className="space-y-3.5 pb-24">
      {/* Row 1: 6-Month Bars + Daily Burn Curve — STRICTLY EQUAL 300px height! */}
      <div className="grid grid-cols-2 gap-3.5 items-stretch">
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
              <BarChart data={grouped6m} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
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
                  formatter={(v: number, n: string) => [
                    formatMoney(Math.round(v * 100), state.currency, state.privacy_mode),
                    n === "income" ? "Income" : "Spent",
                  ]}
                  contentStyle={{
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-strong)",
                    borderRadius: "10px",
                    fontSize: "12px",
                  }}
                />
                <Bar
                  dataKey="income"
                  fill={state.theme === "dark" ? "#f8fafc" : "#0f172a"}
                  radius={[5, 5, 0, 0]}
                  maxBarSize={22}
                />
                <Bar
                  dataKey="spent"
                  fill={state.theme === "dark" ? "#64748b" : "#94a3b8"}
                  radius={[5, 5, 0, 0]}
                  maxBarSize={22}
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
                    <stop offset="0%" stopColor={state.theme === "dark" ? "#f8fafc" : "#0f172a"} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={state.theme === "dark" ? "#f8fafc" : "#0f172a"} stopOpacity={0.01} />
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
                  formatter={(v: number, n: string) => [
                    formatMoney(Math.round(v * 100), state.currency, state.privacy_mode),
                    n === "spent" ? "Cumulative" : "Ideal",
                  ]}
                  contentStyle={{
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-strong)",
                    borderRadius: "10px",
                    fontSize: "12px",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="ideal"
                  stroke="var(--text-muted)"
                  strokeDasharray="5 5"
                  strokeWidth={1.5}
                  dot={false}
                />
                <Area
                  type="monotone"
                  dataKey="spent"
                  stroke={state.theme === "dark" ? "#f8fafc" : "#0f172a"}
                  strokeWidth={2.2}
                  fill="url(#anaBurnGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 2: Optimized Category Limits vs Actual + Daily Heatmap & Donut — STRICTLY EQUAL 340px height! */}
      <div className="grid grid-cols-2 gap-3.5 items-stretch">
        <div className="m-card p-5 h-[340px] flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
            <div>
              <span className="text-[15px] font-semibold">Category Limits vs. Actual</span>
              <span className="ml-2 text-[11px] text-[var(--text-muted)]">
                {categoryRows.length} categories
              </span>
            </div>
            {overCount > 0 ? (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[var(--red-soft)] text-[var(--red)]">
                {overCount} over limit
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                All within limits
              </span>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
            {categoryRows.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                No spending categories yet. Create one in Settings.
              </p>
            ) : (
              categoryRows.map(({ cat, spent, limit, over, pct, barWidth }) => {
                const diff = limit - spent;
                return (
                  <div
                    key={cat.id}
                    className="m-elevated px-3.5 py-2.5 space-y-2 transition-colors hover:border-[var(--border-strong)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-[var(--border-strong)]"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                          {cat.name}
                        </span>
                        {limit > 0 ? (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                              over
                                ? "bg-[var(--red-soft)] text-[var(--red)]"
                                : "bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                            }`}
                          >
                            {pct}%
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-muted)] shrink-0">
                            No limit
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <span
                            className={`text-[12.5px] font-bold ${
                              over ? "text-[var(--red)]" : "text-[var(--text-primary)]"
                            }`}
                          >
                            {formatMoney(spent, state.currency, state.privacy_mode)}
                          </span>
                          {limit > 0 && (
                            <span className="text-[11.5px] text-[var(--text-muted)]">
                              {" "}
                              / {formatMoney(limit, state.currency, state.privacy_mode)}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onEditCategory(cat)}
                          title="Edit category limit"
                          className="m-icon-btn !w-7 !h-7"
                        >
                          <Pencil size={12.5} />
                        </button>
                      </div>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-[var(--bg-card)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${barWidth}%`,
                          backgroundColor: over ? "var(--red)" : "var(--accent)",
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
                      <span>
                        {limit > 0
                          ? over
                            ? `Over budget by ${formatMoney(-diff, state.currency, state.privacy_mode)}`
                            : `${formatMoney(diff, state.currency, state.privacy_mode)} left this month`
                          : spent > 0
                          ? `${pct}% of monthly spending`
                          : "Ready to track — click pencil to set a limit"}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="m-card p-5 h-[340px] flex flex-col">
          <div className="flex items-center justify-between mb-3 shrink-0">
            <span className="text-[15px] font-semibold">
              {MONTHS_SHORT[activeMonth.month - 1]} Daily Intensity Heatmap
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              {noSpendDays} no-spend days
            </span>
          </div>

          <div className="flex-1 min-h-0 flex items-center justify-between gap-4">
            <div className="grid grid-cols-7 gap-1.5">
              {dailySpend.map((val, i) => {
                const intensity = val > 0 ? 0.25 + (val / maxDay) * 0.75 : 0;
                return (
                  <div
                    key={i}
                    title={`Day ${i + 1}: ${formatMoney(
                      Math.round(val * 100),
                      state.currency,
                      state.privacy_mode
                    )}`}
                    className="w-7 h-7 rounded-md flex items-center justify-center text-[10.5px] font-semibold border border-[var(--border-subtle)] transition-transform hover:scale-110"
                    style={{
                      backgroundColor:
                        val > 0
                          ? state.theme === "dark"
                            ? `rgba(248, 250, 252, ${intensity.toFixed(2)})`
                            : `rgba(15, 23, 42, ${intensity.toFixed(2)})`
                          : "var(--bg-elevated)",
                      color:
                        val > 0
                          ? state.theme === "dark"
                            ? "#090a0d"
                            : "#ffffff"
                          : "var(--text-muted)",
                    }}
                  >
                    {i + 1}
                  </div>
                );
              })}
            </div>

            <div className="relative w-[166px] h-[166px] shrink-0">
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
                    innerRadius={50}
                    outerRadius={74}
                    paddingAngle={donutSlices.length > 1 ? 3 : 0}
                    stroke="none"
                  >
                    {(donutSlices.length > 0
                      ? donutSlices
                      : [{ name: "Empty", value: 1, color: "rgba(128,128,128,0.18)" }]
                    ).map((s, idx) => (
                      <Cell key={idx} fill={s.color} />
                    ))}
                  </Pie>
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

      {/* Row 3: Savings Goals + Recurring Bills — STRICTLY EQUAL 320px height, WITH EDIT BUTTONS! */}
      <div className="grid grid-cols-2 gap-3.5 items-stretch">
        <div className="m-card p-5 h-[320px] flex flex-col">
          <div className="flex items-center justify-between mb-3 shrink-0">
            <div className="flex items-center gap-2">
              <Target size={16} className="text-[var(--green)]" />
              <span className="text-[15px] font-semibold">Savings Goals</span>
            </div>
            <button
              type="button"
              onClick={onAddGoalModal}
              title="Add savings goal"
              className="m-icon-btn !w-8 !h-8 !text-[var(--green)]"
            >
              <Plus size={16} />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
            {state.goals.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No savings goals yet.</p>
            ) : (
              state.goals.map((g) => {
                const frac = g.target_amount > 0 ? g.saved_amount / g.target_amount : 0;
                return (
                  <div
                    key={g.id}
                    className="m-elevated p-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <CircularRing fraction={frac} color={g.color} />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold truncate">{g.name}</div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          {formatMoney(g.saved_amount, state.currency, state.privacy_mode)} of{" "}
                          {formatMoney(g.target_amount, state.currency, state.privacy_mode)}
                        </div>
                        {g.note && (
                          <div className="text-[10.5px] text-[var(--text-muted)] truncate mt-0.5">
                            {g.note}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onAddGoalContrib(g, 10000)}
                        className="h-8 px-2.5 rounded-lg text-xs font-semibold bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--accent)] cursor-pointer transition-colors"
                      >
                        +{state.currency}100
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditGoal(g)}
                        title="Edit savings goal"
                        className="m-icon-btn !w-8 !h-8"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteGoal(g.id)}
                        title="Delete goal"
                        className="m-icon-btn !w-8 !h-8 hover:!text-[var(--red)]"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="m-card p-5 h-[320px] flex flex-col">
          <div className="flex items-center justify-between mb-3 shrink-0">
            <div className="flex items-center gap-2">
              <Repeat size={16} className="text-[var(--accent)]" />
              <span className="text-[15px] font-semibold">Recurring Bills</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-[var(--accent-soft)] text-[var(--accent)]">
                {formatMoney(subTotal, state.currency, state.privacy_mode)}/mo
              </span>
              <button
                type="button"
                onClick={onAddSubModal}
                title="Add recurring bill"
                className="m-icon-btn !w-8 !h-8 !text-[var(--accent)]"
              >
                <Plus size={16} />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
            {state.subscriptions.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No recurring bills added.</p>
            ) : (
              state.subscriptions.map((s) => (
                <div
                  key={s.id}
                  className="m-elevated px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold truncate">{s.name}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Day {s.billing_day} every month
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[14px] font-bold mr-1">
                      {formatMoney(s.amount, state.currency, state.privacy_mode)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onPaySub(s)}
                      title="Log as paid in current month"
                      className="m-icon-btn !w-8 !h-8 !text-[var(--green)]"
                    >
                      <Check size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditSub(s)}
                      title="Edit recurring bill"
                      className="m-icon-btn !w-8 !h-8"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSub(s.id)}
                      title="Remove"
                      className="m-icon-btn !w-8 !h-8 hover:!text-[var(--red)]"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
