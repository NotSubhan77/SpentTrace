"use client";

import React, { useEffect, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Eye, EyeOff, Moon, Sun, Plus, X } from "lucide-react";
import {
  AppStatePayload,
  Category,
  ChatMessage,
  Collection,
  CollectionItem,
  Expense,
  MonthKey,
  SavingsGoal,
  Subscription,
  TabId,
  currentMonthKey,
  daysInMonth,
  monthAsYm,
  monthEndDate,
  monthStartDate,
} from "@/lib/types";
import { api } from "@/lib/api";
import { StartupSplash } from "@/components/BrandLogos";
import { Sidebar } from "@/components/Sidebar";
import { MonthPicker } from "@/components/MonthPicker";
import { DashboardView } from "@/components/DashboardView";
import { TransactionsView } from "@/components/TransactionsView";
import { CollectionsView } from "@/components/CollectionsView";
import { AnalyticsView } from "@/components/AnalyticsView";
import { HubView } from "@/components/HubView";
import { AiView } from "@/components/AiView";
import { SettingsView } from "@/components/SettingsView";
import {
  AmountModal,
  CategoryEditModal,
  CollectionModal,
  ConfirmResetModal,
  GoalModal,
  ItemEditModal,
  SubModal,
  TransactionModal,
  monthLabelFull,
} from "@/components/Modals";

const HEADER_META: Record<TabId, { title: string; subtitle: string }> = {
  dashboard: {
    title: "Overview",
    subtitle: "Your month, spending pace & SpendTrace AI quick log",
  },
  transactions: {
    title: "Transactions",
    subtitle: "Debits & Credits ledger, wallet filters, CSV & deductibles",
  },
  collections: {
    title: "Collections",
    subtitle: "AI-tailored lifecycle planner for any industry — Wishlist, Owned, Gifted & Refunded",
  },
  analytics: {
    title: "Analytics & Goals",
    subtitle: "Interactive charts, category limits, savings goals & recurring bills",
  },
  hub: {
    title: "Finance Hub",
    subtitle: "Invoices, P&L & Tax estimator, multi-wallet balances & calculators",
  },
  ai: {
    title: "SpendTrace AI",
    subtitle: "Live advisor for personal, freelance & business finances",
  },
  settings: {
    title: "Settings",
    subtitle: "9 Industry presets, global currencies, backups, Google Drive & in-app updates",
  },
};

