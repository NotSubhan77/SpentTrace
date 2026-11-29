"use client";

import React, { useState, useMemo } from "react";
import { GlassSelect } from "./GlassSelect";
import CountUp from "./react-bits/CountUp";
import SpotlightCard from "./react-bits/SpotlightCard";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Line,
} from "recharts";
import {
  Pencil,
  Briefcase,
  Plus,
  ChevronRight,
  TrendingUp,
  Layers,
  ReceiptText,
  ScanLine,
} from "lucide-react";
import { SpendTracePulseSvg } from "./BrandLogos";
import {
  AppStatePayload,
  Category,
  Cents,
  Expense,
  MonthKey,
  MONTHS_SHORT,
  TabId,
  daysInMonth,
  formatIntDatePretty,
  formatMoney,
  monthAsYm,
  monthEndDate,
  monthStartDate,
  parseMoneyInput,
  todayIntDate,
  currentMonthKey,
} from "@/lib/types";

interface DashboardViewProps {
  state: AppStatePayload;
  activeMonth: MonthKey;
  onEditMonthBudget: () => void;
  onMagicLog: (sentence: string) => Promise<void>;
  magicStatus: string | null;
  aiBusy: boolean;
  onQuickAddExpense: (exp: Expense) => Promise<void>;
  onError: (msg: string) => void;
  onJumpTab: (tab: TabId) => void;
  onJumpCollection: (id: string) => void;
  onOpenReceiptScanner: (defaultCredit?: boolean) => void;
}

const VIBRANT_SLICE_COLORS = [
  "#10b981",
  "#60a5fa",
  "#f59e0b",
  "#fb7185",
  "#2dd4bf",
  "#a8a29e",
  "#38bdf8",
  "#818cf8",
];

const GRAYSCALE_HEX = new Set([
  "#f8fafc",
  "#e2e8f0",
  "#cbd5e1",
  "#94a3b8",
  "#64748b",
  "#475569",
  "#334155",
  "#1e293b",
]);

function livelySliceColor(hex: string | undefined, idx: number): string {
  const clean = (hex || "").trim().toLowerCase();
  if (!clean || GRAYSCALE_HEX.has(clean)) {
    return VIBRANT_SLICE_COLORS[idx % VIBRANT_SLICE_COLORS.length];
  }
  return hex!;
}

