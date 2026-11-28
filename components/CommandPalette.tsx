"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Plus,
  ScanLine,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  ReceiptText,
  Layers,
  TrendingUp,
  BriefcaseBusiness,
  Settings,
  Eye,
  Moon,
  Lock,
  RefreshCw,
  Users,
  CornerDownLeft,
} from "lucide-react";
import { AppStatePayload, TabId, formatMoney, formatIntDatePretty } from "@/lib/types";
import { SpendTracePulseSvg } from "./BrandLogos";

interface CommandItem {
  id: string;
  group: string;
  label: string;
  sub?: string;
  icon: React.ReactNode;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  state: AppStatePayload;
  onSelectTab: (tab: TabId) => void;
  onSelectCollection: (id: string) => void;
  onNewTransaction: () => void;
  onOpenReceiptScanner: () => void;
  onOpenSmartImport: () => void;
  onExportPdf: (scope: "month" | "year") => void;
  onToggleTheme: () => void;
  onTogglePrivacy: () => void;
  onLockApp: () => void;
  onCheckUpdates: () => void;
  onAiQuickLog: (text: string) => void;
}

export function CommandPalette({
  open,
  onClose,
  state,
  onSelectTab,
  onSelectCollection,
  onNewTransaction,
  onOpenReceiptScanner,
  onOpenSmartImport,
  onExportPdf,
  onToggleTheme,
  onTogglePrivacy,
  onLockApp,
  onCheckUpdates,
  onAiQuickLog,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim();
    const low = q.toLowerCase();
    const list: CommandItem[] = [];

    // Inline AI Quick Log command when user types "> ..." or "log: ..."
    if (q.startsWith(">") || low.startsWith("log:")) {
      const sentence = q.replace(/^(>|log:)\s*/i, "").trim();
      if (sentence) {
        list.push({
          id: "ai-quick-log",
          group: "SpendTrace AI",
          label: `AI Quick Log: "${sentence}"`,
          sub: "Parse and add to this month's ledger",
          icon: <SpendTracePulseSvg size={15} />,
          run: () => {
            onClose();
            onAiQuickLog(sentence);
          },
        });
      }
    }

    const actions: CommandItem[] = [
      {
        id: "act-new-tx",
        group: "Quick Actions",
        label: "New Transaction (Debit / Credit)",
        sub: "Record an entry with optional multi-currency conversion",
        icon: <Plus size={15} />,
        run: () => {
          onClose();
          onNewTransaction();
        },
      },
      {
        id: "act-scan-receipt",
        group: "Quick Actions",
        label: "Scan Receipt or UPI Screenshot (AI Vision)",
        sub: "Drop a photo or bill — auto-extract merchant, amount & category",
        icon: <ScanLine size={15} />,
        run: () => {
          onClose();
          onOpenReceiptScanner();
        },
      },
      {
        id: "act-smart-csv",
        group: "Quick Actions",
        label: "Smart Bank / UPI Statement Import (CSV)",
        sub: "Auto-map columns, skip duplicates & AI-categorize rows",
        icon: <FileSpreadsheet size={15} />,
        run: () => {
          onClose();
          onOpenSmartImport();
        },
      },
      {
        id: "act-pdf-month",
        group: "Quick Actions",
        label: "Export Monthly Executive PDF Report",
        sub: "Branded summary with KPIs, categories, tax deductibles & ledger",
        icon: <FileText size={15} />,
        run: () => {
          onClose();
          onExportPdf("month");
        },
      },
      {
        id: "act-pdf-year",
        group: "Quick Actions",
        label: "Export Annual Executive PDF Report",
        sub: "Full-year financial report ready for accountants & tax filing",
        icon: <FileText size={15} />,
        run: () => {
          onClose();
          onExportPdf("year");
        },
      },
      {
        id: "act-privacy",
        group: "Preferences",
        label: state.privacy_mode ? "Disable Privacy Mode (Show Amounts)" : "Enable Privacy Mode (Blur Amounts)",
        icon: <Eye size={15} />,
        run: () => {
          onClose();
          onTogglePrivacy();
        },
      },
      {
        id: "act-theme",
        group: "Preferences",
        label: state.theme === "dark" ? "Switch to Alabaster Light Glass" : "Switch to Obsidian Dark Glass",
        icon: <Moon size={15} />,
        run: () => {
          onClose();
          onToggleTheme();
        },
      },
      {
        id: "act-update",
        group: "Preferences",
        label: "Check for SpendTrace OTA Updates",
        icon: <RefreshCw size={15} />,
        run: () => {
          onClose();
          onCheckUpdates();
        },
      },
    ];

    if (state.pin_enabled) {
      actions.push({
        id: "act-lock",
        group: "Preferences",
        label: "Lock SpendTrace Now (PIN Lock)",
        icon: <Lock size={15} />,
        run: () => {
          onClose();
          onLockApp();
        },
      });
    }

    const nav: CommandItem[] = [
      { id: "nav-dash", group: "Navigation", label: "Go to Dashboard", icon: <LayoutDashboard size={15} />, run: () => { onSelectTab("dashboard"); onClose(); } },
      { id: "nav-tx", group: "Navigation", label: "Go to Transactions", icon: <ReceiptText size={15} />, run: () => { onSelectTab("transactions"); onClose(); } },
      { id: "nav-col", group: "Navigation", label: "Go to Collections", icon: <Layers size={15} />, run: () => { onSelectTab("collections"); onClose(); } },
      { id: "nav-ana", group: "Navigation", label: "Go to Analytics & Goals", icon: <TrendingUp size={15} />, run: () => { onSelectTab("analytics"); onClose(); } },
      { id: "nav-hub", group: "Navigation", label: "Go to Finance Hub (Invoices, Tax, Wallets, People & IOUs)", icon: <BriefcaseBusiness size={15} />, run: () => { onSelectTab("hub"); onClose(); } },
      { id: "nav-ai", group: "Navigation", label: "Go to SpendTrace AI", icon: <SpendTracePulseSvg size={15} />, run: () => { onSelectTab("ai"); onClose(); } },
      { id: "nav-set", group: "Navigation", label: "Go to Settings", icon: <Settings size={15} />, run: () => { onSelectTab("settings"); onClose(); } },
    ];

    for (const item of [...actions, ...nav]) {
      if (!low || item.label.toLowerCase().includes(low) || (item.sub && item.sub.toLowerCase().includes(low))) {
        list.push(item);
      }
    }

    // Matching collections
    for (const col of state.collections) {
      if (!low || col.name.toLowerCase().includes(low)) {
        list.push({
          id: `col-${col.id}`,
          group: "Collections",
          label: col.name,
          sub: col.sector,
          icon: <Layers size={15} />,
          run: () => {
            onSelectCollection(col.id);
            onClose();
          },
        });
      }
    }

    // Matching open IOUs when searching
    if (low) {
      for (const iou of (state.ious || []).filter((i) => !i.settled)) {
        if (iou.person.toLowerCase().includes(low) || iou.note.toLowerCase().includes(low)) {
          list.push({
            id: `iou-${iou.id}`,
            group: "People & IOUs",
            label: `${iou.person} (${iou.direction === "lent" ? "owes you" : "you owe"})`,
            sub: `${formatMoney(iou.amount - iou.paid_amount, state.currency, state.privacy_mode)}${iou.note ? ` • ${iou.note}` : ""}`,
            icon: <Users size={15} />,
            run: () => {
              onSelectTab("hub");
              onClose();
            },
          });
        }
      }

      // Matching recent transactions
      let txCount = 0;
      for (const e of state.expenses) {
        if (txCount >= 6) break;
        if (e.title.toLowerCase().includes(low) || e.notes.toLowerCase().includes(low)) {
          txCount++;
          list.push({
            id: `tx-${e.id}`,
            group: "Transactions",
            label: e.title,
            sub: `${formatIntDatePretty(e.date)} • ${e.amount > 0 ? "+" : ""}${formatMoney(e.amount, state.currency, state.privacy_mode)}`,
            icon: <ReceiptText size={15} />,
            run: () => {
              onSelectTab("transactions");
              onClose();
            },
          });
        }
      }
    }

    return list.slice(0, 14);
  }, [
    query,
    state,
    onClose,
    onSelectTab,
    onSelectCollection,
    onNewTransaction,
    onOpenReceiptScanner,
    onOpenSmartImport,
    onExportPdf,
    onToggleTheme,
    onTogglePrivacy,
    onLockApp,
    onCheckUpdates,
    onAiQuickLog,
  ]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === "Enter" && items[selectedIdx]) {
      e.preventDefault();
      items[selectedIdx].run();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[120] bg-black/55 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -8 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className="glass-popover w-full max-w-[580px] overflow-hidden shadow-2xl"
          >
            <div className="flex items-center gap-3 px-4 h-[52px] border-b border-[var(--border-subtle)]">
              <Search size={17} className="text-[var(--accent)] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder='Search commands, transactions, or type "> coffee 180" to AI log...'
                className="flex-1 bg-transparent text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              <kbd className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                ESC
              </kbd>
            </div>

            <div className="max-h-[380px] overflow-y-auto p-2 space-y-1">
              {items.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                  No matching commands or records. Try typing <code className="text-[var(--accent)]">&gt; lunch 250</code> to log via AI.
                </div>
              ) : (
                items.map((item, idx) => {
                  const active = idx === selectedIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onClick={item.run}
                      className={`w-full px-3 py-2.5 rounded-[12px] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                        active
                          ? "bg-[var(--accent-soft)] border border-[var(--border-strong)]"
                          : "border border-transparent hover:bg-[var(--bg-hover)]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 ${
                            active
                              ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                              : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {item.icon}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                            {item.label}
                          </div>
                          {item.sub && (
                            <div className="text-[11px] text-[var(--text-muted)] truncate">
                              {item.sub}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-semibold text-[var(--text-muted)] uppercase">
                          {item.group}
                        </span>
                        {active && <CornerDownLeft size={13} className="text-[var(--accent)]" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-4 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
              <span>↑↓ Navigate &bull; Enter Run &bull; Type &gt; for AI Quick Log</span>
              <span>SpendTrace Command</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
