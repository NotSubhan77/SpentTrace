"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Eye, EyeOff, Moon, Sun, Plus, X, ArrowUpCircle, Search, Lock } from "lucide-react";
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
  UpdateCheckResult,
  currentMonthKey,
  monthAsYm,
  monthEndDate,
  monthStartDate,
} from "@/lib/types";
import { api, isDesktopElectron } from "@/lib/api";
import { StartupSplash } from "@/components/BrandLogos";
import { Sidebar } from "@/components/Sidebar";
import { MobileNav } from "@/components/MobileNav";
import { MonthPicker } from "@/components/MonthPicker";
import { DashboardView } from "@/components/DashboardView";
import { TransactionsView } from "@/components/TransactionsView";
import { CollectionsView } from "@/components/CollectionsView";
import { AnalyticsView } from "@/components/AnalyticsView";
import { HubView } from "@/components/HubView";
import { AiView } from "@/components/AiView";
import { SettingsView } from "@/components/SettingsView";
import { LoginView } from "@/components/LoginView";
import { DesktopLinkGate } from "@/components/DesktopLinkGate";
import { QrScannerModal } from "@/components/QrScannerModal";
import { CommandPalette } from "@/components/CommandPalette";
import { PinLockScreen } from "@/components/PinLockScreen";
import { ReceiptScannerModal, SmartImportModal } from "@/components/ProFeatureModals";
import {
  AmountModal,
  CategoryEditModal,
  CollectionModal,
  ConfirmResetModal,
  GoalModal,
  ItemEditModal,
  SubModal,
  TransactionModal,
  UpdateAvailableModal,
  monthLabelFull,
} from "@/components/Modals";

const HEADER_META: Record<TabId, { title: string; mobileTitle: string; subtitle: string }> = {
  dashboard: {
    title: "Overview",
    mobileTitle: "Overview",
    subtitle: "Quick entry, spending pace, savings goals & recurring bills",
  },
  transactions: {
    title: "Transactions",
    mobileTitle: "Ledger",
    subtitle: "Debits & Credits ledger, wallet filters, CSV & deductibles",
  },
  collections: {
    title: "Collections",
    mobileTitle: "Lists",
    subtitle: "AI-tailored lifecycle planner for any industry — Wishlist, Owned, Gifted & Refunded",
  },
  analytics: {
    title: "Analytics",
    mobileTitle: "Analytics",
    subtitle: "Multi-month cashflow, burn pace, category limits, collection trends & AI verdicts",
  },
  hub: {
    title: "Finance Hub",
    mobileTitle: "Hub",
    subtitle: "Invoices, P&L & Tax estimator, multi-wallet balances & calculators",
  },
  ai: {
    title: "SpendTrace AI",
    mobileTitle: "AI",
    subtitle: "Live advisor for personal, freelance & business finances",
  },
  settings: {
    title: "Settings",
    mobileTitle: "Settings",
    subtitle: "9 Industry presets, global currencies, Google Drive cloud backups, and updates",
  },
};

