"use client";

import React, { useState, useRef, useEffect } from "react";
import { Send, ChevronLeft, ChevronRight } from "lucide-react";
import { ChatMessage } from "@/lib/types";
import { FormattedMarkdown, SpendTraceAiLogo, SpendTracePulseSvg } from "./BrandLogos";

interface AiViewProps {
  messages: ChatMessage[];
  insights: string | null;
  busy: boolean;
  onSend: (q: string) => Promise<void>;
  onGenerateInsights: () => Promise<void>;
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

export function AiView({
  messages,
  insights,
  busy,
  onSend,
  onGenerateInsights,
}: AiViewProps) {
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  const scrollSlider = (delta: number) => {
    sliderRef.current?.scrollBy({ left: delta, behavior: "smooth" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q || busy) return;
    setInput("");
    await onSend(q);
  };

  return (
    <div className="h-full flex flex-col gap-3 min-h-0">
      {/* 1. Glowing Official SpendTrace Company Logo AI Header + Smart Insights */}
      <div className="m-card p-4 shrink-0">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <SpendTraceAiLogo size={42} active={busy} />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[17px] font-bold text-[var(--text-primary)]">
                  SpendTrace AI
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)]">
                  Live Data
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Reads live budgets, debits/credits, YTD P&amp;L, invoices, collections &amp; goals
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onGenerateInsights}
            className="m-btn-primary shrink-0"
          >
            <SpendTracePulseSvg size={15} />
            <span>{busy ? "Analyzing..." : "Smart Insights"}</span>
          </button>
        </div>

        {insights && (
          <div className="mt-3 p-3.5 rounded-[12px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] max-h-[135px] overflow-y-auto">
            <FormattedMarkdown text={insights} />
          </div>
        )}
      </div>

      {/* 2. Scrollable Chat History (flex-1 min-h-0 guarantees slider + composer stay 100% in viewport!) */}
      <div className="m-card flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`flex ${m.is_user ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[78%] rounded-[14px] px-4 py-2.5 border ${
                m.is_user
                  ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                  : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)]"
              }`}
            >
              {m.is_user ? (
                <p className="text-[13.5px] leading-relaxed font-medium">{m.text}</p>
              ) : (
                <FormattedMarkdown text={m.text} />
              )}
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] animate-pulse pl-1">
            <SpendTracePulseSvg size={14} />
            <span>SpendTrace AI is thinking...</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* 3. Horizontal Suggestion Slider — Directly Above the Input Box! */}
      <div className="shrink-0 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => scrollSlider(-260)}
          title="Scroll suggestions left"
          className="m-icon-btn !w-7 !h-7 !border !border-[var(--border-subtle)] !bg-[var(--bg-card)] shrink-0"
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
          className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto py-0.5 scroll-smooth"
          style={{ scrollbarWidth: "none" }}
        >
          {SUGGESTION_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={busy}
              onClick={() => onSend(prompt)}
              className="h-[32px] px-3.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
            >
              {prompt}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => scrollSlider(260)}
          title="Scroll suggestions right"
          className="m-icon-btn !w-7 !h-7 !border !border-[var(--border-subtle)] !bg-[var(--bg-card)] shrink-0"
        >
          <ChevronRight size={14} />
        </button>
      </div>

      {/* 4. Docked Bottom Composer Bar */}
      <form onSubmit={handleSubmit} className="m-card px-3.5 py-2.5 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] pointer-events-none">
              <SpendTracePulseSvg size={15} />
            </span>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask SpendTrace AI anything..."
              className="m-input w-full !pl-9"
            />
          </div>
          <button type="submit" disabled={busy} className="m-btn-primary shrink-0">
            <Send size={15} />
            <span>Send</span>
          </button>
        </div>
      </form>
    </div>
  );
}
