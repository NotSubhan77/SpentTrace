"use client";

import React, { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { motion, useMotionValue, animate } from "framer-motion";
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
  Target,
  Repeat,
  Trash2,
  Check,
  Zap,
  CheckCircle2,
  GripVertical,
  RotateCcw,
} from "lucide-react";
import { SpendTracePulseSvg } from "./BrandLogos";
import {
  AppStatePayload,
  Category,
  Cents,
  Expense,
  MonthKey,
  MONTHS_SHORT,
  SavingsGoal,
  Subscription,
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

function GoalRing({ fraction, color }: { fraction: number; color: string }) {
  const clamped = Math.max(0, Math.min(1, fraction));
  const r = 20;
  const circ = 2 * Math.PI * r;
  const dash = circ * clamped;
  return (
    <div className="relative w-[48px] h-[48px] shrink-0 flex items-center justify-center">
      <svg width="48" height="48" className="-rotate-90">
        <circle cx="24" cy="24" r={r} fill="none" stroke="var(--bg-input)" strokeWidth="4" />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circ}`}
          className="transition-all duration-500"
        />
      </svg>
      <span className="absolute text-[10px] font-semibold tabular-nums text-[var(--text-primary)]">
        {Math.round(fraction * 100)}%
      </span>
    </div>
  );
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

type DashboardCardId = "breakdown" | "pace" | "goals" | "bills" | "collections" | "recent";

const DEFAULT_DASHBOARD_CARD_ORDER: DashboardCardId[] = [
  "breakdown",
  "pace",
  "goals",
  "bills",
  "collections",
  "recent",
];

const DASHBOARD_ORDER_STORAGE_KEY = "spendtrace_dashboard_card_order_v1";

function loadSavedCardOrder(): DashboardCardId[] {
  if (typeof window === "undefined") return DEFAULT_DASHBOARD_CARD_ORDER;
  try {
    const raw = window.localStorage.getItem(DASHBOARD_ORDER_STORAGE_KEY);
    if (!raw) return DEFAULT_DASHBOARD_CARD_ORDER;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_DASHBOARD_CARD_ORDER;
    const valid = parsed.filter((id): id is DashboardCardId =>
      DEFAULT_DASHBOARD_CARD_ORDER.includes(id as DashboardCardId)
    );
    const deduped = Array.from(new Set(valid));
    for (const defId of DEFAULT_DASHBOARD_CARD_ORDER) {
      if (!deduped.includes(defId)) deduped.push(defId);
    }
    return deduped;
  } catch {
    return DEFAULT_DASHBOARD_CARD_ORDER;
  }
}

function findScrollContainer(el: HTMLElement | null): HTMLElement | null {
  let cur = el?.parentElement || null;
  while (cur) {
    const style = window.getComputedStyle(cur);
    const oy = style.overflowY;
    if ((oy === "auto" || oy === "scroll") && cur.scrollHeight > cur.clientHeight + 4) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return null;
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
  onAddGoalModal,
  onEditGoal,
  onAddGoalContrib,
  onDeleteGoal,
  onAddSubModal,
  onEditSub,
  onPaySub,
  onToggleSubAutoPay,
  onDeleteSub,
}: DashboardViewProps) {
  const [magicInput, setMagicInput] = useState("");
  const [mobileLogMode, setMobileLogMode] = useState<"ai" | "manual">("ai");
  const [goalInputs, setGoalInputs] = useState<Record<string, string>>({});
  const [cardOrder, setCardOrder] = useState<DashboardCardId[]>(loadSavedCardOrder);
  const [draggingId, setDraggingId] = useState<DashboardCardId | null>(null);
  const [settlingId, setSettlingId] = useState<DashboardCardId | null>(null);
  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);
  const cardRefs = useRef<Partial<Record<DashboardCardId, HTMLDivElement | null>>>({});
  const gridRef = useRef<HTMLDivElement | null>(null);
  const draggingIdRef = useRef<DashboardCardId | null>(null);
  const lastSwapAtRef = useRef<number>(0);
  const pointerYRef = useRef<number>(0);
  const autoScrollRafRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);

  const isCustomOrder = useMemo(
    () => cardOrder.some((id, idx) => id !== DEFAULT_DASHBOARD_CARD_ORDER[idx]),
    [cardOrder]
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(DASHBOARD_ORDER_STORAGE_KEY, JSON.stringify(cardOrder));
    } catch {
      // ignore storage quota errors
    }
  }, [cardOrder]);

  const stopAutoScroll = useCallback(() => {
    if (autoScrollRafRef.current !== null) {
      cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = null;
    }
  }, []);

  const startCardDrag = useCallback(
    (cardId: DashboardCardId, e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      e.stopPropagation();

      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      dragX.stop();
      dragY.stop();
      dragX.set(0);
      dragY.set(0);

      draggingIdRef.current = cardId;
      let lastClientX = e.clientX;
      let lastClientY = e.clientY;
      pointerYRef.current = e.clientY;
      setSettlingId(null);
      setDraggingId(cardId);
      document.body.style.userSelect = "none";

      const scrollHost = findScrollContainer(gridRef.current);

      const stepAutoScroll = () => {
        if (!draggingIdRef.current) {
          autoScrollRafRef.current = null;
          return;
        }
        const y = pointerYRef.current;
        const topEdge = scrollHost ? scrollHost.getBoundingClientRect().top + 76 : 84;
        const bottomEdge = scrollHost
          ? scrollHost.getBoundingClientRect().bottom - 76
          : window.innerHeight - 96;
        let delta = 0;
        if (y < topEdge) {
          delta = -Math.min(14, Math.max(3, Math.round((topEdge - y) / 6)));
        } else if (y > bottomEdge) {
          delta = Math.min(14, Math.max(3, Math.round((y - bottomEdge) / 6)));
        }
        if (delta !== 0) {
          if (scrollHost) {
            const before = scrollHost.scrollTop;
            scrollHost.scrollTop += delta;
            const actual = scrollHost.scrollTop - before;
            if (actual !== 0) dragY.set(dragY.get() + actual);
          } else {
            const before = window.scrollY;
            window.scrollBy(0, delta);
            const actual = window.scrollY - before;
            if (actual !== 0) dragY.set(dragY.get() + actual);
          }
        }
        autoScrollRafRef.current = requestAnimationFrame(stepAutoScroll);
      };
      stopAutoScroll();
      autoScrollRafRef.current = requestAnimationFrame(stepAutoScroll);

      const onMove = (ev: PointerEvent) => {
        const activeId = draggingIdRef.current;
        if (!activeId) return;

        const dx = ev.clientX - lastClientX;
        const dy = ev.clientY - lastClientY;
        lastClientX = ev.clientX;
        lastClientY = ev.clientY;
        pointerYRef.current = ev.clientY;

        dragX.set(dragX.get() + dx);
        dragY.set(dragY.get() + dy);

        const now = Date.now();
        if (now - lastSwapAtRef.current < 160) return;

        for (const candidateId of DEFAULT_DASHBOARD_CARD_ORDER) {
          if (candidateId === activeId) continue;
          const targetNode = cardRefs.current[candidateId];
          if (!targetNode) continue;
          const tr = targetNode.getBoundingClientRect();
          if (
            ev.clientX >= tr.left &&
            ev.clientX <= tr.right &&
            ev.clientY >= tr.top &&
            ev.clientY <= tr.bottom
          ) {
            lastSwapAtRef.current = now;
            const activeNode = cardRefs.current[activeId];
            if (activeNode) {
              const ar = activeNode.getBoundingClientRect();
              const curX = dragX.get();
              const curY = dragY.get();
              const slotDeltaX = tr.left - (ar.left - curX);
              const slotDeltaY = tr.top - (ar.top - curY);
              dragX.set(curX - slotDeltaX);
              dragY.set(curY - slotDeltaY);
            }
            setCardOrder((prev) => {
              const fromIdx = prev.indexOf(activeId);
              const toIdx = prev.indexOf(candidateId);
              if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev;
              const next = [...prev];
              next.splice(fromIdx, 1);
              next.splice(toIdx, 0, activeId);
              return next;
            });
            break;
          }
        }
      };

      const finishDrag = () => {
        const droppedId = draggingIdRef.current;
        draggingIdRef.current = null;
        setDraggingId(null);
        document.body.style.userSelect = "";
        stopAutoScroll();
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", finishDrag);
        window.removeEventListener("pointercancel", finishDrag);

        if (droppedId) {
          setSettlingId(droppedId);
          animate(dragX, 0, { duration: 0.24, ease: [0.22, 1, 0.36, 1] });
          animate(dragY, 0, { duration: 0.24, ease: [0.22, 1, 0.36, 1] });
          settleTimerRef.current = window.setTimeout(() => {
            setSettlingId(null);
            settleTimerRef.current = null;
          }, 250);
        }
      };

      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerup", finishDrag);
      window.addEventListener("pointercancel", finishDrag);
    },
    [dragX, dragY, stopAutoScroll]
  );

  useEffect(() => {
    return () => {
      stopAutoScroll();
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
      document.body.style.userSelect = "";
    };
  }, [stopAutoScroll]);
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

      {/* 2. Unified Prominent Quick Entry Hub (AI Quick Log + Scan + Manual Log in ONE unmistakable container) */}
      <SpotlightCard
        theme={state.theme === "light" ? "light" : "dark"}
        intensity={0.08}
        borderGlow={0.32}
        spotlightSize={360}
        flare={false}
        style={
          {
            "--spotlight-card-surface": "var(--glass-card-bg)",
            "--spotlight-card-border": "color-mix(in srgb, var(--accent) 42%, var(--border-strong))",
            "--spotlight-card-shadow": "var(--card-shadow)",
          } as React.CSSProperties
        }
        className="!rounded-[18px] !p-4 sm:!p-5 space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-[8px] bg-[var(--accent-soft)] border border-[var(--accent)]/30 text-[var(--accent)] flex items-center justify-center shrink-0">
              <SpendTracePulseSvg size={14} />
            </span>
            <div>
              <div className="text-[14px] font-semibold text-[var(--text-primary)] leading-tight">
                Quick Entry
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)]">
                Type in plain English, scan a receipt photo, or log directly below
              </div>
            </div>
          </div>

          {/* Mobile Mode Switcher inside the same prominent card */}
          <div className="md:hidden h-[32px] p-0.5 rounded-[9px] bg-[var(--bg-input)] border border-[var(--border-subtle)] grid grid-cols-2 gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileLogMode("ai")}
              className={`px-2.5 rounded-[7px] text-[11px] font-medium cursor-pointer transition-colors ${
                mobileLogMode === "ai"
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              AI &amp; Scan
            </button>
            <button
              type="button"
              onClick={() => setMobileLogMode("manual")}
              className={`px-2.5 rounded-[7px] text-[11px] font-medium cursor-pointer transition-colors ${
                mobileLogMode === "manual"
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Manual
            </button>
          </div>
        </div>

        {/* Tier A: AI Natural-Language & Receipt Scan */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!magicInput.trim() || aiBusy) return;
            const s = magicInput;
            setMagicInput("");
            await onMagicLog(s);
          }}
          className={mobileLogMode === "ai" ? "block" : "hidden md:block"}
        >
          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <div className="relative w-full sm:flex-1 min-w-0">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--accent)] pointer-events-none">
                <SpendTracePulseSvg size={15} />
              </span>
              <input
                type="text"
                value={magicInput}
                onChange={(e) => setMagicInput(e.target.value)}
                placeholder='AI quick log: "Coffee 120, Uber 250" or "Client payout 25000"'
                className="m-input w-full !h-[42px] !pl-9 !border-[var(--border-strong)]"
              />
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => onOpenReceiptScanner(isIncome)}
                title="Scan Receipt or UPI Screenshot with AI Vision"
                className="m-btn-secondary !h-[42px] flex-1 sm:flex-none shrink-0"
              >
                <ScanLine size={15} className="text-[var(--accent)]" />
                <span>Scan</span>
              </button>
              <button type="submit" disabled={aiBusy} className="m-btn-primary !h-[42px] flex-1 sm:flex-none shrink-0">
                <SpendTracePulseSvg size={15} />
                <span>{aiBusy ? "Parsing..." : "AI Log"}</span>
              </button>
            </div>
          </div>
          {magicStatus && (
            <div className="mt-2 text-xs font-medium text-[var(--accent)]">{magicStatus}</div>
          )}
        </form>

        {/* Quiet Divider on Desktop */}
        <div className="hidden md:flex items-center gap-3">
          <div className="h-px flex-1 bg-[var(--border-subtle)]" />
          <span className="text-[11px] text-[var(--text-muted)]">or log manually</span>
          <div className="h-px flex-1 bg-[var(--border-subtle)]" />
        </div>

        {/* Tier B: Manual Quick Log */}
        <form
          onSubmit={handleManualSubmit}
          className={mobileLogMode === "manual" ? "block" : "hidden md:block"}
        >
          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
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
                className={`h-full px-3 rounded-[7px] text-xs font-medium cursor-pointer transition-colors ${
                  !isIncome
                    ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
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
                className={`h-full px-3 rounded-[7px] text-xs font-medium cursor-pointer transition-colors ${
                  isIncome
                    ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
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
      </SpotlightCard>

      {/* 4. Unified 6-Card Reorderable Grid (Desktop + Mobile Drag Handle; Savings & Bills above Collections & Recent) */}
      {(() => {
        const todayDate = new Date();
        const isCurrentMonth =
          todayDate.getFullYear() === activeMonth.year &&
          todayDate.getMonth() + 1 === activeMonth.month;
        const todayDayNum = todayDate.getDate();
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
        const subTotal = state.subscriptions
          .filter((s) => s.active)
          .reduce((a, s) => a + s.amount, 0);
        const paidSubCount = state.subscriptions.filter((s) => isSubPaidInMonth(s)).length;

        const paceLineCursor = {
          stroke: state.theme === "dark" ? "rgba(255,255,255,0.22)" : "rgba(15,23,42,0.20)",
          strokeWidth: 1,
          strokeDasharray: "4 4",
        };

        const renderDragHandle = (id: DashboardCardId, label: string) => (
          <button
            type="button"
            onPointerDown={(e) => startCardDrag(id, e)}
            title={`Drag to reorder ${label}`}
            aria-label={`Drag to reorder ${label}`}
            style={{ touchAction: "none" }}
            className={`w-8 h-8 sm:w-7 sm:h-7 -ml-1 rounded-md inline-flex items-center justify-center shrink-0 transition-colors cursor-grab active:cursor-grabbing ${
              draggingId === id
                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            }`}
          >
            <GripVertical size={15} />
          </button>
        );

        const cardWrapClass = (id: DashboardCardId, extra: string) =>
          `m-card p-4 sm:p-5 flex flex-col lg:h-full transition-[border-color,box-shadow] duration-150 ${extra} ${
            draggingId === id
              ? "ring-2 ring-[var(--accent)] border-[var(--accent)]/70 shadow-[0_24px_48px_rgba(0,0,0,0.36)]"
              : draggingId
              ? "border-dashed border-[var(--border-strong)]"
              : ""
          }`;

        const renderCard = (id: DashboardCardId) => {
          if (id === "breakdown") {
            return (
              <div
                data-dash-card={id}
                className={cardWrapClass(id, "min-h-[272px] lg:h-[328px]")}
              >
                <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {renderDragHandle(id, "Spending Breakdown")}
                    <span className="text-[15px] font-semibold text-[var(--text-primary)] truncate">
                      Spending Breakdown
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJumpTab("analytics")}
                    className="m-icon-btn !w-8 !h-8 shrink-0"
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
                              : [{ name: "Empty", value: 1, color: "rgba(128,128,128,0.18)" }]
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
                              borderRadius: "10px",
                              fontSize: "12px",
                              color: "var(--text-primary)",
                              boxShadow: "var(--card-shadow)",
                            }}
                            itemStyle={{
                              color: "var(--text-primary)",
                              fontWeight: 500,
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
                      <span className="text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
                        {formatMoney(spent, state.currency, state.privacy_mode)}
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 max-w-[260px] space-y-2 overflow-y-auto max-h-[210px] pr-1 w-full">
                    {catBreakdown.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">No expenses logged this month.</p>
                    ) : (
                      catBreakdown.slice(0, 6).map((c) => {
                        const share = spent > 0 ? Math.round((c.amount / spent) * 100) : 0;
                        return (
                          <div key={c.id} className="m-elevated px-3 py-2 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[12.5px]">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-[var(--border-strong)]"
                                  style={{ backgroundColor: c.color }}
                                />
                                <span className="font-medium truncate text-[var(--text-primary)]">
                                  {c.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                                <span className="font-semibold text-[var(--text-primary)]">
                                  {formatMoney(c.amount, state.currency, state.privacy_mode)}
                                </span>
                                <span className="text-[10.5px] font-medium text-[var(--text-muted)]">
                                  {share}%
                                </span>
                              </div>
                            </div>
                            <div className="w-full h-1 rounded-full bg-[var(--bg-input)] overflow-hidden">
                              <div
                                className="h-full rounded-full transition-[width] duration-500"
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
            );
          }

          if (id === "pace") {
            return (
              <div
                data-dash-card={id}
                className={cardWrapClass(id, "min-h-[276px] lg:h-[328px]")}
              >
                <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {renderDragHandle(id, "Daily Spending Pace")}
                    <span className="text-[15px] font-semibold text-[var(--text-primary)] truncate">
                      Daily Spending Pace
                    </span>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                    Dashed = Ideal Pace
                  </span>
                </div>
                <div className="h-[210px] lg:h-auto lg:flex-1 min-h-0 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={dailyPace} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                      <defs>
                        <linearGradient id="dashPaceGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="0%"
                            stopColor={state.theme === "dark" ? "#10b981" : "#059669"}
                            stopOpacity={0.28}
                          />
                          <stop
                            offset="100%"
                            stopColor={state.theme === "dark" ? "#10b981" : "#059669"}
                            stopOpacity={0.01}
                          />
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
                        wrapperStyle={{ zIndex: 40, pointerEvents: "none" }}
                        cursor={paceLineCursor}
                        formatter={(val: number, name: string) => [
                          formatMoney(Math.round(val * 100), state.currency, state.privacy_mode),
                          name === "spent" ? "Actual" : "Ideal Pace",
                        ]}
                        contentStyle={{
                          background: "var(--bg-card-solid)",
                          border: "1px solid var(--border-strong)",
                          borderRadius: "10px",
                          fontSize: "12px",
                          color: "var(--text-primary)",
                          boxShadow: "var(--card-shadow)",
                        }}
                        itemStyle={{
                          color: "var(--text-primary)",
                          fontWeight: 500,
                        }}
                        labelStyle={{
                          color: "var(--text-secondary)",
                          fontWeight: 600,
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
                        stroke={state.theme === "dark" ? "#10b981" : "#059669"}
                        strokeWidth={2.2}
                        fill="url(#dashPaceGrad)"
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            );
          }

          if (id === "goals") {
            return (
              <div
                data-dash-card={id}
                className={cardWrapClass(id, "lg:h-[328px]")}
              >
                <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {renderDragHandle(id, "Savings Goals")}
                    <Target size={16} className="text-[var(--green)] shrink-0" />
                    <span className="text-[15px] font-semibold truncate">Savings Goals</span>
                  </div>
                  <button
                    type="button"
                    onClick={onAddGoalModal}
                    className="m-btn-secondary !h-[32px] !px-3 !text-xs whitespace-nowrap shrink-0"
                  >
                    <Plus size={14} />
                    <span>New Goal</span>
                  </button>
                </div>

                <div className="flex-1 min-h-0 lg:overflow-y-auto space-y-2.5 lg:pr-1">
                  {state.goals.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] py-8 text-center">
                      No savings goals yet — create one to track targets and deposits.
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
                              <GoalRing fraction={frac} color={g.color} />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-[14px] font-semibold truncate">{g.name}</span>
                                  {reached && (
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-[var(--green-soft)] text-[var(--green)] shrink-0">
                                      Reached
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-[var(--text-secondary)] mt-0.5 tabular-nums">
                                  <strong className="text-[var(--text-primary)]">
                                    {formatMoney(g.saved_amount, state.currency, state.privacy_mode)}
                                  </strong>{" "}
                                  of {formatMoney(g.target_amount, state.currency, state.privacy_mode)}
                                  {!reached && (
                                    <span className="text-[var(--text-muted)]">
                                      {" "}
                                      · {formatMoney(remainingGoal, state.currency, state.privacy_mode)} left
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => onEditGoal(g)}
                                title="Edit goal"
                                className="m-icon-btn !w-7 !h-7"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteGoal(g.id)}
                                title="Delete goal"
                                className="m-icon-btn !w-7 !h-7 hover:!text-[var(--red)]"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>

                          <div className="w-full h-1.5 rounded-full bg-[var(--bg-input)] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-[width] duration-500"
                              style={{
                                width: `${Math.min(100, Math.round(frac * 100))}%`,
                                backgroundColor: g.color,
                              }}
                            />
                          </div>

                          <div className="space-y-2">
                            <div className="grid grid-cols-3 gap-1.5">
                              {[10000, 50000, 100000].map((amt) => (
                                <button
                                  key={amt}
                                  type="button"
                                  onClick={() => onAddGoalContrib(g, amt)}
                                  className="h-8 px-2 rounded-lg text-[11.5px] font-medium tabular-nums bg-[var(--bg-card)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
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
                                className="h-8 px-3.5 rounded-lg text-xs font-medium bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] cursor-pointer whitespace-nowrap shrink-0"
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
            );
          }

          if (id === "bills") {
            return (
              <div
                data-dash-card={id}
                className={cardWrapClass(id, "lg:h-[328px]")}
              >
                <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
                  <div className="flex items-start gap-1.5 min-w-0">
                    {renderDragHandle(id, "Recurring Bills")}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Repeat size={16} className="text-[var(--accent)] shrink-0" />
                        <span className="text-[15px] font-semibold truncate">Recurring Bills</span>
                      </div>
                      {state.subscriptions.length > 0 && (
                        <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5 flex items-center gap-1.5 tabular-nums">
                          <span>
                            {paidSubCount}/{state.subscriptions.length} paid
                          </span>
                          <span>·</span>
                          <span className="font-medium text-[var(--accent)]">
                            {formatMoney(subTotal, state.currency, state.privacy_mode)}/mo
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onAddSubModal}
                    className="m-btn-secondary !h-[32px] !px-3 !text-xs whitespace-nowrap shrink-0"
                  >
                    <Plus size={14} />
                    <span>Add Bill</span>
                  </button>
                </div>

                <div className="flex-1 min-h-0 lg:overflow-y-auto space-y-2.5 lg:pr-1">
                  {state.subscriptions.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] py-8 text-center">
                      No recurring bills added — track rent, SaaS, and monthly auto-pay dates here.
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
                        <div key={s.id} className="m-elevated p-3.5 flex flex-col gap-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                                  {s.name}
                                </span>
                                {cat && (
                                  <span className="px-2 py-0.5 rounded-md text-[10.5px] font-medium bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)] whitespace-nowrap shrink-0">
                                    {cat.name}
                                  </span>
                                )}
                              </div>
                              <div
                                className={`text-[11.5px] mt-0.5 ${
                                  paid
                                    ? "text-[var(--green)] font-medium"
                                    : isCurrentMonth && daysUntil < 0
                                    ? "text-[var(--red)] font-medium"
                                    : "text-[var(--text-muted)]"
                                }`}
                              >
                                {dueLabel}
                              </div>
                            </div>

                            <span className="text-[14.5px] font-semibold tabular-nums text-[var(--text-primary)] shrink-0">
                              {formatMoney(s.amount, state.currency, state.privacy_mode)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                            <button
                              type="button"
                              onClick={() => onToggleSubAutoPay(s)}
                              className={`h-[30px] px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                                s.auto_pay
                                  ? "bg-[var(--accent-soft)] border-[var(--accent)]/35 text-[var(--accent)]"
                                  : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                              }`}
                            >
                              <Zap size={11} />
                              <span>{s.auto_pay ? "Auto-Pay On" : "Auto-Pay Off"}</span>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              {paid ? (
                                <button
                                  type="button"
                                  disabled
                                  className="h-[30px] px-2.5 rounded-lg text-[11px] font-medium bg-[var(--green-soft)] border border-[var(--green)]/30 text-[var(--green)] inline-flex items-center gap-1 whitespace-nowrap cursor-not-allowed"
                                >
                                  <CheckCircle2 size={12} />
                                  <span>Paid</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onPaySub(s)}
                                  className="h-[30px] px-3 rounded-lg text-[11px] font-medium bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                >
                                  <Check size={12} />
                                  <span>Pay</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onEditSub(s)}
                                title="Edit bill"
                                className="m-icon-btn !w-[30px] !h-[30px]"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteSub(s.id)}
                                title="Remove"
                                className="m-icon-btn !w-[30px] !h-[30px] hover:!text-[var(--red)]"
                              >
                                <Trash2 size={13} />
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
          }

          if (id === "collections") {
            return (
              <div
                data-dash-card={id}
                className={cardWrapClass(id, "lg:h-[328px]")}
              >
                <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {renderDragHandle(id, "Collections")}
                    <Layers size={16} className="text-[var(--accent)] shrink-0" />
                    <span className="text-[15px] font-semibold truncate">
                      Collections ({MONTHS_SHORT[activeMonth.month - 1]})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJumpTab("collections")}
                    className="m-icon-btn !w-7 !h-7 shrink-0"
                    title="Open Collections"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>

                <div className="flex-1 min-h-0 lg:overflow-y-auto space-y-2.5 lg:pr-1">
                  {state.collections.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                      No collections created yet.
                    </p>
                  ) : (
                    state.collections.map((col) => {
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
                              className={`text-xs font-semibold shrink-0 tabular-nums ${
                                left >= 0 ? "text-[var(--green)]" : "text-[var(--red)]"
                              }`}
                            >
                              {formatMoney(left, state.currency, state.privacy_mode)} left /{" "}
                              {formatMoney(limit, state.currency, state.privacy_mode)}
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-[var(--bg-input)] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-[width] duration-500"
                              style={{
                                width: `${frac}%`,
                                backgroundColor: left < 0 ? "var(--red)" : "var(--accent)",
                              }}
                            />
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          }

          return (
            <div
              data-dash-card={id}
              className={cardWrapClass(id, "lg:h-[328px]")}
            >
              <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  {renderDragHandle(id, "Recent Activity")}
                  <ReceiptText size={16} className="text-[var(--text-secondary)] shrink-0" />
                  <span className="text-[15px] font-semibold truncate">
                    Recent in {MONTHS_SHORT[activeMonth.month - 1]}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onJumpTab("transactions")}
                  className="m-icon-btn !w-7 !h-7 shrink-0"
                  title="View all transactions"
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              <div className="flex-1 min-h-0 lg:overflow-y-auto space-y-2 lg:pr-1">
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
                        <div className="flex items-center gap-3 shrink-0 tabular-nums">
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
          );
        };

        return (
          <div className="space-y-2">
            {(isCustomOrder || draggingId) && (
              <div className="flex items-center justify-between gap-2 px-1 text-[11.5px] text-[var(--text-muted)]">
                <span>
                  {draggingId
                    ? "Drag onto any card to place it there"
                    : "Custom card order active · Use the grip handle to reorder"}
                </span>
                {isCustomOrder && !draggingId && (
                  <button
                    type="button"
                    onClick={() => setCardOrder(DEFAULT_DASHBOARD_CARD_ORDER)}
                    className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                  >
                    <RotateCcw size={12} />
                    <span>Reset order</span>
                  </button>
                )}
              </div>
            )}
            <div ref={gridRef} className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
              {cardOrder.map((id) => {
                const isActiveDrag = draggingId === id;
                const isMoving = isActiveDrag || settlingId === id;
                return (
                  <motion.div
                    key={id}
                    ref={(el) => {
                      cardRefs.current[id] = el;
                    }}
                    layout={isActiveDrag ? false : "position"}
                    animate={{ scale: isActiveDrag ? 1.015 : 1 }}
                    transition={{
                      layout: { duration: 0.26, ease: [0.22, 1, 0.36, 1] },
                      scale: { duration: 0.16, ease: [0.22, 1, 0.36, 1] },
                    }}
                    style={
                      isMoving
                        ? { x: dragX, y: dragY, zIndex: 40, willChange: "transform" }
                        : undefined
                    }
                    className="relative"
                  >
                    {renderCard(id)}
                  </motion.div>
                );
              })}
            </div>
          </div>
        );
      })()}
    </div>
  );
});
