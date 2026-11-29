"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  Send,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  RotateCcw,
  Sparkles,
  PlusCircle,
  TrendingUp,
  ShieldCheck,
  Scale,
  Layers,
} from "lucide-react";
import {
  AppStatePayload,
  ChatMessage,
  MonthKey,
  MONTHS_SHORT,
  formatMoney,
  monthAsYm,
  monthEndDate,
  monthStartDate,
} from "@/lib/types";
import { FormattedMarkdown, SpendTraceAiLogo, SpendTracePulseSvg } from "./BrandLogos";
import { getAiQuotaStatus } from "@/lib/aiPlans";

interface AiViewProps {
  state: AppStatePayload;
  activeMonth: MonthKey;
  messages: ChatMessage[];
  insights: string | null;
  busy: boolean;
  onSend: (q: string) => Promise<void>;
  onMagicLog: (sentence: string) => Promise<void>;
  onGenerateInsights: () => Promise<void>;
  onClearChat: () => void;
  onOpenPricing?: () => void;
}

const SUGGESTION_PROMPTS = [
  "Analyze my monthly spending pace and remaining budget",
  "Which planned items in my collections fit my budget this month?",
  "Summarize my YTD debits, credits & net cashflow",
  "List all my tax-deductible expenses this year",
  "Where can I cut 15% of monthly operating costs?",
  "How fast will I reach my savings goals at my current pace?",
  "Audit my recurring bills and highlight subscriptions to review",
  "Summarize my unpaid invoices and expected receivables",
  "Which category is closest to exceeding its monthly limit?",
  "Estimate my cash runway and ideal emergency reserve",
];

const QUICK_AI_ACTIONS = [
  {
    title: "Monthly Pace Audit",
    desc: "Compare burn rate vs budget & pinpoint leaks",
    icon: TrendingUp,
    prompt: "Run a complete audit of my monthly spending pace, top spending drivers, and where I am trending vs my budget.",
  },
  {
    title: "Affordability Check",
    desc: "See what planned items fit this month",
    icon: Layers,
    prompt: "Check my remaining budget and collections wishlist — which planned items can I safely afford this month without going over budget?",
  },
  {
    title: "Tax & Deduction Finder",
    desc: "Review deductibles & estimated tax reserve",
    icon: ShieldCheck,
    prompt: "Summarize all my tax-deductible expenses, unpaid invoices, and estimated tax reserve so far this year.",
  },
  {
    title: "Savings & Bills Plan",
    desc: "Optimize recurring bills & goal timelines",
    icon: Scale,
    prompt: "Audit my recurring bills and savings goals — suggest a concrete monthly savings target to hit my goals faster.",
  },
];