export default function SpendTraceApp() {
  const [splash, setSplash] = useState(true);
  const [state, setState] = useState<AppStatePayload | null>(null);
  const [tab, setTabState] = useState<TabId>("dashboard");
  const [mountedTabs, setMountedTabs] = useState<Set<TabId>>(() => new Set<TabId>(["dashboard"]));
  const [txLedgerSide, setTxLedgerSide] = useState<"debits" | "credits">("debits");
  const [activeMonth, setActiveMonth] = useState<MonthKey>(() => currentMonthKey());
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(null);
  const [settingsNavReq, setSettingsNavReq] = useState<{ section: string; seq: number } | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const setTab = useCallback((nextTab: TabId) => {
    setMountedTabs((prev) => {
      if (prev.has(nextTab)) return prev;
      const next = new Set(prev);
      next.add(nextTab);
      return next;
    });
    setTabState(nextTab);
  }, []);

  // Pre-warm Transactions tab right after initial Dashboard paint so the very first switch is <15ms!
  useEffect(() => {
    if (!state) return;
    const t = setTimeout(() => {
      setMountedTabs((prev) => {
        if (prev.has("transactions")) return prev;
        const next = new Set(prev);
        next.add("transactions");
        return next;
      });
    }, 120);
    return () => clearTimeout(t);
  }, [state]);

  // AI state
  const [aiBusy, setAiBusy] = useState(false);
  const [aiInsights, setAiInsights] = useState<string | null>(null);
  const [aiConclusion, setAiConclusion] = useState<string | null>(null);
  const [magicStatus, setMagicStatus] = useState<string | null>(null);
  const [aiMessages, setAiMessages] = useState<ChatMessage[]>([
    {
      is_user: false,
      text: "Welcome to **SpendTrace AI**. Ask me about your monthly pace, YTD spending, tax deductibles, invoices, or switch to **AI Log** to record expenses in plain English.",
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
  const [pendingUpdate, setPendingUpdate] = useState<UpdateCheckResult | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateCheckResult | null>(null);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);
  const [showLoginOverride, setShowLoginOverride] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptDefaultCredit, setReceiptDefaultCredit] = useState(false);
  const [txDefaultCredit, setTxDefaultCredit] = useState(false);
  const [smartImportOpen, setSmartImportOpen] = useState(false);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [appLocked, setAppLocked] = useState(false);

  const openReceiptScanner = useCallback((defaultCredit = false) => {
    setReceiptDefaultCredit(Boolean(defaultCredit));
    setReceiptOpen(true);
  }, []);
  const initialLockCheckedRef = useRef(false);
  const dismissedUpdateVerRef = useRef<string | null>(null);
  const lastUpdateCheckRef = useRef<number>(0);

  // Global Ctrl+K / Cmd+K Command Palette shortcut
  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        setAppLocked(true);
      }
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, []);

  // Auto-lock immediately when app is backgrounded/minimized if pin_lock_on_blur is enabled
  useEffect(() => {
    if (!state?.pin_enabled || !state.pin_lock_on_blur || appLocked) return;
    const onHide = () => {
      if (document.visibilityState === "hidden") setAppLocked(true);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [state?.pin_enabled, state?.pin_lock_on_blur, appLocked]);

  // Auto-lock on idle inactivity when PIN & idle timeout are enabled
  useEffect(() => {
    if (!state?.pin_enabled || !state.pin_idle_minutes || state.pin_idle_minutes <= 0 || appLocked) {
      return;
    }
    const ms = state.pin_idle_minutes * 60 * 1000;
    let timer = setTimeout(() => setAppLocked(true), ms);
    const bump = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setAppLocked(true), ms);
    };
    window.addEventListener("mousemove", bump, { passive: true });
    window.addEventListener("keydown", bump);
    window.addEventListener("mousedown", bump);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("mousemove", bump);
      window.removeEventListener("keydown", bump);
      window.removeEventListener("mousedown", bump);
    };
  }, [state?.pin_enabled, state?.pin_idle_minutes, appLocked]);

  useEffect(() => {
    const unsub1 = api.onUpdateDownloadProgress((data) => {
      setUpdateProgress(data.percent);
    });
    const unsub2 = api.onPhoneLinkChanged((nextState) => {
      setState(nextState);
    });
    return () => {
      unsub1();
      unsub2();
    };
  }, []);

  const checkUpdatesSilently = useCallback(async (forcePopup = false) => {
    const now = Date.now();
    if (!forcePopup && now - lastUpdateCheckRef.current < 10_000) return;
    lastUpdateCheckRef.current = now;
    try {
      const res = await api.checkForUpdates();
      if (res && res.updateAvailable) {
        setAvailableUpdate(res);
        if (forcePopup || dismissedUpdateVerRef.current !== res.latestVersion) {
          setPendingUpdate(res);
        }
      }
    } catch {
      // ignore offline update check
    }
  }, []);

  const applyNewState = useCallback((next: AppStatePayload) => {
    setState(next);
    if (!initialLockCheckedRef.current) {
      initialLockCheckedRef.current = true;
      if (next.pin_enabled) setAppLocked(true);
      if (next.privacy_on_launch && !next.privacy_mode) {
        api.setPref("privacy_mode", "1").then(setState).catch(() => {});
      }
    }
    setActiveCollectionId((prev) => {
      if (prev && next.collections.some((c) => c.id === prev)) return prev;
      return next.collections[0]?.id ?? null;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .getState()
      .then((next) => {
        if (cancelled) return;
        applyNewState(next);
        setSplash(false);
        // Immediately check for updates in the background and show popup if newer version exists
        checkUpdatesSilently(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorBanner(String(err));
        setSplash(false);
      });

    // Periodically check for updates every 2 minutes and whenever user returns to the app window
    const intervalId = setInterval(() => {
      if (!cancelled) checkUpdatesSilently(false);
    }, 2 * 60 * 1000);
    const onFocus = () => {
      if (!cancelled) checkUpdatesSilently(false);
    };
    window.addEventListener("focus", onFocus);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
    };
  }, [applyNewState, checkUpdatesSilently]);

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
      api.getState().then(applyNewState).catch(() => {});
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
      api.getState().then(applyNewState).catch(() => {});
    } catch (e) {
      setErrorBanner(String(e));
    } finally {
      setAiBusy(false);
    }
  };

  const handleAiConclusion = async () => {
    setAiBusy(true);
    setErrorBanner(null);
    try {
      const text = await api.aiAnalyticsConclusion(activeMonth);
      setAiConclusion(text);
      api.getState().then(applyNewState).catch(() => {});
    } catch (e) {
      setErrorBanner(String(e));
    } finally {
      setAiBusy(false);
    }
  };

  const handleAiLogFromChat = async (sentence: string) => {
    setAiMessages((prev) => [...prev, { is_user: true, text: `Log: ${sentence}` }]);
    setAiBusy(true);
    setErrorBanner(null);
    try {
      const res = await api.aiMagicLog(activeMonth, sentence);
      applyNewState(res.state);
      setAiMessages((prev) => [
        ...prev,
        {
          is_user: false,
          text: `Logged **${res.count} transaction${res.count === 1 ? "" : "s"}** directly to your ledger for this month.`,
        },
      ]);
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
      const res = await api.aiGenerateStatuses(name, sector, description);
      api.getState().then(applyNewState).catch(() => {});
      return res;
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
  const isDesktop = isDesktopElectron();
  const hasDesktopLanHost =
    isDesktop && typeof window !== "undefined" && Boolean(window.spendtrace?.getLanPairInfo);
  // Zovio-style Phone-First Gate: Windows ONLY opens once linked with Android phone via QR code!
  const needsPhoneLinkGate = Boolean(hasDesktopLanHost && state && !state.linked_phone);
  // Desktop NEVER shows Google Sign-In — Windows uses QR Phone Linking exclusively!
  // Android Mobile gates on Google Sign-In: signing out immediately returns to LoginView & hides all data!
  const shouldShowLogin = Boolean(!isDesktop && state && (!state.auth_user || showLoginOverride));

  // Real-time Bidirectional PC ↔ Phone Live Sync (every 1.5s + instant on focus/visibility):
  // Pulls PC creates/edits/deletes onto Phone, pushes Phone mutations to PC, and detects Desktop unlinks live!
  const linkedDesktopHost = state?.linked_desktop?.host ?? null;
  const linkedDesktopPort = state?.linked_desktop?.port ?? null;
  const linkedDesktopToken = state?.linked_desktop?.sessionToken ?? null;
  const mobileSignedIn = Boolean(state?.auth_user);
  useEffect(() => {
    if (isDesktop || !mobileSignedIn || !linkedDesktopHost || !linkedDesktopPort || !linkedDesktopToken) return;
    let cancelled = false;
    const syncNow = async () => {
      if (cancelled) return;
      try {
        const res = await api.liveSyncTick();
        if (!cancelled && res.changed && res.state) {
          applyNewState(res.state);
        }
      } catch {
        // ignore transient network errors
      }
    };
    syncNow();
    const timer = setInterval(syncNow, 1500);
    const onResume = () => {
      if (document.visibilityState !== "hidden") syncNow();
    };
    window.addEventListener("focus", onResume);
    window.addEventListener("online", syncNow);
    document.addEventListener("visibilitychange", onResume);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus", onResume);
      window.removeEventListener("online", syncNow);
      document.removeEventListener("visibilitychange", onResume);
    };
  }, [isDesktop, mobileSignedIn, linkedDesktopHost, linkedDesktopPort, linkedDesktopToken, applyNewState]);

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden flex material-canvas text-[var(--text-primary)]">
      <StartupSplash visible={splash} />

      {state && needsPhoneLinkGate && (
        <DesktopLinkGate
          theme={state.theme}
          appVersion={state.app_version || "0.00.31"}
          availableUpdate={availableUpdate}
          onOpenUpdate={() => availableUpdate && setPendingUpdate(availableUpdate)}
          onToggleTheme={() =>
            runMutation(() => api.setPref("theme", state.theme === "dark" ? "light" : "dark"))
          }
          getPairInfo={() => api.getLanPairInfo()}
          rotatePairInfo={() => api.rotateLanPairInfo()}
        />
      )}

      {state && !needsPhoneLinkGate && state.pin_enabled && appLocked && (
        <PinLockScreen
          userName={state.auth_user?.name}
          onVerify={(pin) => api.verifyAppPin(pin)}
          onUnlocked={() => setAppLocked(false)}
        />
      )}

      {state && shouldShowLogin && (
        <LoginView
          theme={state.theme}
          appVersion={state.app_version || "0.00.31"}
          onToggleTheme={() =>
            runMutation(() => api.setPref("theme", state.theme === "dark" ? "light" : "dark"))
          }
          onGoogleLogin={async () => {
            const res = await api.authGoogleLogin();
            applyNewState(res.state);
            setShowLoginOverride(false);
          }}
          onCancelLogin={async () => {
            await api.authCancelLogin();
          }}
        />
      )}

      {state && !needsPhoneLinkGate && !shouldShowLogin && (
        <div className="relative z-10 flex w-full h-full overflow-hidden">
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
            appVersion={state.app_version || "0.00.31"}
            authUser={state.auth_user}
            isDesktop={isDesktop}
            linkedPhone={state.linked_phone ?? null}
            onOpenLogin={() => {
              if (!isDesktop) setShowLoginOverride(true);
            }}
          />

          <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
            {/* Top Header Bar (z-30 guarantees MonthPicker calendar always floats above main cards!) */}
            <header className="relative z-30 shrink-0 px-3.5 md:px-6 pt-[max(12px,env(safe-area-inset-top))] md:pt-4 pb-2.5 md:pb-3 flex items-center justify-between gap-2 md:gap-4">
              <div className="min-w-0">
                <h1 className="text-[18px] md:text-[21px] font-bold tracking-tight text-[var(--text-primary)] leading-tight truncate">
                  <span className="md:hidden">{meta.mobileTitle}</span>
                  <span className="hidden md:inline">{meta.title}</span>
                </h1>
                <p className="hidden sm:block text-xs text-[var(--text-muted)] truncate mt-0.5">
                  {meta.subtitle}
                </p>
              </div>

              <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setCmdOpen(true)}
                  title="Search & Quick Commands (Ctrl+K)"
                  className="h-[34px] sm:h-[38px] w-[34px] sm:w-auto sm:px-3 rounded-full glass-pill inline-flex items-center justify-center gap-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                >
                  <Search size={14} className="text-[var(--accent)] shrink-0" />
                  <span className="hidden lg:inline">Search</span>
                  <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] font-mono-code bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                    Ctrl K
                  </kbd>
                </button>

                {availableUpdate?.updateAvailable && !pendingUpdate && (
                  <button
                    type="button"
                    onClick={() => setPendingUpdate(availableUpdate)}
                    title={`Update SpendTrace to v${availableUpdate.latestVersion}`}
                    className="h-[38px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-bold bg-[var(--accent-soft)] border border-[var(--accent)]/50 text-[var(--accent)] hover:brightness-110 cursor-pointer transition-all"
                  >
                    <ArrowUpCircle size={15} />
                    <span>Update v{availableUpdate.latestVersion}</span>
                  </button>
                )}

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
                  className={`m-icon-btn !w-[34px] !h-[34px] sm:!w-[38px] sm:!h-[38px] !rounded-full glass-pill ${
                    state.privacy_mode
                      ? "!text-[var(--text-primary)] !border-[var(--border-strong)]"
                      : ""
                  }`}
                >
                  {state.privacy_mode ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>

                {state.pin_enabled && (
                  <button
                    type="button"
                    onClick={() => setAppLocked(true)}
                    title="Lock SpendTrace with PIN"
                    className="m-icon-btn !w-[34px] !h-[34px] sm:!w-[38px] sm:!h-[38px] !rounded-full glass-pill"
                  >
                    <Lock size={14} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    runMutation(() =>
                      api.setPref("theme", state.theme === "dark" ? "light" : "dark")
                    )
                  }
                  title="Switch Graphite Dark / Warm Paper theme"
                  className="m-icon-btn !w-[34px] !h-[34px] sm:!w-[38px] sm:!h-[38px] !rounded-full glass-pill"
                >
                  {state.theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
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
              className={`relative z-10 flex-1 min-h-0 px-3.5 md:px-6 ${
                tab === "ai"
                  ? "pb-[calc(92px+env(safe-area-inset-bottom))] md:pb-4 overflow-hidden"
                  : tab === "settings"
                  ? "pb-[calc(116px+env(safe-area-inset-bottom))] md:pb-4 md:overflow-hidden overflow-y-auto"
                  : "pb-[calc(116px+env(safe-area-inset-bottom))] md:pb-4 overflow-y-auto"
              }`}
            >
              {/* Keep-Alive Tab Panels: once mounted, tabs hide via CSS (0 unmount, 0 Recharts rebuild = <15ms switching!) */}
              {mountedTabs.has("dashboard") && (
                <div className={tab === "dashboard" ? "block" : "hidden"}>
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
                    onOpenReceiptScanner={openReceiptScanner}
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
                    onPaySub={(s) =>
                      runMutation(() =>
                        api.paySubscriptionMonth(s.id, activeMonth.year, activeMonth.month)
                      )
                    }
                    onToggleSubAutoPay={(s) =>
                      runMutation(() =>
                        api.upsertSubscription({ ...s, auto_pay: !s.auto_pay })
                      )
                    }
                    onDeleteSub={(id) =>
                      runMutation(() => api.deleteSubscription(id))
                    }
                  />
                </div>
              )}

              {mountedTabs.has("transactions") && (
                <div className={tab === "transactions" ? "block" : "hidden"}>
                  <TransactionsView
                    state={state}
                    activeMonth={activeMonth}
                    ledgerSide={txLedgerSide}
                    onChangeLedgerSide={setTxLedgerSide}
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
                      setSmartImportOpen(true);
                    }}
                    onOpenReceiptScanner={openReceiptScanner}
                    onOpenSmartImport={() => setSmartImportOpen(true)}
                    onExportPdf={async (scope) => {
                      try {
                        await api.exportExecutivePdf(scope, activeMonth);
                      } catch (e) {
                        setErrorBanner(String(e));
                      }
                    }}
                  />
                </div>
              )}

              {mountedTabs.has("collections") && (
                <div className={tab === "collections" ? "block" : "hidden"}>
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
                    onError={setErrorBanner}
                  />
                </div>
              )}

              {mountedTabs.has("analytics") && (
                <div className={tab === "analytics" ? "block" : "hidden"}>
                  <AnalyticsView
                    state={state}
                    activeMonth={activeMonth}
                    aiConclusion={aiConclusion}
                    aiBusy={aiBusy}
                    onGenerateConclusion={handleAiConclusion}
                  />
                </div>
              )}

              {mountedTabs.has("hub") && (
                <div className={tab === "hub" ? "block" : "hidden"}>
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
                    onSetPref={(k, v) => runMutation(() => api.setPref(k, v))}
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
                    onTransferAccounts={(fromId, toId, amount, note) =>
                      runMutation(() =>
                        api.transferBetweenAccounts(fromId, toId, amount, note)
                      )
                    }
                    onLogQuickExpense={(exp) =>
                      runMutation(() => api.upsertExpense(exp))
                    }
                    onUpsertIou={(iou) => runMutation(() => api.upsertIou(iou))}
                    onDeleteIou={(id) => runMutation(() => api.deleteIou(id))}
                    onSettleIou={(id, payCents) =>
                      runMutation(() => api.settleIou(id, payCents))
                    }
                    onExportPdf={async (scope) => {
                      try {
                        await api.exportExecutivePdf(scope, activeMonth);
                      } catch (e) {
                        setErrorBanner(String(e));
                      }
                    }}
                    onError={setErrorBanner}
                  />
                </div>
              )}

              {mountedTabs.has("ai") && (
                <div className={tab === "ai" ? "block h-full" : "hidden"}>
                  <AiView
                    state={state}
                    activeMonth={activeMonth}
                    messages={aiMessages}
                    insights={aiInsights}
                    busy={aiBusy}
                    onSend={handleAiSend}
                    onMagicLog={handleAiLogFromChat}
                    onGenerateInsights={handleAiInsights}
                    onOpenPricing={() => {
                      setSettingsNavReq({ section: "pricing", seq: Date.now() });
                      setTab("settings");
                    }}
                    onClearChat={() =>
                      setAiMessages([
                        {
                          is_user: false,
                          text: "Conversation cleared. Ask me anything about your live finances or switch to **AI Log** to record entries!",
                        },
                      ])
                    }
                  />
                </div>
              )}

              {mountedTabs.has("settings") && (
                <div className={tab === "settings" ? "block md:h-full" : "hidden"}>
                  <SettingsView
                    state={state}
                    activeMonth={activeMonth}
                    requestedSection={settingsNavReq}
                    onVerifyAppPin={(pin) => api.verifyAppPin(pin)}
                    onApplyPreset={(preset) =>
                      runMutation(() => api.applyPreset(preset))
                    }
                    onSetTheme={(t) => runMutation(() => api.setPref("theme", t))}
                    onSetCurrency={(sym) =>
                      runMutation(() => api.setPref("currency", sym))
                    }
                    onSetDefaultBudget={(cents) =>
                      runMutation(() =>
                        api.setPref("default_monthly_budget", String(cents))
                      )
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
                        return res.cloudUploaded
                          ? `Saved locally & uploaded to Google Drive (${res.dest})`
                          : `Saved SQLite backup to ${res.dest}`;
                      } catch (e) {
                        setErrorBanner(String(e));
                        return null;
                      }
                    }}
                    onOpenBackupFolder={async () => {
                      try {
                        await api.openBackupFolder();
                      } catch (e) {
                        setErrorBanner(String(e));
                      }
                    }}
                    onGdriveConnect={async () => {
                      try {
                        setErrorBanner(null);
                        const res = await api.gdriveConnect();
                        applyNewState(res.state);
                        return `Signed in to Google Drive as ${res.email}`;
                      } catch (e) {
                        setErrorBanner(String(e));
                        return null;
                      }
                    }}
                    onGdriveDisconnect={async () => {
                      await runMutation(() => api.gdriveDisconnect());
                    }}
                    onUploadBackupGdrive={async () => {
                      try {
                        setErrorBanner(null);
                        const res = await api.uploadBackupGdrive();
                        applyNewState(res.state);
                        return `Backed up vault to Google Drive (${res.fileName})`;
                      } catch (e) {
                        setErrorBanner(String(e));
                        return null;
                      }
                    }}
                    onRestoreBackupGdrive={async () => {
                      try {
                        setErrorBanner(null);
                        const res = await api.gdriveRestoreLatest();
                        applyNewState(res.state);
                        return `Restored vault from Google Drive (${res.fileName})`;
                      } catch (e) {
                        setErrorBanner(String(e));
                        return null;
                      }
                    }}
                    onCheckForUpdates={async () => {
                      try {
                        setErrorBanner(null);
                        const res = await api.checkForUpdates();
                        if (res && res.updateAvailable) {
                          setAvailableUpdate(res);
                          setPendingUpdate(res);
                        }
                        return res;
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
                    onOpenLogin={async () => {
                      if (!isDesktop) {
                        try {
                          setErrorBanner(null);
                          const res = await api.authGoogleLogin();
                          applyNewState(res.state);
                        } catch (e) {
                          setErrorBanner(e instanceof Error ? e.message : String(e));
                        }
                      }
                    }}
                    onAuthLogout={async () => {
                      await runMutation(() => api.authLogout());
                    }}
                    onSetAppPin={(pin) => runMutation(() => api.setAppPin(pin))}
                    onClearAppPin={() => runMutation(() => api.clearAppPin())}
                    onLockNow={() => setAppLocked(true)}
                    onOpenQrScanner={() => setQrScannerOpen(true)}
                    onSyncDesktop={async () => {
                      try {
                        setErrorBanner(null);
                        const next = await api.syncWithWindowsDesktop();
                        applyNewState(next);
                        return "Synced successfully with Windows PC over Wi-Fi!";
                      } catch (e) {
                        setErrorBanner(e instanceof Error ? e.message : String(e));
                        return null;
                      }
                    }}
                    onUnlinkDevice={async () => {
                      await runMutation(() => api.unlinkLinkedPhone());
                    }}
                  />
                </div>
              )}
            </main>
          </div>

          {/* Scoped Liquid Glass Floating Action Pill — ONLY on Dashboard & Transactions! */}
          <AnimatePresence>
            {(tab === "dashboard" || tab === "transactions") && (
              <motion.button
                initial={{ opacity: 0, scale: 0.85, y: 16 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.85, y: 16 }}
                whileHover={{ scale: 1.04, y: -3 }}
                whileTap={{ scale: 0.96 }}
                transition={{ type: "spring", stiffness: 420, damping: 28 }}
                type="button"
                onClick={() => {
                  setEditingTx(null);
                  setTxDefaultCredit(tab === "transactions" && txLedgerSide === "credits");
                  setTxModalOpen(true);
                }}
                title={
                  tab === "transactions" && txLedgerSide === "credits"
                    ? "Record a new Credit (Income) transaction"
                    : "Record a new Debit or Credit transaction"
                }
                style={{
                  background: "var(--glass-btn-bg)",
                  boxShadow: "var(--fab-shadow)",
                }}
                className="fixed bottom-[88px] right-4 md:bottom-6 md:right-6 z-40 h-[46px] md:h-[52px] pl-2.5 pr-4 md:pl-3 md:pr-5 rounded-full text-[var(--accent-btn-fg)] font-semibold text-[13px] md:text-[13.5px] inline-flex items-center gap-2 md:gap-2.5 border border-[var(--border-strong)] cursor-pointer"
              >
                <span className="w-7 h-7 rounded-full bg-current/15 flex items-center justify-center">
                  <Plus size={16} strokeWidth={2.6} />
                </span>
                <span>
                  {tab === "transactions" && txLedgerSide === "credits"
                    ? "Record Credit"
                    : "Record Entry"}
                </span>
              </motion.button>
            )}
          </AnimatePresence>

          {/* Modals */}
          <CommandPalette
            open={cmdOpen}
            onClose={() => setCmdOpen(false)}
            state={state}
            onSelectTab={setTab}
            onSelectCollection={(id) => {
              setActiveCollectionId(id);
              setTab("collections");
            }}
            onNewTransaction={() => {
              setEditingTx(null);
              setTxDefaultCredit(tab === "transactions" && txLedgerSide === "credits");
              setTxModalOpen(true);
            }}
            onOpenReceiptScanner={() =>
              openReceiptScanner(tab === "transactions" && txLedgerSide === "credits")
            }
            onOpenSmartImport={() => setSmartImportOpen(true)}
            onExportPdf={(scope) => {
              api.exportExecutivePdf(scope, activeMonth).catch((e) => setErrorBanner(String(e)));
            }}
            onToggleTheme={() =>
              runMutation(() => api.setPref("theme", state.theme === "dark" ? "light" : "dark"))
            }
            onTogglePrivacy={() =>
              runMutation(() => api.setPref("privacy_mode", state.privacy_mode ? "0" : "1"))
            }
            onLockApp={() => setAppLocked(true)}
            onCheckUpdates={() => checkUpdatesSilently(true)}
            onAiQuickLog={(text) => handleMagicLog(text)}
          />

          <ReceiptScannerModal
            open={receiptOpen}
            categories={state.categories}
            accounts={state.accounts}
            currency={state.currency}
            defaultIsIncome={receiptDefaultCredit}
            onClose={() => {
              setReceiptOpen(false);
              api.getState().then(applyNewState).catch(() => {});
            }}
            onSaveExpense={(exp) => runMutation(() => api.upsertExpense(exp))}
            onError={setErrorBanner}
          />

          <SmartImportModal
            open={smartImportOpen}
            categories={state.categories}
            currency={state.currency}
            privacy={state.privacy_mode}
            defaultSide={txLedgerSide}
            onClose={() => setSmartImportOpen(false)}
            onCommitted={applyNewState}
            onError={setErrorBanner}
          />

          <TransactionModal
            open={txModalOpen}
            editing={editingTx}
            categories={state.categories}
            accounts={state.accounts}
            homeCurrency={state.currency}
            defaultIsIncome={txDefaultCredit}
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

          <QrScannerModal
            open={qrScannerOpen}
            onClose={() => setQrScannerOpen(false)}
            onPairSubmit={async (pair) => {
              const next = await api.pairWithWindowsDesktop(pair);
              applyNewState(next);
            }}
          />

          {/* Mobile Bottom Floating Liquid Glass Slider Dock */}
          <MobileNav
            tab={tab}
            onSelectTab={setTab}
            aiBusy={aiBusy}
          />
        </div>
      )}

      {/* Always mounted (even on Windows QR Gate screen!) so Live OTA Updates ALWAYS show! */}
      <UpdateAvailableModal
        update={pendingUpdate}
        downloadPercent={updateProgress}
        onClose={() => {
          if (pendingUpdate?.latestVersion) {
            dismissedUpdateVerRef.current = pendingUpdate.latestVersion;
          }
          setPendingUpdate(null);
          setUpdateProgress(null);
        }}
        onInstall={async (url) => {
          try {
            setErrorBanner(null);
            setUpdateProgress(1);
            await api.downloadAndInstallUpdate(url);
          } catch (e) {
            setUpdateProgress(null);
            setErrorBanner(String(e));
            throw e;
          }
        }}
        onOpenRelease={async (url) => {
          try {
            await api.openExternalUrl(url);
          } catch (e) {
            setErrorBanner(String(e));
          }
        }}
      />
    </div>
  );
}