export const DashboardView = React.memo(function DashboardView({
  state,
  activeMonth,
  onEditMonthBudget,
  onMagicLog,
  magicStatus,
  aiBusy,
  onQuickAddExpense,
  onError,
  onJumpTab,
  onJumpCollection,
  onOpenReceiptScanner,
}: DashboardViewProps) {
  const [magicInput, setMagicInput] = useState("");
  const [mobileLogMode, setMobileLogMode] = useState<"ai" | "manual">("ai");
  const [isIncome, setIsIncome] = useState(false);
  const [title, setTitle] = useState("");
  const [amountStr, setAmountStr] = useState("");
  const [categoryId, setCategoryId] = useState(
    () =>
      state.categories.find((c) => c.name !== "Income")?.id ??
      state.categories[0]?.id ??
      ""
  );
  const [taxDeductible, setTaxDeductible] = useState(false);

  const ym = monthAsYm(activeMonth);
  const start = monthStartDate(activeMonth);
  const end = monthEndDate(activeMonth);
  const budget = state.monthly_budgets[ym] ?? state.default_monthly_budget;

  const { spent, income, catBreakdown, dailyPace, recent } = useMemo(() => {
    let sp = 0;
    let inc = 0;
    const bySlice = new Map<string, { name: string; color: string; amount: Cents }>();
    const days = daysInMonth(activeMonth);
    const daily = new Array<number>(days).fill(0);
    const monthExps: Expense[] = [];

    const catLookup = new Map<string, Category>(state.categories.map((c) => [c.id, c]));
    const colLookup = new Map(state.collections.map((c) => [c.id, c]));
    const itemLookup = new Map(state.collection_items.map((i) => [i.id, i]));

    for (const e of state.expenses) {
      if (e.date >= start && e.date <= end) {
        monthExps.push(e);
        if (e.amount < 0) {
          const absAmt = -e.amount;
          sp += absAmt;
          const dayIdx = Math.max(0, Math.min(days - 1, (e.date % 100) - 1));
          daily[dayIdx] += absAmt / 100;

          // If expense is linked to a Collection item, show the Collection name in the Pie Chart!
          const linkedItem = e.linked_item_id ? itemLookup.get(e.linked_item_id) : null;
          const linkedCol = linkedItem ? colLookup.get(linkedItem.collection_id) : null;
          if (linkedCol) {
            const key = `col:${linkedCol.id}`;
            const prev = bySlice.get(key);
            bySlice.set(key, {
              name: linkedCol.name,
              color: linkedCol.color || "#CBD5E1",
              amount: (prev?.amount ?? 0) + absAmt,
            });
          } else {
            const cat = catLookup.get(e.category_id);
            const key = `cat:${e.category_id}`;
            const prev = bySlice.get(key);
            bySlice.set(key, {
              name: cat?.name ?? "Other",
              color: cat?.color ?? "#94A3B8",
              amount: (prev?.amount ?? 0) + absAmt,
            });
          }
        } else {
          inc += e.amount;
        }
      }
    }

    const breakdown = Array.from(bySlice.entries())
      .map(([id, s]) => ({
        id,
        name: s.name,
        color: s.color,
        amount: s.amount,
        value: s.amount / 100,
      }))
      .sort((a, b) => b.amount - a.amount)
      .map((s, idx) => ({ ...s, color: livelySliceColor(s.color, idx) }));

    let cum = 0;
    const idealStep = budget > 0 ? budget / 100 / days : 0;
    const pace = daily.map((d, i) => {
      cum += d;
      return {
        day: `D${i + 1}`,
        spent: Number(cum.toFixed(2)),
        ideal: Number((idealStep * (i + 1)).toFixed(2)),
      };
    });

    return {
      spent: sp,
      income: inc,
      catBreakdown: breakdown,
      dailyPace: pace,
      recent: monthExps.slice(0, 10),
    };
  }, [
    state.expenses,
    state.categories,
    state.collections,
    state.collection_items,
    activeMonth,
    start,
    end,
    budget,
  ]);

  const remaining = budget - spent;
  const pct = budget > 0 ? Math.min(1.5, spent / budget) : 0;
  const pctBar = Math.min(100, Math.round(pct * 100));
  const barColor =
    pct > 1 ? "var(--red)" : pct > 0.8 ? "var(--amber)" : "var(--green)";

  const catMap = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories]
  );

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    const parsed = parseMoneyInput(amountStr);
    if (!trimmed || parsed === null || parsed <= 0) {
      onError("Enter both a title and a valid amount (e.g. 24.50)");
      return;
    }
    const chosenCat = isIncome
      ? state.categories.find((c) => c.name === "Income")?.id ?? categoryId
      : categoryId || state.categories[0]?.id || "";
    const cur = currentMonthKey();
    const date =
      activeMonth.year === cur.year && activeMonth.month === cur.month
        ? todayIntDate()
        : start + 14;
    await onQuickAddExpense({
      id: crypto.randomUUID(),
      title: trimmed,
      category_id: chosenCat,
      amount: isIncome ? parsed : -parsed,
      date,
      notes: "",
      linked_item_id: null,
      tax_deductible: taxDeductible,
      account_id: state.accounts[0]?.id ?? "acc_main",
      project: "",
      reimbursable: false,
    });
    setTitle("");
    setAmountStr("");
    setTaxDeductible(false);
  };

  return (
    <div className="space-y-3.5 pb-24">
      {/* 1. Symmetrical Hero KPI Cards with subtle React Bits Spotlight & CountUp */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 md:gap-3.5 items-stretch">
        <SpotlightCard
          theme={state.theme === "light" ? "light" : "dark"}
          intensity={0.09}
          borderGlow={0.28}
          spotlightSize={220}
          flare={false}
          style={
            {
              "--spotlight-card-surface": "var(--glass-card-bg)",
              "--spotlight-card-border": "var(--border-outer)",
              "--spotlight-card-shadow": "var(--card-shadow)",
            } as React.CSSProperties
          }
          className="!rounded-[16px] !p-3.5 sm:!p-5 flex flex-col justify-between min-h-[104px] sm:min-h-[132px]"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11.5px] sm:text-[12.5px] font-medium text-[var(--text-secondary)] truncate">
              {MONTHS_SHORT[activeMonth.month - 1]} Budget
            </span>
            <button
              type="button"
              onClick={onEditMonthBudget}
              title="Edit monthly budget"
              className="m-icon-btn !w-7 !h-7 shrink-0"
            >
              <Pencil size={13} />
            </button>
          </div>
          <div className="text-[20px] sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)] my-0.5 sm:my-1 truncate tabular-nums">
            {state.privacy_mode ? (
              formatMoney(budget, state.currency, true)
            ) : (
              <CountUp
                to={Math.abs(budget) / 100}
                prefix={`${budget < 0 ? "-" : ""}${state.currency}`}
                decimals={2}
                separator=","
                duration={0.55}
                easing="expo"
                trigger="load"
                className="tabular-nums"
              />
            )}
          </div>
          <div className="text-[11px] sm:text-xs text-[var(--text-muted)] truncate tabular-nums">
            Income: {formatMoney(income, state.currency, state.privacy_mode)}
          </div>
        </SpotlightCard>

        <SpotlightCard
          theme={state.theme === "light" ? "light" : "dark"}
          intensity={0.09}
          borderGlow={0.28}
          spotlightSize={220}
          flare={false}
          style={
            {
              "--spotlight-card-surface": "var(--glass-card-bg)",
              "--spotlight-card-border": "var(--border-outer)",
              "--spotlight-card-shadow": "var(--card-shadow)",
            } as React.CSSProperties
          }
          className="!rounded-[16px] !p-3.5 sm:!p-5 flex flex-col justify-between min-h-[104px] sm:min-h-[132px]"
        >
          <div className="flex items-center justify-between h-7">
            <span className="text-[11.5px] sm:text-[12.5px] font-medium text-[var(--text-secondary)] truncate">
              Spent in {MONTHS_SHORT[activeMonth.month - 1]}
            </span>
          </div>
          <div className="text-[20px] sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)] my-0.5 sm:my-1 truncate tabular-nums">
            {state.privacy_mode ? (
              formatMoney(spent, state.currency, true)
            ) : (
              <CountUp
                to={Math.abs(spent) / 100}
                prefix={`${spent < 0 ? "-" : ""}${state.currency}`}
                decimals={2}
                separator=","
                duration={0.55}
                easing="expo"
                trigger="load"
                className="tabular-nums"
              />
            )}
          </div>
          <div className="text-[11px] sm:text-xs font-medium truncate tabular-nums" style={{ color: barColor }}>
            {Math.round(pct * 100)}% of budget used
          </div>
        </SpotlightCard>

        <SpotlightCard
          theme={state.theme === "light" ? "light" : "dark"}
          intensity={0.09}
          borderGlow={0.28}
          spotlightSize={220}
          flare={false}
          style={
            {
              "--spotlight-card-surface": "var(--glass-card-bg)",
              "--spotlight-card-border": "var(--border-outer)",
              "--spotlight-card-shadow": "var(--card-shadow)",
            } as React.CSSProperties
          }
          className="col-span-2 sm:col-span-1 !rounded-[16px] !p-4 sm:!p-5 flex flex-col justify-between min-h-[108px] sm:min-h-[132px]"
        >
          <div className="flex items-center justify-between h-7">
            <span className="text-[12px] sm:text-[12.5px] font-medium text-[var(--text-secondary)]">
              Remaining
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${
                remaining >= 0
                  ? "bg-[var(--green-soft)] text-[var(--green)]"
                  : "bg-[var(--red-soft)] text-[var(--red)]"
              }`}
            >
              {remaining >= 0 ? "On track" : "Over budget"}
            </span>
          </div>
          <div
            className={`text-[24px] sm:text-[26px] font-semibold tracking-tight my-1 truncate tabular-nums ${
              remaining >= 0 ? "text-[var(--green)]" : "text-[var(--red)]"
            }`}
          >
            {state.privacy_mode ? (
              formatMoney(remaining, state.currency, true)
            ) : (
              <CountUp
                to={Math.abs(remaining) / 100}
                prefix={`${remaining < 0 ? "-" : ""}${state.currency}`}
                decimals={2}
                separator=","
                duration={0.6}
                easing="expo"
                trigger="load"
                className="tabular-nums"
              />
            )}
          </div>
          <div className="w-full h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-500 ease-out"
              style={{ width: `${pctBar}%`, backgroundColor: barColor }}
            />
          </div>
        </SpotlightCard>
      </div>

      {/* Mobile Quick Log Mode Switcher (shows 1 clean card at a time on phone; both visible on Desktop!) */}
      <div className="md:hidden h-[36px] p-1 rounded-[12px] glass-pill grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={() => setMobileLogMode("ai")}
          className={`rounded-[8px] text-xs font-semibold cursor-pointer transition-colors ${
            mobileLogMode === "ai"
              ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] shadow-sm"
              : "text-[var(--text-secondary)]"
          }`}
        >
          AI &amp; Scan Receipt
        </button>
        <button
          type="button"
          onClick={() => setMobileLogMode("manual")}
          className={`rounded-[8px] text-xs font-semibold cursor-pointer transition-colors ${
            mobileLogMode === "manual"
              ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] shadow-sm"
              : "text-[var(--text-secondary)]"
          }`}
        >
          Manual Quick Log
        </button>
      </div>

      {/* 2. SpendTrace AI Natural-Language Quick Log */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!magicInput.trim() || aiBusy) return;
          const s = magicInput;
          setMagicInput("");
          await onMagicLog(s);
        }}
        className={`m-card px-3.5 sm:px-4 py-3 ${mobileLogMode === "ai" ? "block" : "hidden md:block"}`}
      >
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <div className="relative w-full sm:flex-1 min-w-0">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] pointer-events-none">
              <SpendTracePulseSvg size={15} />
            </span>
            <input
              type="text"
              value={magicInput}
              onChange={(e) => setMagicInput(e.target.value)}
              placeholder='AI quick log: "Coffee 120, Uber 250"'
              className="m-input w-full !pl-9"
            />
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => onOpenReceiptScanner(isIncome)}
              title="Scan Receipt or UPI Screenshot with AI Vision"
              className="m-btn-secondary flex-1 sm:flex-none shrink-0"
            >
              <ScanLine size={15} className="text-[var(--accent)]" />
              <span>Scan</span>
            </button>
            <button type="submit" disabled={aiBusy} className="m-btn-primary flex-1 sm:flex-none shrink-0">
              <SpendTracePulseSvg size={15} />
              <span>{aiBusy ? "Parsing..." : "AI Log"}</span>
            </button>
          </div>
        </div>
        {magicStatus && (
          <div className="mt-2 text-xs font-medium text-[var(--accent)]">{magicStatus}</div>
        )}
      </form>

      {/* 3. Manual Quick Log Bar (Clean Mobile Stack + Pixel-Exact Desktop Row!) */}
      <form
        onSubmit={handleManualSubmit}
        className={`m-card px-3.5 sm:px-4 py-3 ${mobileLogMode === "manual" ? "block" : "hidden md:block"}`}
      >
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
          {/* Segmented Out | In Toggle */}
          <div className="h-[38px] p-1 rounded-[10px] bg-[var(--bg-input)] border border-[var(--border-subtle)] inline-flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setIsIncome(false);
                const incId = state.categories.find((c) => c.name.toLowerCase() === "income")?.id;
                if (categoryId === incId) {
                  setCategoryId(
                    state.categories.find((c) => c.name.toLowerCase() !== "income")?.id ??
                      state.categories[0]?.id ??
                      ""
                  );
                }
              }}
              className={`h-full px-3 rounded-[7px] text-xs font-semibold cursor-pointer transition-colors ${
                !isIncome
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] shadow-sm"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Out
            </button>
            <button
              type="button"
              onClick={() => {
                setIsIncome(true);
                const incId = state.categories.find((c) => c.name.toLowerCase() === "income")?.id;
                if (incId) setCategoryId(incId);
              }}
              className={`h-full px-3 rounded-[7px] text-xs font-semibold cursor-pointer transition-colors ${
                isIncome
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] shadow-sm"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              In
            </button>
          </div>

          <input
            type="text"
            value={amountStr}
            onChange={(e) => setAmountStr(e.target.value)}
            placeholder="Amount"
            className="m-input flex-1 sm:flex-none sm:w-[112px] min-w-[90px]"
          />

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title or store..."
            className="m-input w-full sm:w-auto sm:flex-1 sm:min-w-[160px] order-first sm:order-none"
          />

          <GlassSelect
            value={categoryId}
            onChange={setCategoryId}
            className="flex-1 sm:flex-none sm:w-[172px] min-w-[128px]"
            options={state.categories.map((c) => ({
              value: c.id,
              label: c.name,
              dotColor: c.color,
            }))}
          />

          <button
            type="button"
            onClick={() => setTaxDeductible((v) => !v)}
            title="Mark as Business / Tax-Deductible"
            className={`w-[38px] h-[38px] rounded-[10px] flex items-center justify-center border cursor-pointer transition-colors shrink-0 ${
              taxDeductible
                ? "bg-[var(--amber-soft)] border-[var(--amber)]/50 text-[var(--amber)]"
                : "bg-[var(--bg-input)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Briefcase size={16} />
          </button>

          <button type="submit" className="m-btn-primary shrink-0">
            <Plus size={15} />
            <span>Log</span>
          </button>
        </div>
      </form>

      {/* 4. Symmetrical 2-Column Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
        <div className="m-card p-4 sm:p-5 min-h-[260px] sm:h-[296px] flex flex-col">
          <div className="flex items-center justify-between mb-3 shrink-0">
            <span className="text-[15px] font-semibold text-[var(--text-primary)]">
              Spending Breakdown
            </span>
            <button
              type="button"
              onClick={() => onJumpTab("analytics")}
              className="m-icon-btn !w-8 !h-8"
              title="Open full Analytics"
            >
              <TrendingUp size={15} />
            </button>
          </div>

          <div className="flex-1 min-h-0 flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6 px-2">
            <div className="relative w-[178px] h-[178px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={
                      catBreakdown.length > 0
                        ? catBreakdown
                        : [{ name: "Empty", value: 1, color: "rgba(255,255,255,0.08)" }]
                    }
                    dataKey="value"
                    nameKey="name"
                    innerRadius={56}
                    outerRadius={82}
                    paddingAngle={catBreakdown.length > 1 ? 3 : 0}
                    stroke="none"
                    isAnimationActive={false}
                  >
                    {(catBreakdown.length > 0
                      ? catBreakdown
                      : [{ name: "Empty", value: 1, color: "rgba(128,128,128,0.18)" }]
                    ).map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  {catBreakdown.length > 0 && (
                    <Tooltip
                      wrapperStyle={{ zIndex: 40, pointerEvents: "none" }}
                      formatter={(val: number) =>
                        formatMoney(Math.round(val * 100), state.currency, state.privacy_mode)
                      }
                      contentStyle={{
                        background: "var(--bg-card-solid)",
                        border: "1px solid var(--border-strong)",
                        borderRadius: "12px",
                        fontSize: "12.5px",
                        color: "var(--text-primary)",
                        boxShadow: "var(--card-shadow)",
                        backdropFilter: "blur(18px)",
                      }}
                      itemStyle={{
                        color: "var(--text-primary)",
                        fontWeight: 600,
                      }}
                      labelStyle={{
                        color: "var(--text-secondary)",
                        fontWeight: 600,
                      }}
                    />
                  )}
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[11px] text-[var(--text-muted)]">Spent</span>
                <span className="text-[14px] font-bold text-[var(--text-primary)]">
                  {formatMoney(spent, state.currency, state.privacy_mode)}
                </span>
              </div>
            </div>

            <div className="flex-1 min-w-0 max-w-[260px] space-y-2 overflow-y-auto max-h-[210px] pr-1">
              {catBreakdown.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No expenses logged this month.</p>
              ) : (
                catBreakdown.slice(0, 6).map((c) => {
                  const share = spent > 0 ? Math.round((c.amount / spent) * 100) : 0;
                  return (
                    <div
                      key={c.id}
                      className="m-elevated px-3 py-2 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[12.5px]">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 border border-[var(--border-strong)]"
                            style={{ backgroundColor: c.color }}
                          />
                          <span className="font-semibold truncate text-[var(--text-primary)]">
                            {c.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-bold text-[var(--text-primary)]">
                            {formatMoney(c.amount, state.currency, state.privacy_mode)}
                          </span>
                          <span className="text-[10.5px] font-semibold text-[var(--text-muted)]">
                            {share}%
                          </span>
                        </div>
                      </div>
                      <div className="w-full h-1 rounded-full bg-[var(--bg-input)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${share}%`,
                            backgroundColor: c.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div className="m-card p-5 h-[296px] flex flex-col">
          <div className="flex items-center justify-between mb-3 shrink-0">
            <span className="text-[15px] font-semibold text-[var(--text-primary)]">
              Daily Spending Pace
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">Dashed = Ideal Pace</span>
          </div>
          <div className="flex-1 min-h-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyPace} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="dashPaceGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={state.theme === "dark" ? "#a78bfa" : "#7c3aed"} stopOpacity={0.32} />
                    <stop offset="58%" stopColor={state.theme === "dark" ? "#f472b6" : "#ec4899"} stopOpacity={0.12} />
                    <stop offset="100%" stopColor={state.theme === "dark" ? "#f472b6" : "#ec4899"} stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="dashPaceStroke" x1="0" y1="0" x2="1" y2="0">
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
                  formatter={(val: number, name: string) => [
                    formatMoney(Math.round(val * 100), state.currency, state.privacy_mode),
                    name === "spent" ? "Actual" : "Ideal Pace",
                  ]}
                  contentStyle={{
                    background: "var(--bg-card-solid)",
                    border: "1px solid var(--border-strong)",
                    borderRadius: "12px",
                    fontSize: "12.5px",
                    color: "var(--text-primary)",
                    boxShadow: "var(--card-shadow)",
                    backdropFilter: "blur(18px)",
                  }}
                  itemStyle={{
                    color: "var(--text-primary)",
                    fontWeight: 600,
                  }}
                  labelStyle={{
                    color: "var(--text-secondary)",
                    fontWeight: 700,
                    marginBottom: "4px",
                  }}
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
                  stroke="url(#dashPaceStroke)"
                  strokeWidth={2.4}
                  fill="url(#dashPaceGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 5. Symmetrical 2-Column Bottom Row: Collections + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
        <div className="m-card p-5 h-[296px] flex flex-col">
          <div className="flex items-center justify-between mb-3 shrink-0">
            <div className="flex items-center gap-2">
              <Layers size={16} className="text-[var(--accent)]" />
              <span className="text-[15px] font-semibold">
                Collections ({MONTHS_SHORT[activeMonth.month - 1]})
              </span>
            </div>
            <button
              type="button"
              onClick={() => onJumpTab("collections")}
              className="m-icon-btn !w-7 !h-7"
              title="Open Collections"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
            {state.collections.map((col) => {
              const limit =
                state.collection_month_budgets[`${col.id}|${ym}`] ??
                col.default_monthly_budget;
              const bought = state.collection_items
                .filter(
                  (i) =>
                    i.collection_id === col.id &&
                    i.status === "Purchased" &&
                    i.purchased_month === ym
                )
                .reduce((acc, i) => acc + i.price, 0);
              const left = limit - bought;
              const frac = limit > 0 ? Math.min(100, Math.round((bought / limit) * 100)) : 0;

              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => onJumpCollection(col.id)}
                  className="w-full text-left p-3.5 rounded-[12px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="flex items-center gap-2 text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: col.color }}
                      />
                      <span className="truncate">{col.name}</span>
                    </span>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        left >= 0 ? "text-[var(--green)]" : "text-[var(--red)]"
                      }`}
                    >
                      {formatMoney(left, state.currency, state.privacy_mode)} left /{" "}
                      {formatMoney(limit, state.currency, state.privacy_mode)}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[var(--bg-input)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${frac}%`,
                        backgroundColor: left < 0 ? "var(--red)" : "var(--accent)",
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="m-card p-5 h-[296px] flex flex-col">
          <div className="flex items-center justify-between mb-3 shrink-0">
            <div className="flex items-center gap-2">
              <ReceiptText size={16} className="text-[var(--text-secondary)]" />
              <span className="text-[15px] font-semibold">
                Recent in {MONTHS_SHORT[activeMonth.month - 1]}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onJumpTab("transactions")}
              className="m-icon-btn !w-7 !h-7"
              title="View all transactions"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
            {recent.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No activity yet this month.</p>
            ) : (
              recent.map((e) => {
                const cat = catMap.get(e.category_id);
                return (
                  <div
                    key={e.id}
                    className="flex items-center justify-between gap-3 py-1.5 px-2.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] shrink-0">
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: cat?.color ?? "#94A3B8" }}
                        />
                        {cat?.name ?? "Other"}
                      </span>
                      <span className="text-[13px] text-[var(--text-primary)] truncate">
                        {e.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {formatIntDatePretty(e.date)}
                      </span>
                      <span
                        className={`text-[13px] font-semibold ${
                          e.amount >= 0 ? "text-[var(--green)]" : "text-[var(--text-primary)]"
                        }`}
                      >
                        {e.amount > 0 ? "+" : ""}
                        {formatMoney(e.amount, state.currency, state.privacy_mode)}
                      </span>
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