export default function SpendTraceApp() {
  const [splash, setSplash] = useState(true);
  const [state, setState] = useState<AppStatePayload | null>(null);
  const [tab, setTab] = useState<TabId>("dashboard");
  const [activeMonth, setActiveMonth] = useState<MonthKey>(() => currentMonthKey());
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // AI state
  const [aiBusy, setAiBusy] = useState(false);
  const [aiInsights, setAiInsights] = useState<string | null>(null);
  const [magicStatus, setMagicStatus] = useState<string | null>(null);
  const [aiMessages, setAiMessages] = useState<ChatMessage[]>([
    {
      is_user: false,
      text: "Welcome to **SpendTrace AI**. Ask me about your monthly pace, YTD spending, tax deductibles, invoices, or planned items across any of your Collections.",
    },
  ]);

  // Modals
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Expense | null>(null);
  const [monthBudgetOpen, setMonthBudgetOpen] = useState(false);
  const [colModalOpen, setColModalOpen] = useState(false);
  const [editingCol, setEditingCol] = useState<Collection | null>(null);
  const [editingItem, setEditingItem] = useState<CollectionItem | null>(null);
  const [allowanceTarget, setAllowanceTarget] = useState<{
    col: Collection;
    current: number;
  } | null>(null);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [editingSub, setEditingSub] = useState<Subscription | null>(null);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const applyNewState = useCallback((next: AppStatePayload) => {
    setState(next);
    setActiveCollectionId((prev) => {
      if (prev && next.collections.some((c) => c.id === prev)) return prev;
      return next.collections[0]?.id ?? null;
    });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setSplash(false), 820);
    api
      .getState()
      .then(applyNewState)
      .catch((err) => setErrorBanner(String(err)));
    return () => clearTimeout(timer);
  }, [applyNewState]);

  useEffect(() => {
    if (!state) return;
    const html = document.documentElement;
    if (state.theme === "dark") html.classList.add("dark");
    else html.classList.remove("dark");
  }, [state]);

  const runMutation = useCallback(
    async (fn: () => Promise<AppStatePayload>) => {
      try {
        setErrorBanner(null);
        const next = await fn();
        applyNewState(next);
      } catch (e) {
        setErrorBanner(String(e));
      }
    },
    [applyNewState]
  );

  const getMonthStats = useCallback(
    (m: MonthKey) => {
      if (!state) return { budget: 0, spent: 0, income: 0 };
      const ym = monthAsYm(m);
      const start = monthStartDate(m);
      const end = monthEndDate(m);
      let spent = 0;
      let income = 0;
      for (const e of state.expenses) {
        if (e.date >= start && e.date <= end) {
          if (e.amount < 0) spent += -e.amount;
          else income += e.amount;
        }
      }
      const budget = state.monthly_budgets[ym] ?? state.default_monthly_budget;
      return { budget, spent, income };
    },
    [state]
  );

  const activeStats = getMonthStats(activeMonth);
  const activeRemaining = activeStats.budget - activeStats.spent;

  const editingItemCollection = editingItem
    ? state?.collections.find((c) => c.id === editingItem.collection_id) ?? null
    : null;

  const handleMagicLog = async (sentence: string) => {
    setAiBusy(true);
    setErrorBanner(null);
    setMagicStatus("SpendTrace AI is parsing your entry...");
    try {
      const res = await api.aiMagicLog(activeMonth, sentence);
      applyNewState(res.state);
      setMagicStatus(`Logged ${res.count} item(s) via SpendTrace AI`);
    } catch (e) {
      setMagicStatus(null);
      setErrorBanner(String(e));
    } finally {
      setAiBusy(false);
    }
  };

  const handleAiSend = async (question: string) => {
    setAiMessages((prev) => [...prev, { is_user: true, text: question }]);
    setAiBusy(true);
    setErrorBanner(null);
    try {
      const reply = await api.aiChat(activeMonth, question);
      setAiMessages((prev) => [...prev, { is_user: false, text: reply }]);
    } catch (e) {
      setErrorBanner(String(e));
    } finally {
      setAiBusy(false);
    }
  };

  const handleAiInsights = async () => {
    setAiBusy(true);
    setErrorBanner(null);
    try {
      const text = await api.aiInsights(activeMonth);
      setAiInsights(text);
    } catch (e) {
      setErrorBanner(String(e));
    } finally {
      setAiBusy(false);
    }
  };

  const handleAiGenerateStatuses = async (
    name: string,
    sector: string,
    description: string
  ): Promise<string[] | null> => {
    try {
      setErrorBanner(null);
      return await api.aiGenerateStatuses(name, sector, description);
    } catch (e) {
      setErrorBanner(String(e));
      return null;
    }
  };

  const handleAiRefreshCollectionStatuses = async (col: Collection) => {
    const generated = await handleAiGenerateStatuses(col.name, col.sector, col.description);
    if (generated && generated.length >= 2) {
      await runMutation(() =>
        api.upsertCollection({
          ...col,
          status_options: generated,
          wishlist_label: generated[0] || col.wishlist_label,
          owned_label: generated[1] || col.owned_label,
        })
      );
    }
  };

  const meta = HEADER_META[tab];

  return (
    <div className="h-screen w-screen overflow-hidden flex material-canvas text-[var(--text-primary)]">
      <StartupSplash visible={splash} />

      {state && (
        <>
          <Sidebar
            tab={tab}
            onSelectTab={setTab}
            collections={state.collections}
            collectionItems={state.collection_items}
            activeCollectionId={activeCollectionId}
            onSelectCollection={(id) => {
              setActiveCollectionId(id);
              setTab("collections");
            }}
            onNewCollection={() => {
              setEditingCol(null);
              setColModalOpen(true);
            }}
            activeMonth={activeMonth}
            monthRemaining={activeRemaining}
            currency={state.currency}
            privacy={state.privacy_mode}
            aiBusy={aiBusy}
            appVersion={state.app_version || "0.00.1"}
          />

          <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
            {/* Top Header Bar */}
            <header className="shrink-0 px-6 pt-4 pb-3 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h1 className="text-[21px] font-bold tracking-tight text-[var(--text-primary)] leading-tight truncate">
                  {meta.title}
                </h1>
                <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                  {meta.subtitle}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <MonthPicker
                  activeMonth={activeMonth}
                  onChangeMonth={setActiveMonth}
                  getMonthStats={getMonthStats}
                  currency={state.currency}
                  privacy={state.privacy_mode}
                />

                <button
                  type="button"
                  onClick={() =>
                    runMutation(() =>
                      api.setPref("privacy_mode", state.privacy_mode ? "0" : "1")
                    )
                  }
                  title="Hide or show amounts"
                  className={`m-icon-btn !w-[36px] !h-[36px] !border !border-[var(--border-subtle)] !bg-[var(--bg-card)] ${
                    state.privacy_mode
                      ? "!text-[var(--text-primary)] !border-[var(--border-strong)]"
                      : ""
                  }`}
                >
                  {state.privacy_mode ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    runMutation(() =>
                      api.setPref("theme", state.theme === "dark" ? "light" : "dark")
                    )
                  }
                  title="Switch Obsidian Black / Alabaster White theme"
                  className="m-icon-btn !w-[36px] !h-[36px] !border !border-[var(--border-subtle)] !bg-[var(--bg-card)]"
                >
                  {state.theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
                </button>
              </div>
            </header>

            {errorBanner && (
              <div className="mx-6 mb-2 px-4 py-2.5 rounded-[11px] bg-[var(--red-soft)] border border-[var(--red)]/40 text-xs font-medium text-[var(--red)] flex items-center justify-between gap-3 shrink-0">
                <span>{errorBanner}</span>
                <button
                  type="button"
                  onClick={() => setErrorBanner(null)}
                  className="hover:opacity-75 cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            )}

            <main
              className={`flex-1 min-h-0 px-6 pb-4 ${
                tab === "ai" ? "overflow-hidden" : "overflow-y-auto"
              }`}
            >
              <AnimatePresence mode="wait">
                <motion.div
                  key={tab}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: "easeOut" }}
                  className={tab === "ai" ? "h-full" : ""}
                >
                  {tab === "dashboard" && (
                    <DashboardView
                      state={state}
                      activeMonth={activeMonth}
                      onEditMonthBudget={() => setMonthBudgetOpen(true)}
                      onMagicLog={handleMagicLog}
                      magicStatus={magicStatus}
                      aiBusy={aiBusy}
                      onQuickAddExpense={(exp) =>
                        runMutation(() => api.upsertExpense(exp))
                      }
                      onError={setErrorBanner}
                      onJumpTab={setTab}
                      onJumpCollection={(id) => {
                        setActiveCollectionId(id);
                        setTab("collections");
                      }}
                    />
                  )}

                  {tab === "transactions" && (
                    <TransactionsView
                      state={state}
                      activeMonth={activeMonth}
                      onEditExpense={(e) => {
                        setEditingTx(e);
                        setTxModalOpen(true);
                      }}
                      onDeleteExpense={(id) =>
                        runMutation(() => api.deleteExpense(id))
                      }
                      onToggleTax={(e) =>
                        runMutation(() =>
                          api.upsertExpense({ ...e, tax_deductible: !e.tax_deductible })
                        )
                      }
                      onExportCsv={async () => {
                        try {
                          await api.exportCsvDialog();
                        } catch (e) {
                          setErrorBanner(String(e));
                        }
                      }}
                      onImportCsv={async () => {
                        try {
                          const next = await api.importCsvDialog();
                          if (next) applyNewState(next);
                        } catch (e) {
                          setErrorBanner(String(e));
                        }
                      }}
                    />
                  )}

                  {tab === "collections" && (
                    <CollectionsView
                      state={state}
                      activeMonth={activeMonth}
                      activeCollectionId={activeCollectionId}
                      onSelectCollection={setActiveCollectionId}
                      onNewCollection={() => {
                        setEditingCol(null);
                        setColModalOpen(true);
                      }}
                      onEditCollection={(c) => {
                        setEditingCol(c);
                        setColModalOpen(true);
                      }}
                      onDeleteCollection={(id) =>
                        runMutation(() => api.deleteCollection(id))
                      }
                      onEditAllowance={(col, current) =>
                        setAllowanceTarget({ col, current })
                      }
                      onAddItem={(item) =>
                        runMutation(() => api.upsertCollectionItem(item))
                      }
                      onUpdateItemStatus={(item, newStatus) =>
                        runMutation(() =>
                          api.upsertCollectionItem({ ...item, status: newStatus })
                        )
                      }
                      onEditItem={(item) => setEditingItem(item)}
                      onDeleteItem={(id) =>
                        runMutation(() => api.deleteCollectionItem(id))
                      }
                      onBuyItem={(item, col) =>
                        runMutation(() =>
                          api.purchaseItemInMonth(
                            item.id,
                            col.id,
                            activeMonth.year,
                            activeMonth.month
                          )
                        )
                      }
                      onUndoBuy={(item) =>
                        runMutation(() => api.unpurchaseItem(item.id))
                      }
                      onAiRefreshStatuses={handleAiRefreshCollectionStatuses}
                    />
                  )}

                  {tab === "analytics" && (
                    <AnalyticsView
                      state={state}
                      activeMonth={activeMonth}
                      onAddGoalModal={() => {
                        setEditingGoal(null);
                        setGoalModalOpen(true);
                      }}
                      onEditGoal={(g) => {
                        setEditingGoal(g);
                        setGoalModalOpen(true);
                      }}
                      onAddGoalContrib={(g, delta) =>
                        runMutation(() =>
                          api.upsertGoal({ ...g, saved_amount: g.saved_amount + delta })
                        )
                      }
                      onDeleteGoal={(id) => runMutation(() => api.deleteGoal(id))}
                      onAddSubModal={() => {
                        setEditingSub(null);
                        setSubModalOpen(true);
                      }}
                      onEditSub={(s) => {
                        setEditingSub(s);
                        setSubModalOpen(true);
                      }}
                      onPaySub={(s) => {
                        const day = Math.min(s.billing_day, daysInMonth(activeMonth));
                        const date =
                          activeMonth.year * 10000 + activeMonth.month * 100 + day;
                        return runMutation(() =>
                          api.upsertExpense({
                            id: crypto.randomUUID(),
                            title: s.name,
                            category_id: s.category_id,
                            amount: -Math.abs(s.amount),
                            date,
                            notes: "Recurring bill paid",
                            linked_item_id: null,
                            tax_deductible: false,
                            account_id: state.accounts[0]?.id ?? "acc_main",
                            project: "",
                            reimbursable: false,
                          })
                        );
                      }}
                      onDeleteSub={(id) =>
                        runMutation(() => api.deleteSubscription(id))
                      }
                      onEditCategory={(c) => setEditingCategory(c)}
                    />
                  )}

                  {tab === "hub" && (
                    <HubView
                      state={state}
                      activeMonth={activeMonth}
                      onUpsertInvoice={(inv) =>
                        runMutation(() => api.upsertInvoice(inv))
                      }
                      onDeleteInvoice={(id) =>
                        runMutation(() => api.deleteInvoice(id))
                      }
                      onMarkInvoicePaid={(id) =>
                        runMutation(() => api.markInvoicePaid(id))
                      }
                      onUnmarkInvoicePaid={(id) =>
                        runMutation(() => api.unmarkInvoicePaid(id))
                      }
                      onExportInvoiceHtml={async (id) => {
                        try {
                          await api.exportInvoiceHtml(id);
                        } catch (e) {
                          setErrorBanner(String(e));
                        }
                      }}
                      onSetTaxRate={(pct) =>
                        runMutation(() => api.setPref("tax_rate_pct", String(pct)))
                      }
                      onExportTaxCsv={async (year) => {
                        try {
                          await api.exportTaxReportCsv(year);
                        } catch (e) {
                          setErrorBanner(String(e));
                        }
                      }}
                      onUpsertAccount={(acc) =>
                        runMutation(() => api.upsertAccount(acc))
                      }
                      onDeleteAccount={(id) =>
                        runMutation(() => api.deleteAccount(id))
                      }
                      onLogQuickExpense={(exp) =>
                        runMutation(() => api.upsertExpense(exp))
                      }
                      onError={setErrorBanner}
                    />
                  )}

                  {tab === "ai" && (
                    <AiView
                      messages={aiMessages}
                      insights={aiInsights}
                      busy={aiBusy}
                      onSend={handleAiSend}
                      onGenerateInsights={handleAiInsights}
                    />
                  )}

                  {tab === "settings" && (
                    <SettingsView
                      state={state}
                      activeMonth={activeMonth}
                      onApplyPreset={(preset) =>
                        runMutation(() => api.applyPreset(preset))
                      }
                      onSetTheme={(t) => runMutation(() => api.setPref("theme", t))}
                      onSetCurrency={(sym) =>
                        runMutation(() => api.setPref("currency", sym))
                      }
                      onDetectCurrency={() =>
                        runMutation(() => api.detectCurrency())
                      }
                      onSetDefaultBudget={(cents) =>
                        runMutation(() =>
                          api.setPref("default_monthly_budget", String(cents))
                        )
                      }
                      onSetApiKey={(key) =>
                        runMutation(() => api.setPref("gemini_api_key", key))
                      }
                      onAddCategory={(c) =>
                        runMutation(() => api.upsertCategory(c))
                      }
                      onEditCategory={(c) => setEditingCategory(c)}
                      onDeleteCategory={(id) =>
                        runMutation(() => api.deleteCategory(id))
                      }
                      onBackup={async () => {
                        try {
                          await api.backupDbDialog();
                        } catch (e) {
                          setErrorBanner(String(e));
                        }
                      }}
                      onRestore={async () => {
                        try {
                          const next = await api.restoreDbDialog();
                          if (next) applyNewState(next);
                        } catch (e) {
                          setErrorBanner(String(e));
                        }
                      }}
                      onRequestResetBlank={() => setConfirmResetOpen(true)}
                      onSetPref={(k, v) => runMutation(() => api.setPref(k, v))}
                      onPickBackupFolder={async () => {
                        try {
                          const next = await api.pickBackupFolder();
                          if (next) applyNewState(next);
                        } catch (e) {
                          setErrorBanner(String(e));
                        }
                      }}
                      onRunAutoBackupNow={async () => {
                        try {
                          setErrorBanner(null);
                          const res = await api.runAutoBackupNow();
                          applyNewState(res.state);
                          return `Saved backup to ${res.dest}${
                            res.cloudUploaded ? " & synced to Google Drive" : ""
                          }`;
                        } catch (e) {
                          setErrorBanner(String(e));
                          return null;
                        }
                      }}
                      onGdriveImportJson={async () => {
                        try {
                          setErrorBanner(null);
                          const next = await api.gdriveImportOAuthJson();
                          if (next) {
                            applyNewState(next);
                            return "Google OAuth Desktop JSON imported — click Connect Google Drive!";
                          }
                          return null;
                        } catch (e) {
                          setErrorBanner(String(e));
                          return null;
                        }
                      }}
                      onGdriveSaveClient={async (clientId, clientSecret) => {
                        try {
                          setErrorBanner(null);
                          const next = await api.gdriveSaveOAuthClient(clientId, clientSecret);
                          applyNewState(next);
                          return "Google App credentials saved — click Connect Google Drive!";
                        } catch (e) {
                          setErrorBanner(String(e));
                          return null;
                        }
                      }}
                      onGdriveConnect={async () => {
                        try {
                          setErrorBanner(null);
                          const res = await api.gdriveConnect();
                          applyNewState(res.state);
                          return `Connected Google Drive${res.email ? ` (${res.email})` : ""}!`;
                        } catch (e) {
                          setErrorBanner(String(e));
                          return null;
                        }
                      }}
                      onGdriveDisconnect={() =>
                        runMutation(() => api.gdriveDisconnect())
                      }
                      onUploadBackupGdrive={async () => {
                        try {
                          setErrorBanner(null);
                          const res = await api.uploadBackupGdrive();
                          applyNewState(res.state);
                          return `Uploaded ${res.fileName} to Google Drive (SpendTrace Backups folder)`;
                        } catch (e) {
                          setErrorBanner(String(e));
                          return null;
                        }
                      }}
                      onCheckForUpdates={async (repo) => {
                        try {
                          setErrorBanner(null);
                          return await api.checkForUpdates(repo);
                        } catch (e) {
                          setErrorBanner(String(e));
                          return null;
                        }
                      }}
                      onDownloadUpdate={async (url) => {
                        try {
                          setErrorBanner(null);
                          const res = await api.downloadAndInstallUpdate(url);
                          return `Installer launched from ${res.path}`;
                        } catch (e) {
                          setErrorBanner(String(e));
                          return null;
                        }
                      }}
                      onOpenExternal={async (url) => {
                        try {
                          await api.openExternalUrl(url);
                        } catch (e) {
                          setErrorBanner(String(e));
                        }
                      }}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>

          {/* Monochrome High-Contrast Bottom-Right Floating Action Button */}
          <AnimatePresence>
            {tab !== "ai" && (
              <motion.button
                initial={{ opacity: 0, scale: 0.85, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.85, y: 12 }}
                whileHover={{ scale: 1.04, y: -2 }}
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={() => {
                  setEditingTx(null);
                  setTxModalOpen(true);
                }}
                title="Log a new transaction"
                style={{ boxShadow: "var(--fab-shadow)" }}
                className="fixed bottom-6 right-6 z-40 h-[50px] px-5 rounded-full bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-[var(--accent-btn-fg)] font-semibold text-[14px] inline-flex items-center gap-2 border border-[var(--border-strong)] cursor-pointer"
              >
                <Plus size={19} strokeWidth={2.5} />
                <span>Add</span>
              </motion.button>
            )}
          </AnimatePresence>

          {/* Modals */}
          <TransactionModal
            open={txModalOpen}
            editing={editingTx}
            categories={state.categories}
            accounts={state.accounts}
            onClose={() => setTxModalOpen(false)}
            onSave={(exp) => runMutation(() => api.upsertExpense(exp))}
            onError={setErrorBanner}
          />

          <AmountModal
            open={monthBudgetOpen}
            title={`Set ${monthLabelFull(activeMonth)} Budget`}
            label="Monthly spending limit:"
            initialCents={activeStats.budget}
            onClose={() => setMonthBudgetOpen(false)}
            onSave={(cents) =>
              runMutation(() => api.setMonthlyBudget(monthAsYm(activeMonth), cents))
            }
          />

          <CollectionModal
            open={colModalOpen}
            editing={editingCol}
            categories={state.categories}
            onClose={() => setColModalOpen(false)}
            onSave={(col) => runMutation(() => api.upsertCollection(col))}
            onAiGenerateStatuses={handleAiGenerateStatuses}
          />

          <ItemEditModal
            item={editingItem}
            statusOptions={
              editingItemCollection?.status_options ?? [
                "Wishlist",
                "Owned",
                "Purchased",
                "Gifted",
                "Refunded",
              ]
            }
            onClose={() => setEditingItem(null)}
            onSave={(item) => runMutation(() => api.upsertCollectionItem(item))}
          />

          <AmountModal
            open={Boolean(allowanceTarget)}
            title={`Set ${monthLabelFull(activeMonth)} Allowance`}
            label="Allocated money for this collection this month:"
            initialCents={allowanceTarget?.current ?? 0}
            onClose={() => setAllowanceTarget(null)}
            onSave={(cents) =>
              allowanceTarget
                ? runMutation(() =>
                    api.setCollectionMonthBudget(
                      allowanceTarget.col.id,
                      monthAsYm(activeMonth),
                      cents
                    )
                  )
                : Promise.resolve()
            }
          />

          <GoalModal
            open={goalModalOpen}
            editing={editingGoal}
            onClose={() => {
              setGoalModalOpen(false);
              setEditingGoal(null);
            }}
            onSave={(g) => runMutation(() => api.upsertGoal(g))}
          />

          <SubModal
            open={subModalOpen}
            editing={editingSub}
            categories={state.categories}
            onClose={() => {
              setSubModalOpen(false);
              setEditingSub(null);
            }}
            onSave={(s) => runMutation(() => api.upsertSubscription(s))}
          />

          <CategoryEditModal
            category={editingCategory}
            onClose={() => setEditingCategory(null)}
            onSave={(c) => runMutation(() => api.upsertCategory(c))}
          />

          <ConfirmResetModal
            open={confirmResetOpen}
            onClose={() => setConfirmResetOpen(false)}
            onConfirm={() => runMutation(() => api.seedBlank())}
          />
        </>
      )}
    </div>
  );
}
