"use client";

import React, { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  MonthKey,
  MONTHS_FULL,
  MONTHS_SHORT,
  addMonths,
  currentMonthKey,
  formatCompact,
  formatMoney,
  Cents,
} from "@/lib/types";

interface MonthPickerProps {
  activeMonth: MonthKey;
  onChangeMonth: (m: MonthKey) => void;
  getMonthStats: (m: MonthKey) => { budget: Cents; spent: Cents; income: Cents };
  currency: string;
  privacy: boolean;
}

export function MonthPicker({
  activeMonth,
  onChangeMonth,
  getMonthStats,
  currency,
  privacy,
}: MonthPickerProps) {
  const [open, setOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(activeMonth.year);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPickerYear(activeMonth.year);
  }, [activeMonth.year]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const curStats = getMonthStats(activeMonth);
  const prevMonth = addMonths(activeMonth, -1);
  const prevStats = getMonthStats(prevMonth);

  let deltaPct: number | null = null;
  if (prevStats.spent > 0 && curStats.spent > 0) {
    deltaPct = ((curStats.spent - prevStats.spent) / prevStats.spent) * 100;
  }

  let ytdSpent = 0;
  let ytdIncome = 0;
  const yearGrid = Array.from({ length: 12 }, (_, idx) => {
    const mk: MonthKey = { year: pickerYear, month: idx + 1 };
    const st = getMonthStats(mk);
    ytdSpent += st.spent;
    ytdIncome += st.income;
    return { mk, ...st };
  });

  const todayM = currentMonthKey();

  return (
    <div ref={containerRef} className="relative flex items-center gap-2.5">
      {/* Month-over-Month Delta Badge (cleanly separated, never overlaps title!) */}
      {deltaPct !== null && (
        <span
          className={`hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg text-[11.5px] font-semibold whitespace-nowrap ${
            deltaPct <= 0
              ? "bg-[var(--green-soft)] text-[var(--green)]"
              : "bg-[var(--red-soft)] text-[var(--red)]"
          }`}
        >
          {deltaPct <= 0 ? "↓" : "↑"} {Math.abs(Math.round(deltaPct))}% vs{" "}
          {MONTHS_SHORT[prevMonth.month - 1]}
        </span>
      )}

      {/* Compact Fixed-Width Segmented Liquid Glass Month Pill */}
      <div
        className={`h-[34px] sm:h-[38px] inline-flex items-center rounded-full glass-pill transition-colors ${
          open ? "!border-[var(--border-strong)]" : ""
        }`}
      >
        <button
          type="button"
          onClick={() => onChangeMonth(addMonths(activeMonth, -1))}
          title="Previous month"
          className="h-full w-6 sm:w-9 flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] rounded-l-full cursor-pointer transition-colors"
        >
          <ChevronLeft size={14} />
        </button>

        <div className="w-px h-4 bg-[var(--border-outer)]" />

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title="Open 12-Month Calendar Picker"
          className="h-full px-2 sm:px-3.5 flex items-center gap-1 sm:gap-2 text-[12px] sm:text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors whitespace-nowrap"
        >
          <Calendar size={13} className="text-[var(--accent)] shrink-0" />
          <span className="sm:hidden">
            {MONTHS_SHORT[activeMonth.month - 1]} &apos;{String(activeMonth.year).slice(-2)}
          </span>
          <span className="hidden sm:inline">
            {MONTHS_FULL[activeMonth.month - 1]} {activeMonth.year}
          </span>
          <ChevronDown
            size={12}
            className={`hidden sm:block text-[var(--text-muted)] transition-transform duration-200 ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>

        <div className="w-px h-4 bg-[var(--border-outer)]" />

        <button
          type="button"
          onClick={() => onChangeMonth(addMonths(activeMonth, 1))}
          title="Next month"
          className="h-full w-6 sm:w-9 flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] rounded-r-full cursor-pointer transition-colors"
        >
          <ChevronRight size={14} />
        </button>
      </div>

      {/* Animated 12-Month Calendar Picker Popover (glass-popover keeps true positioning!) */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className="fixed sm:absolute right-3 sm:right-0 top-[62px] sm:top-[46px] z-[90] w-[min(356px,calc(100vw-24px))] glass-popover p-4 shadow-2xl"
          >
            {/* Year Header */}
            <div className="flex items-center justify-between mb-3.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPickerYear((y) => y - 1)}
                  className="m-icon-btn !w-8 !h-8"
                  title="Previous year"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="text-base font-bold tracking-tight w-14 text-center">
                  {pickerYear}
                </span>
                <button
                  type="button"
                  onClick={() => setPickerYear((y) => y + 1)}
                  className="m-icon-btn !w-8 !h-8"
                  title="Next year"
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onChangeMonth(todayM);
                    setOpen(false);
                  }}
                  className="h-8 px-3 rounded-lg text-xs font-semibold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer transition-colors"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="m-icon-btn !w-8 !h-8"
                  title="Close"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* 4x3 Equal Month Grid */}
            <div className="grid grid-cols-4 gap-2">
              {yearGrid.map(({ mk, budget, spent }) => {
                const isSelected =
                  mk.year === activeMonth.year && mk.month === activeMonth.month;
                const isToday =
                  mk.year === todayM.year && mk.month === todayM.month;
                const over = budget > 0 && spent > budget;
                const frac =
                  budget > 0 ? Math.min(1, Math.max(0.08, spent / budget)) : 0.4;

                return (
                  <button
                    key={mk.month}
                    type="button"
                    onClick={() => {
                      onChangeMonth(mk);
                      setOpen(false);
                    }}
                    className={`h-[64px] rounded-[11px] px-2 py-2 flex flex-col items-center justify-between border cursor-pointer transition-all ${
                      isSelected
                        ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)] shadow-md"
                        : isToday
                        ? "bg-[var(--bg-input)] border-[var(--accent)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                        : "bg-[var(--bg-input)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <span className="text-[12.5px] font-semibold">
                      {MONTHS_SHORT[mk.month - 1]}
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        isSelected
                          ? "opacity-90"
                          : spent === 0
                          ? "text-[var(--text-muted)]"
                          : over
                          ? "text-[var(--red)]"
                          : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {spent > 0 ? formatCompact(spent, currency, privacy) : "—"}
                    </span>
                    <div
                      className={`w-full h-[3px] rounded-full overflow-hidden ${
                        isSelected ? "bg-current/25" : "bg-[var(--bg-elevated)]"
                      }`}
                    >
                      {spent > 0 && (
                        <div
                          style={{ width: `${Math.round(frac * 100)}%` }}
                          className={`h-full rounded-full ${
                            isSelected
                              ? "bg-current"
                              : over
                              ? "bg-[var(--red)]"
                              : "bg-[var(--accent)]"
                          }`}
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 2-Column YTD Footer */}
            <div className="mt-3.5 p-3 rounded-[11px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {pickerYear} Total Spent
                </div>
                <div className="text-[13.5px] font-bold text-[var(--text-primary)] mt-0.5">
                  {formatMoney(ytdSpent, currency, privacy)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {pickerYear} Total Income
                </div>
                <div className="text-[13.5px] font-bold text-[var(--green)] mt-0.5">
                  +{formatMoney(ytdIncome, currency, privacy)}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