export const AiView = React.memo(function AiView({
  state,
  activeMonth,
  messages,
  insights,
  busy,
  onSend,
  onMagicLog,
  onGenerateInsights,
  onClearChat,
  onOpenPricing,
}: AiViewProps) {
  const quota = useMemo(() => getAiQuotaStatus(state), [state]);
  const [composerMode, setComposerMode] = useState<"ask" | "log">("ask");
  const [input, setInput] = useState("");
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  const monthStats = useMemo(() => {
    const start = monthStartDate(activeMonth);
    const end = monthEndDate(activeMonth);
    const ym = monthAsYm(activeMonth);
    const budget = state.monthly_budgets[ym] ?? state.default_monthly_budget;
    let spent = 0;
    for (const e of state.expenses) {
      if (e.date >= start && e.date <= end && e.amount < 0) spent += -e.amount;
    }
    return { budget, spent };
  }, [state.expenses, state.monthly_budgets, state.default_monthly_budget, activeMonth]);

  const scrollSlider = (delta: number) => {
    sliderRef.current?.scrollBy({ left: delta, behavior: "smooth" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q || busy) return;
    setInput("");
    if (composerMode === "log") {
      await onMagicLog(q);
    } else {
      await onSend(q);
    }
  };

  const handleCopy = async (idx: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      // ignore clipboard denial
    }
  };

  return (
    <div className="h-full flex flex-col gap-2 sm:gap-3 min-h-0">
      {/* Live AI Daily & Monthly Quota Strip */}
      <div className="m-card px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs shrink-0">
        <div className="flex items-center gap-3 flex-wrap tabular-nums">
          <span className="px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-primary)]">
            {quota.isByok ? "Custom Key (Unlimited)" : `${quota.plan.name} Plan`}
          </span>
          {!quota.isByok && (
            <>
              <span className={quota.dailyExceeded ? "text-[var(--red)] font-medium" : "text-[var(--text-secondary)]"}>
                Daily: <strong className="text-[var(--text-primary)]">{quota.dailyUsed}/{quota.dailyLimit}</strong>
              </span>
              <span className={quota.monthlyExceeded ? "text-[var(--red)] font-medium" : "text-[var(--text-secondary)]"}>
                Monthly: <strong className="text-[var(--text-primary)]">{quota.monthlyUsed}/{quota.monthlyLimit}</strong>
              </span>
            </>
          )}
        </div>
        {onOpenPricing && (
          <button
            type="button"
            onClick={onOpenPricing}
            className="text-[11.5px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
          >
            {quota.activePaidPlans.pro && quota.activePaidPlans.business
              ? "Switch Plan"
              : quota.plan.id === "business"
              ? "Manage Plan"
              : "Upgrade Plan"} &rarr;
          </button>
        )}
      </div>

      {/* 1. SpendTrace AI Header */}
      <div className="m-card p-2.5 sm:p-4 shrink-0 space-y-2 sm:space-y-3">
        <div className="flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
            <SpendTraceAiLogo size={32} active={busy} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                <span className="text-[14.5px] sm:text-[17px] font-bold text-[var(--text-primary)]">
                  SpendTrace AI
                </span>
                <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)]">
                  {MONTHS_SHORT[activeMonth.month - 1]} {activeMonth.year}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-[10.5px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] truncate">
                  {formatMoney(monthStats.spent, state.currency, state.privacy_mode)} /{" "}
                  {formatMoney(monthStats.budget, state.currency, state.privacy_mode)}
                </span>
                <span className="hidden md:inline-block px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  {state.collections.length} Collections • {state.goals.length} Goals
                </span>
              </div>
              <p className="hidden sm:block text-xs text-[var(--text-muted)] mt-0.5">
                Ask questions, run audits, or switch to AI Quick Log to record transactions in plain English
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {messages.length > 1 && (
              <button
                type="button"
                onClick={onClearChat}
                title="Clear conversation"
                className="m-btn-secondary !h-[32px] sm:!h-[36px] !px-2.5 sm:!px-3 !text-xs"
              >
                <RotateCcw size={13} />
                <span className="hidden sm:inline">Clear</span>
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={onGenerateInsights}
              className="m-btn-primary !h-[32px] sm:!h-[36px] !px-2.5 sm:!px-4 !text-xs"
            >
              <SpendTracePulseSvg size={14} />
              <span>{busy ? "..." : "Insights"}</span>
            </button>
          </div>
        </div>

        {insights && (
          <div className="p-3 rounded-[12px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] max-h-[120px] overflow-y-auto">
            <FormattedMarkdown text={insights} />
          </div>
        )}
      </div>

      {/* 2. Scrollable Chat History (Generous room on mobile + desktop!) */}
      <div className="m-card flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-2.5 sm:space-y-3">
        {messages.length <= 1 && (
          <div className="hidden sm:grid grid-cols-2 gap-2.5 pb-1">
            {QUICK_AI_ACTIONS.map(({ title, desc, icon: Icon, prompt }) => (
              <button
                key={title}
                type="button"
                disabled={busy}
                onClick={() => onSend(prompt)}
                className="m-elevated p-3.5 text-left flex items-start gap-3 hover:border-[var(--border-strong)] cursor-pointer transition-all hover:translate-y-[-1px]"
              >
                <div className="w-8 h-8 rounded-[10px] bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 text-[var(--text-primary)]">
                  <Icon size={15} />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-bold text-[var(--text-primary)]">{title}</div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                    {desc}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`flex ${m.is_user ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`group relative max-w-[80%] rounded-[16px] px-4 py-3 border ${
                m.is_user
                  ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                  : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)]"
              }`}
            >
              {m.is_user ? (
                <p className="text-[13.5px] leading-relaxed font-medium">{m.text}</p>
              ) : (
                <div className="space-y-2">
                  <FormattedMarkdown text={m.text} />
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => handleCopy(idx, m.text)}
                      className="text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      {copiedIdx === idx ? <Check size={11} /> : <Copy size={11} />}
                      <span>{copiedIdx === idx ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] animate-pulse pl-1">
            <SpendTracePulseSvg size={14} />
            <span>SpendTrace AI is analyzing your live data...</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* 3. Horizontal Suggestion Slider — Directly Above the Input Box */}
      <div className="shrink-0 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => scrollSlider(-260)}
          title="Scroll suggestions left"
          className="hidden sm:inline-flex m-icon-btn !w-7 !h-7 !border !border-[var(--border-subtle)] !bg-[var(--bg-card)] shrink-0"
        >
          <ChevronLeft size={14} />
        </button>

        <div
          ref={sliderRef}
          onWheel={(e) => {
            if (sliderRef.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              sliderRef.current.scrollLeft += e.deltaY;
            }
          }}
          className="flex-1 min-w-0 flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar py-0.5 scroll-smooth"
        >
          {SUGGESTION_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={busy}
              onClick={() => onSend(prompt)}
              className="h-[30px] sm:h-[32px] px-3 sm:px-3.5 rounded-full text-[11.5px] sm:text-xs font-medium whitespace-nowrap shrink-0 bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
            >
              {prompt}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => scrollSlider(260)}
          title="Scroll suggestions right"
          className="hidden sm:inline-flex m-icon-btn !w-7 !h-7 !border !border-[var(--border-subtle)] !bg-[var(--bg-card)] shrink-0"
        >
          <ChevronRight size={14} />
        </button>
      </div>

      {/* 4. Sleek Docked Bottom Dual-Mode Composer Bar (Single-Row Clean on Mobile & Keyboard!) */}
      <form onSubmit={handleSubmit} className="m-card px-2.5 sm:px-3.5 py-2 sm:py-2.5 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="h-[36px] sm:h-[38px] p-0.5 sm:p-1 rounded-[10px] sm:rounded-[11px] bg-[var(--bg-input)] border border-[var(--border-subtle)] inline-flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setComposerMode("ask")}
              className={`h-full px-2 sm:px-2.5 rounded-[7px] text-[11px] sm:text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                composerMode === "ask"
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Sparkles size={12} />
              <span>Ask</span>
            </button>
            <button
              type="button"
              onClick={() => setComposerMode("log")}
              className={`h-full px-2 sm:px-2.5 rounded-[7px] text-[11px] sm:text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                composerMode === "log"
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <PlusCircle size={12} />
              <span>Log</span>
            </button>
          </div>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              composerMode === "log"
                ? '"Lunch 350, Client 25000"'
                : "Ask SpendTrace AI..."
            }
            className="m-input flex-1 min-w-0 !h-[36px] sm:!h-[38px] !px-3 !text-[13px]"
          />

          <button
            type="submit"
            disabled={busy}
            className="m-btn-primary !h-[36px] sm:!h-[38px] !px-3 sm:!px-4 shrink-0"
          >
            <Send size={14} />
            <span className="hidden sm:inline">{composerMode === "log" ? "Log" : "Send"}</span>
          </button>
        </div>
      </form>
    </div>
  );
});
