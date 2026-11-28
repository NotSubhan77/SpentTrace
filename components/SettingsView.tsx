"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Check,
  Plus,
  Trash2,
  Download,
  Upload,
  Pencil,
  RefreshCw,
  FolderOpen,
  ExternalLink,
  ShieldAlert,
  Cloud,
  CloudUpload,
  CloudDownload,
  Link2,
  Unlink,
  SlidersHorizontal,
  Briefcase,
  Tag,
  Database,
  ArrowUpCircle,
  LogIn,
  LogOut,
  ShieldCheck,
  Lock,
  Bell,
  Smartphone,
  QrCode,
  Monitor,
  Wifi,
} from "lucide-react";
import { isDesktopElectron } from "@/lib/api";
import {
  AppStatePayload,
  AppTheme,
  Category,
  GLOBAL_CURRENCIES,
  MONOCHROME_SWATCHES,
  MonthKey,
  UpdateCheckResult,
  WORKSPACE_PRESETS,
  WorkspacePresetKey,
  formatMoney,
  monthEndDate,
  monthStartDate,
  parseMoneyInput,
} from "@/lib/types";

type SettingsPageId = "general" | "presets" | "categories" | "backups" | "linked" | "applock" | "updates";

const SETTINGS_NAV: {
  id: SettingsPageId;
  label: string;
  desc: string;
  icon: React.ComponentType<{ size?: number }>;
}[] = [
  {
    id: "general",
    label: "General",
    desc: "Theme, currency & budget",
    icon: SlidersHorizontal,
  },
  {
    id: "linked",
    label: "Linked Devices",
    desc: "Phone ↔ Windows QR sync",
    icon: Smartphone,
  },
  {
    id: "presets",
    label: "Industry Presets",
    desc: "9 combinable packs",
    icon: Briefcase,
  },
  {
    id: "categories",
    label: "Categories",
    desc: "Buckets & monthly caps",
    icon: Tag,
  },
  {
    id: "backups",
    label: "Backups & Data",
    desc: "Google Drive & SQLite",
    icon: Database,
  },
  {
    id: "applock",
    label: "App Lock",
    desc: "PIN protection & alerts",
    icon: Lock,
  },
  {
    id: "updates",
    label: "Updates & About",
    desc: "Version & live OTA",
    icon: ArrowUpCircle,
  },
];

const BACKUP_CADENCES: { days: number; label: string }[] = [
  { days: 0, label: "Never" },
  { days: 1, label: "Daily (1d)" },
  { days: 7, label: "Weekly (7d)" },
  { days: 14, label: "Every 14d" },
  { days: 30, label: "Monthly (30d)" },
];

interface SettingsViewProps {
  state: AppStatePayload;
  activeMonth: MonthKey;
  onApplyPreset: (preset: WorkspacePresetKey) => Promise<void>;
  onSetTheme: (theme: AppTheme) => Promise<void>;
  onSetCurrency: (sym: string) => Promise<void>;
  onSetDefaultBudget: (cents: number) => Promise<void>;
  onAddCategory: (c: Category) => Promise<void>;
  onEditCategory: (c: Category) => void;
  onDeleteCategory: (id: string) => Promise<void>;
  onBackup: () => Promise<void>;
  onRestore: () => Promise<void>;
  onRequestResetBlank: () => void;
  onSetPref: (key: string, value: string) => Promise<void>;
  onPickBackupFolder: () => Promise<void>;
  onRunAutoBackupNow: () => Promise<string | null>;
  onOpenBackupFolder: () => Promise<void>;
  onGdriveConnect: () => Promise<string | null>;
  onGdriveDisconnect: () => Promise<void>;
  onUploadBackupGdrive: () => Promise<string | null>;
  onRestoreBackupGdrive: () => Promise<string | null>;
  onCheckForUpdates: () => Promise<UpdateCheckResult | null>;
  onDownloadUpdate: (downloadUrl: string) => Promise<string | null>;
  onOpenExternal: (url: string) => Promise<void>;
  onOpenLogin: () => void;
  onAuthLogout: () => Promise<void>;
  onSetAppPin: (pin: string) => Promise<void>;
  onClearAppPin: () => Promise<void>;
  onLockNow: () => void;
  onOpenQrScanner: () => void;
  onSyncDesktop: () => Promise<string | null>;
  onUnlinkDevice: () => Promise<void>;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SettingsView = React.memo(function SettingsView({
  state,
  activeMonth,
  onApplyPreset,
  onSetTheme,
  onSetCurrency,
  onSetDefaultBudget,
  onAddCategory,
  onEditCategory,
  onDeleteCategory,
  onBackup,
  onRestore,
  onRequestResetBlank,
  onSetPref,
  onPickBackupFolder,
  onRunAutoBackupNow,
  onOpenBackupFolder,
  onGdriveConnect,
  onGdriveDisconnect,
  onUploadBackupGdrive,
  onRestoreBackupGdrive,
  onCheckForUpdates,
  onDownloadUpdate,
  onOpenExternal,
  onOpenLogin,
  onAuthLogout,
  onSetAppPin,
  onClearAppPin,
  onLockNow,
  onOpenQrScanner,
  onSyncDesktop,
  onUnlinkDevice,
}: SettingsViewProps) {
  const [section, setSection] = useState<SettingsPageId>("general");
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const isDesktop = isDesktopElectron();

  const [budgetStr, setBudgetStr] = useState(
    (state.default_monthly_budget / 100).toFixed(2)
  );
  const [pinInput, setPinInput] = useState("");
  const [pinMsg, setPinMsg] = useState<string | null>(null);

  const [catName, setCatName] = useState("");
  const [catLimit, setCatLimit] = useState("");
  const [catColor, setCatColor] = useState(MONOCHROME_SWATCHES[1]);

  // Updater state (100% manual install — popup also alerts on launch!)
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  // WhatsApp-style Google Drive Backup state
  const [gdriveConnecting, setGdriveConnecting] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  useEffect(() => {
    setBudgetStr((state.default_monthly_budget / 100).toFixed(2));
  }, [state.default_monthly_budget]);

  useEffect(() => {
    setSyncMsg(null);
  }, [state.linked_desktop?.host, state.linked_desktop?.lastSync]);

  const catSpendThisMonth = useMemo(() => {
    const start = monthStartDate(activeMonth);
    const end = monthEndDate(activeMonth);
    const map = new Map<string, number>();
    for (const e of state.expenses) {
      if (e.date >= start && e.date <= end && e.amount < 0) {
        map.set(e.category_id, (map.get(e.category_id) ?? 0) + -e.amount);
      }
    }
    return map;
  }, [state.expenses, activeMonth]);

  const handleAddCat = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = catName.trim();
    if (!trimmed) return;
    const lim = catLimit.trim() ? parseMoneyInput(catLimit) : null;
    await onAddCategory({
      id: crypto.randomUUID(),
      name: trimmed,
      color: catColor,
      monthly_limit: lim && lim > 0 ? lim : null,
    });
    setCatName("");
    setCatLimit("");
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateMsg(null);
    try {
      const res = await onCheckForUpdates();
      setUpdateResult(res);
      if (res && !res.updateAvailable) {
        setUpdateMsg(`SpendTrace v${res.currentVersion} is already the latest version.`);
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!updateResult?.downloadUrl) return;
    setInstallingUpdate(true);
    setUpdateMsg("Downloading Windows installer...");
    try {
      const msg = await onDownloadUpdate(updateResult.downloadUrl);
      if (msg) setUpdateMsg(msg);
    } finally {
      setInstallingUpdate(false);
    }
  };

  const handleWhatsAppStyleBackup = async () => {
    setBackupBusy(true);
    setBackupMsg(null);
    try {
      if (state.gdrive_connected) {
        const msg = await onUploadBackupGdrive();
        if (msg) setBackupMsg(msg);
      } else {
        const msg = await onRunAutoBackupNow();
        if (msg) setBackupMsg(msg);
      }
    } finally {
      setBackupBusy(false);
    }
  };

  const handleGdriveConnect = async () => {
    setGdriveConnecting(true);
    setBackupMsg("Opening Google Sign-In in your browser...");
    try {
      const msg = await onGdriveConnect();
      setBackupMsg(msg);
    } finally {
      setGdriveConnecting(false);
    }
  };

  const handleGdriveRestore = async () => {
    setBackupBusy(true);
    setBackupMsg("Downloading latest backup from Google Drive...");
    try {
      const msg = await onRestoreBackupGdrive();
      if (msg) setBackupMsg(msg);
    } finally {
      setBackupBusy(false);
    }
  };

  const formattedLastBackup = state.last_backup_at
    ? new Date(state.last_backup_at).toLocaleString()
    : "Never";

  return (
    <div className="flex flex-col md:grid md:grid-cols-[232px_1fr] gap-3.5 md:gap-4 md:h-full min-h-0 items-stretch pb-1">
      {/* Left Multi-Page Settings Navigation Rail — Full Height on Desktop, Locked Slim Slider on Mobile */}
      <div className="m-card p-2 md:p-3 shrink-0 md:h-full flex flex-col justify-between min-h-0">
        <div className="flex md:block items-center gap-1.5 md:space-y-1 overflow-x-auto no-scrollbar md:overflow-y-auto md:pr-0.5">
          <div className="hidden md:block px-2.5 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Preferences
          </div>
          {SETTINGS_NAV.map(({ id, label, desc, icon: Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={`shrink-0 md:w-full px-3 py-2 md:py-2.5 rounded-[12px] text-left flex items-center gap-2 md:gap-2.5 cursor-pointer transition-colors border ${
                  active
                    ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)] shadow-sm"
                    : "bg-transparent border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="shrink-0">
                  <Icon size={16} />
                </span>
                <div className="min-w-0">
                  <div className="text-[12.5px] md:text-[13px] font-semibold leading-tight whitespace-nowrap md:truncate">{label}</div>
                  <div
                    className={`hidden md:block text-[10.5px] truncate mt-0.5 ${
                      active ? "opacity-75" : "text-[var(--text-muted)]"
                    }`}
                  >
                    {desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="hidden md:block pt-3 mt-3 border-t border-[var(--border-subtle)] space-y-1.5 px-1 shrink-0">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[var(--text-muted)]">Version</span>
            <span className="font-bold text-[var(--accent)]">v{state.app_version}</span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[var(--text-muted)]">Vault Size</span>
            <span className="font-semibold text-[var(--text-secondary)]">
              {formatFileSize(state.db_size_bytes)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[var(--text-muted)]">Cloud Sync</span>
            <span
              className={`font-semibold ${
                state.gdrive_connected ? "text-[var(--green)]" : "text-[var(--text-muted)]"
              }`}
            >
              {state.gdrive_connected ? "Drive Active" : "Local Only"}
            </span>
          </div>
        </div>
      </div>

      {/* Right Focused Settings Container — Full Height with Independent Scroll */}
      <div className="min-w-0 h-full min-h-0 flex flex-col">
        {/* PAGE 1: GENERAL & APPEARANCE (No Auto-Detect button, No AI API Key box!) */}
        {section === "general" && (
          <div className="m-card p-6 space-y-5 h-full min-h-0 overflow-y-auto">
            <div>
              <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
                General &amp; Appearance
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Customize your Liquid Glass theme, currency, and default monthly budget
              </p>
            </div>

            <div className="space-y-4 text-[13px]">
              {/* SpendTrace Google Account Card — Mobile only (Windows uses Phone-First QR Link!) */}
              {!isDesktop && (
                <div className="m-elevated p-4 flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden">
                      {state.auth_user ? (
                        state.auth_user.avatar ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={state.auth_user.avatar}
                            alt={state.auth_user.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          (state.auth_user.name || "S").charAt(0).toUpperCase()
                        )
                      ) : (
                        <ShieldCheck size={18} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[var(--text-primary)] truncate">
                          {state.auth_user ? state.auth_user.name : "SpendTrace Account"}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--green-soft)] border border-[var(--border-subtle)] text-[var(--green)]">
                          {state.auth_user ? "Google Connected" : "Signed Out"}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                        {state.auth_user
                          ? state.auth_user.email
                          : "Sign in with Google to sync your account & Drive backup"}
                      </div>
                    </div>
                  </div>

                  {state.auth_user ? (
                    <button
                      type="button"
                      onClick={onAuthLogout}
                      className="m-btn-secondary w-full sm:w-auto !h-[38px] sm:!h-[36px] !text-xs shrink-0"
                    >
                      <LogOut size={13} />
                      <span>Sign Out</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenLogin}
                      className="m-btn-primary w-full sm:w-auto !h-[38px] sm:!h-[36px] !text-xs shrink-0"
                    >
                      <LogIn size={13} />
                      <span>Sign in with Google</span>
                    </button>
                  )}
                </div>
              )}

              {/* Theme */}
              <div className="m-elevated p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                <div>
                  <div className="font-semibold text-[var(--text-primary)]">
                    Liquid Glass Theme
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">
                    Switch between Obsidian Dark Glass and Alabaster Light Glass with Violet, Indigo &amp; Rose accents
                  </div>
                </div>
                <div className="h-[38px] p-1 rounded-[12px] bg-[var(--bg-input)] border border-[var(--border-subtle)] grid grid-cols-2 sm:inline-flex items-center w-full sm:w-auto">
                  {(
                    [
                      ["dark", "Obsidian Glass"],
                      ["light", "Alabaster Glass"],
                    ] as [AppTheme, string][]
                  ).map(([t, lbl]) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onSetTheme(t)}
                      className={`h-full px-3.5 rounded-[8px] text-xs font-semibold cursor-pointer transition-colors ${
                        state.theme === t
                          ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Currency (Horizontal Slider on Mobile, Wrapped Grid on Desktop) */}
              <div className="m-elevated p-4 space-y-3">
                <div>
                  <div className="font-semibold text-[var(--text-primary)]">
                    Currency &amp; Formatting
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">
                    Automatically matched to your region — swipe to pick any currency
                  </div>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5">
                  {GLOBAL_CURRENCIES.map((cur) => {
                    const active = state.currency === cur.symbol;
                    return (
                      <button
                        key={cur.code}
                        type="button"
                        onClick={() => onSetCurrency(cur.symbol)}
                        title={`${cur.name} (${cur.code})`}
                        className={`h-[34px] px-3 rounded-full sm:rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors inline-flex items-center gap-1 ${
                          active
                            ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                            : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <span className="font-bold">{cur.symbol.trim()}</span>
                        <span className="text-[10.5px] opacity-75">{cur.code}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Default Monthly Budget */}
              <div className="m-elevated p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                <div>
                  <div className="font-semibold text-[var(--text-primary)]">
                    Default Monthly Budget
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">
                    Fallback spending budget for months without a custom limit
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                  <input
                    type="text"
                    value={budgetStr}
                    onChange={(e) => setBudgetStr(e.target.value)}
                    className="m-input w-full sm:w-[150px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const parsed = parseMoneyInput(budgetStr);
                      if (parsed !== null && parsed >= 0) onSetDefaultBudget(parsed);
                    }}
                    className="m-btn-primary w-full sm:w-auto"
                  >
                    <Check size={14} />
                    <span>Save</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PAGE 2: INDUSTRY PRESETS */}
        {section === "presets" && (
          <div className="m-card p-6 space-y-4 h-full min-h-0 overflow-y-auto">
            <div>
              <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
                Industry &amp; Sector Presets
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Combine any workflow packs — adding a pack keeps previous presets &amp; deleting a pack&apos;s collections resets its status automatically
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-stretch">
              {WORKSPACE_PRESETS.map((preset) => {
                const installed = state.installed_presets.includes(preset.key);
                return (
                  <div
                    key={preset.key}
                    className={`p-4 rounded-[14px] m-elevated flex flex-col justify-between min-h-[144px] transition-colors ${
                      installed ? "!border-[var(--border-strong)]" : ""
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13.5px] font-bold text-[var(--text-primary)]">
                          {preset.label}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 ${
                            installed
                              ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                              : "bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-muted)]"
                          }`}
                        >
                          {installed ? "Added" : preset.sector}
                        </span>
                      </div>
                      <p className="text-[11.5px] text-[var(--text-muted)] mt-1.5 leading-relaxed">
                        {preset.desc}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onApplyPreset(preset.key)}
                      className={`mt-4 w-full h-[36px] rounded-[11px] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 border cursor-pointer transition-all ${
                        installed
                          ? "bg-[var(--bg-card)] border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                          : "bg-[var(--accent-btn)] border-[var(--border-subtle)] text-[var(--accent-btn-fg)] hover:bg-[var(--accent-btn-hover)]"
                      }`}
                    >
                      {installed ? <Check size={14} /> : <Plus size={14} />}
                      <span>{installed ? "Active Pack" : "Add Pack"}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* PAGE 3: CATEGORIES & MONTHLY LIMITS */}
        {section === "categories" && (
          <div className="m-card p-6 space-y-4 h-full min-h-0 overflow-y-auto">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
                  Categories &amp; Monthly Limits
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Create spending buckets, configure monthly caps, and manage categories cleanly
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                {state.categories.length} total
              </span>
            </div>

            <form
              onSubmit={handleAddCat}
              className="m-elevated p-3 flex items-center gap-2.5 flex-wrap"
            >
              <input
                type="text"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="New category name..."
                className="m-input flex-1 min-w-[180px]"
              />
              <input
                type="text"
                value={catLimit}
                onChange={(e) => setCatLimit(e.target.value)}
                placeholder={`Limit (${state.currency.trim()} opt)`}
                className="m-input w-[140px]"
              />

              <div className="flex items-center gap-1.5 px-1">
                {MONOCHROME_SWATCHES.map((hex) => {
                  const sel = catColor.toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setCatColor(hex)}
                      className={`w-6 h-6 rounded-full cursor-pointer border border-[var(--border-strong)] transition-transform ${
                        sel
                          ? "scale-110 ring-2 ring-offset-2 ring-offset-[var(--bg-elevated)] ring-[var(--text-primary)]"
                          : ""
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
              </div>

              <button type="submit" className="m-btn-primary w-full sm:w-auto">
                <Plus size={15} />
                <span>Add Category</span>
              </button>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {state.categories.map((c) => {
                const spent = catSpendThisMonth.get(c.id) ?? 0;
                const limit = c.monthly_limit ?? 0;
                const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
                const over = limit > 0 && spent > limit;
                const isIncome = c.name.toLowerCase() === "income";

                return (
                  <div
                    key={c.id}
                    className="p-3.5 rounded-[13px] m-elevated hover:border-[var(--border-strong)] transition-colors flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-[var(--border-strong)]"
                          style={{ backgroundColor: c.color }}
                        />
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                            {c.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {isIncome
                              ? "Credit category"
                              : limit > 0
                              ? `Cap: ${formatMoney(limit, state.currency, state.privacy_mode)}`
                              : "No monthly cap"}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onEditCategory(c)}
                          title="Edit category"
                          className="m-icon-btn !w-7 !h-7"
                        >
                          <Pencil size={13} />
                        </button>
                        {!isIncome && (
                          <button
                            type="button"
                            onClick={() => onDeleteCategory(c.id)}
                            title="Delete category"
                            className="m-icon-btn !w-7 !h-7 hover:!text-[var(--red)]"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {!isIncome && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[var(--text-muted)]">This month</span>
                          <span
                            className={`font-semibold ${
                              over ? "text-[var(--red)]" : "text-[var(--text-secondary)]"
                            }`}
                          >
                            {formatMoney(spent, state.currency, state.privacy_mode)}
                            {limit > 0 ? ` (${pct}%)` : ""}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[var(--bg-input)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${limit > 0 ? pct : spent > 0 ? 100 : 0}%`,
                              backgroundColor: over
                                ? "var(--red)"
                                : limit > 0
                                ? "var(--accent)"
                                : "var(--text-muted)",
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* PAGE 4: WHATSAPP-STYLE GOOGLE DRIVE BACKUP & LOCAL DATA (Zero OneDrive!) */}
        {section === "backups" && (
          <div className="m-card p-6 space-y-5 h-full min-h-0 overflow-y-auto">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
                  Google Drive Backup &amp; Local Vault
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Back up your SpendTrace SQLite vault to Google Drive — just like WhatsApp Cloud Backup
                </p>
              </div>
              <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                <button type="button" onClick={onBackup} className="m-btn-secondary w-full sm:w-auto !h-[36px] !text-xs">
                  <Download size={14} />
                  <span>Export File</span>
                </button>
                <button type="button" onClick={onRestore} className="m-btn-secondary w-full sm:w-auto !h-[36px] !text-xs">
                  <Upload size={14} />
                  <span>Import File</span>
                </button>
              </div>
            </div>

            {/* WhatsApp-Style Backup Summary & Primary Action Card */}
            <div className="m-elevated p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-[12px] bg-[var(--bg-card)] border border-[var(--border-strong)] flex items-center justify-center shrink-0">
                    <Cloud size={18} className="text-[var(--text-primary)]" />
                  </div>
                  <div className="space-y-1 text-xs">
                    <div className="text-[14px] font-bold text-[var(--text-primary)]">
                      Last Backup
                    </div>
                    <div className="text-[var(--text-secondary)]">
                      Last saved: <strong className="text-[var(--text-primary)]">{formattedLastBackup}</strong>
                    </div>
                    <div className="text-[var(--text-secondary)]">
                      Google Drive:{" "}
                      <strong className="text-[var(--text-primary)]">
                        {state.gdrive_connected
                          ? state.gdrive_email || "Connected"
                          : "Not linked"}
                      </strong>
                      {"  •  "}Size: <strong>{formatFileSize(state.db_size_bytes)}</strong>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    disabled={backupBusy}
                    onClick={handleWhatsAppStyleBackup}
                    className="m-btn-primary w-full sm:w-auto"
                  >
                    {backupBusy ? (
                      <RefreshCw size={15} className="animate-spin" />
                    ) : (
                      <CloudUpload size={15} />
                    )}
                    <span>{backupBusy ? "Backing Up..." : "Back Up Now"}</span>
                  </button>
                  {state.gdrive_connected && (
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={handleGdriveRestore}
                      className="m-btn-secondary w-full sm:w-auto"
                      title="Restore your latest SpendTrace backup directly from Google Drive"
                    >
                      <CloudDownload size={15} className={backupBusy ? "animate-bounce" : ""} />
                      <span>Restore from Drive</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Animated Google Drive Sync Banner while Backing Up / Restoring */}
              {backupBusy && (
                <div className="p-3.5 rounded-[14px] bg-[var(--accent-soft)] border border-[var(--accent)]/40 space-y-2.5">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-[var(--accent)]/20 text-[var(--accent)] flex items-center justify-center shrink-0 animate-pulse">
                      <CloudUpload size={18} className="animate-bounce" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[var(--text-primary)]">
                        {state.gdrive_connected
                          ? "Syncing encrypted vault with Google Drive..."
                          : "Saving local SpendTrace vault backup..."}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Please keep SpendTrace open for a moment
                      </div>
                    </div>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[var(--bg-input)] overflow-hidden">
                    <div
                      className="h-full w-2/5 rounded-full drive-progress-bar"
                      style={{
                        background:
                          "linear-gradient(90deg, var(--accent), #f472b6, var(--green))",
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Google Account Row */}
              <div className="pt-3.5 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Google Account
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    {state.gdrive_connected
                      ? `Signed in as ${state.gdrive_email || "Google Account"} — snapshots upload to 'SpendTrace Backups' in your Google Drive.`
                      : "Sign in with Google to enable 1-click cloud backup & restore from Google Drive."}
                  </div>
                </div>

                {state.gdrive_connected ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await onGdriveDisconnect();
                      setBackupMsg("Signed out of Google Drive.");
                    }}
                    className="m-btn-secondary w-full sm:w-auto !h-[38px] sm:!h-[34px] !text-xs"
                  >
                    <Unlink size={13.5} />
                    <span>Disconnect</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={gdriveConnecting}
                    onClick={handleGdriveConnect}
                    className="m-btn-primary w-full sm:w-auto !h-[38px] sm:!h-[36px] !text-xs"
                  >
                    <Link2 size={14} />
                    <span>
                      {gdriveConnecting ? "Signing in..." : "Sign in with Google Drive"}
                    </span>
                  </button>
                )}
              </div>

              {/* Auto-Backup Frequency Slider */}
              <div className="pt-3.5 border-t border-[var(--border-subtle)] space-y-2">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  Back up to Google Drive Automatically
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5">
                  {BACKUP_CADENCES.map((c) => {
                    const active = state.auto_backup_days === c.days;
                    return (
                      <button
                        key={c.days}
                        type="button"
                        onClick={() => onSetPref("auto_backup_days", String(c.days))}
                        className={`h-[32px] px-3 rounded-full sm:rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          active
                            ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                            : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {c.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Local Snapshot Folder (Desktop Only) */}
              {isDesktop && (
                <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] text-[var(--text-muted)] font-mono truncate flex-1 min-w-[200px]">
                    Local snapshots: {state.auto_backup_dir}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenBackupFolder}
                    className="m-btn-secondary !h-[30px] !px-2.5 !text-[11px]"
                  >
                    <ExternalLink size={12} />
                    <span>Open Folder</span>
                  </button>
                  <button
                    type="button"
                    onClick={onPickBackupFolder}
                    className="m-btn-secondary !h-[30px] !px-2.5 !text-[11px]"
                  >
                    <FolderOpen size={12} />
                    <span>Change</span>
                  </button>
                </div>
              )}
            </div>

            {backupMsg && (
              <div className="text-xs font-medium text-[var(--text-primary)] px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)]">
                {backupMsg}
              </div>
            )}

            {/* Danger Zone */}
            <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <ShieldAlert size={15} className="text-[var(--red)] shrink-0" />
                <span>
                  Permanently erase all local data (requires typing <strong>SpendTrace</strong>).
                </span>
              </div>
              <button type="button" onClick={onRequestResetBlank} className="m-btn-danger w-full sm:w-auto">
                <span>Start Fresh Blank</span>
              </button>
            </div>
          </div>
        )}

        {/* PAGE: LINKED DEVICES (Zovio-Style Phone ↔ Windows QR Link & Wi-Fi Sync!) */}
        {section === "linked" && (
          <div className="m-card p-5 sm:p-6 h-full min-h-0 overflow-y-auto flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
                      Linked Devices
                    </h2>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        (isDesktop ? state.linked_phone : state.linked_desktop)
                          ? "bg-[var(--green-soft)] text-[var(--green)]"
                          : "bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]"
                      }`}
                    >
                      {(isDesktop ? state.linked_phone : state.linked_desktop)
                        ? "Linked"
                        : "Not Linked"}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-1">
                    {isDesktop
                      ? "Windows SpendTrace stays locked until linked with your Android phone via QR code (just like Zovio)."
                      : "Scan the QR code on Windows SpendTrace to unlock your PC & sync your vault privately over Wi-Fi."}
                  </p>
                </div>
              </div>

              {!isDesktop ? (
                <>
                  {/* Android Primary Device View */}
                  <div className="m-elevated p-5 space-y-4">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border-strong)] flex items-center justify-center shrink-0">
                        <Monitor size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[14px] font-bold text-[var(--text-primary)]">
                          {state.linked_desktop
                            ? state.linked_desktop.name
                            : "No Windows PC Linked Yet"}
                        </div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">
                          {state.linked_desktop
                            ? `Wi-Fi: ${state.linked_desktop.host}:${state.linked_desktop.port} • Last synced: ${
                                state.linked_desktop.lastSync
                                  ? new Date(state.linked_desktop.lastSync).toLocaleTimeString()
                                  : "Just now"
                              }`
                            : "Open SpendTrace on Windows to see the QR code, then tap Link Windows PC below."}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={onOpenQrScanner}
                        className="m-btn-primary w-full sm:w-auto"
                      >
                        <QrCode size={15} />
                        <span>
                          {state.linked_desktop ? "Link Another PC (Scan QR)" : "Link Windows PC (Scan QR)"}
                        </span>
                      </button>

                      {state.linked_desktop && (
                        <div className="grid grid-cols-2 sm:flex items-center gap-2">
                          <button
                            type="button"
                            disabled={syncBusy}
                            onClick={async () => {
                              setSyncBusy(true);
                              setSyncMsg(null);
                              try {
                                const msg = await onSyncDesktop();
                                if (msg) setSyncMsg(msg);
                              } finally {
                                setSyncBusy(false);
                              }
                            }}
                            className="m-btn-secondary w-full sm:w-auto"
                          >
                            <Wifi size={14} className={syncBusy ? "animate-pulse" : ""} />
                            <span>{syncBusy ? "Syncing..." : "Sync Now"}</span>
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              await onUnlinkDevice();
                              setSyncMsg("Unlinked & locked Windows PC.");
                            }}
                            className="m-btn-danger w-full sm:w-auto"
                          >
                            <Unlink size={14} />
                            <span>Unlink PC</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {syncMsg && (
                      <div className="text-xs font-medium text-[var(--accent)] px-3 py-2 rounded-lg bg-[var(--accent-soft)]">
                        {syncMsg}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                /* Windows Companion View */
                <div className="m-elevated p-5 space-y-4">
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-[12px] bg-[var(--green-soft)] text-[var(--green)] border border-[var(--green)]/30 flex items-center justify-center shrink-0">
                        <Smartphone size={18} />
                      </div>
                      <div>
                        <div className="text-[14px] font-bold text-[var(--text-primary)]">
                          {state.linked_phone?.name || "Android Phone"}
                        </div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">
                          Linked:{" "}
                          {state.linked_phone?.linkedAt
                            ? new Date(state.linked_phone.linkedAt).toLocaleString()
                            : "Active"}
                          {state.linked_phone?.lastSync
                            ? ` • Last Wi-Fi Sync: ${new Date(
                                state.linked_phone.lastSync
                              ).toLocaleTimeString()}`
                            : ""}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={onUnlinkDevice}
                      className="m-btn-danger"
                    >
                      <Unlink size={14} />
                      <span>Unlink &amp; Lock Windows</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* PAGE 5: APP LOCK & SECURITY */}
        {section === "applock" && (
          <div className="m-card p-6 h-full min-h-0 overflow-y-auto flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
                      App Lock &amp; Security
                    </h2>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        state.pin_enabled
                          ? "bg-[var(--green-soft)] text-[var(--green)]"
                          : "bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]"
                      }`}
                    >
                      {state.pin_enabled ? "PIN Protected" : "Unlocked"}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-1">
                    Lock SpendTrace with a hashed 4–6 digit PIN, configure idle auto-lock, and manage native desktop alerts
                  </p>
                </div>

                {state.pin_enabled && (
                  <button
                    type="button"
                    onClick={onLockNow}
                    className="m-btn-primary w-full sm:w-auto !h-[38px] sm:!h-[36px] !text-xs"
                  >
                    <Lock size={14} />
                    <span>Lock App Now</span>
                  </button>
                )}
              </div>

              {/* PIN Setup / Change / Remove Card */}
              <div className="m-elevated p-4 sm:p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border-strong)] flex items-center justify-center shrink-0">
                    <Lock size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-bold text-[var(--text-primary)]">
                      PIN Code Protection
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      {state.pin_enabled
                        ? "Your financial vault is locked on every launch. Enter a new PIN below to change it or remove protection."
                        : "Set a 4–6 digit numeric PIN to prevent unauthorized access on shared devices."}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value.replace(/\D/g, "").slice(0, 6));
                      setPinMsg(null);
                    }}
                    placeholder={state.pin_enabled ? "Enter new 4–6 digit PIN" : "Enter 4–6 digit PIN"}
                    className="m-input w-full sm:w-[210px]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!/^\d{4,6}$/.test(pinInput)) {
                        setPinMsg("Please enter 4 to 6 numeric digits.");
                        return;
                      }
                      await onSetAppPin(pinInput);
                      setPinInput("");
                      setPinMsg("App Lock PIN saved securely!");
                    }}
                    className="m-btn-primary w-full sm:w-auto"
                  >
                    <Check size={14} />
                    <span>{state.pin_enabled ? "Update PIN" : "Enable App Lock"}</span>
                  </button>
                  {state.pin_enabled && (
                    <button
                      type="button"
                      onClick={async () => {
                        await onClearAppPin();
                        setPinMsg("PIN protection removed.");
                      }}
                      className="m-btn-danger w-full sm:w-auto"
                    >
                      <span>Remove PIN</span>
                    </button>
                  )}
                </div>

                {pinMsg && (
                  <div className="text-xs font-medium text-[var(--accent)] px-3 py-2 rounded-lg bg-[var(--accent-soft)]">
                    {pinMsg}
                  </div>
                )}
              </div>

              {/* Idle Auto-Lock Timeout Slider */}
              <div className="m-elevated p-4 sm:p-5 space-y-3">
                <div>
                  <div className="text-[13.5px] font-bold text-[var(--text-primary)]">
                    Idle Auto-Lock Timeout
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">
                    {state.pin_enabled
                      ? "Automatically lock SpendTrace after a period of inactivity"
                      : "Enable a PIN above to activate automatic inactivity locking"}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5">
                  {[
                    [0, "Startup Only"],
                    [1, "1 Minute"],
                    [5, "5 Minutes"],
                    [15, "15 Minutes"],
                    [30, "30 Minutes"],
                  ].map(([mins, label]) => {
                    const active = state.pin_idle_minutes === Number(mins);
                    return (
                      <button
                        key={mins}
                        type="button"
                        disabled={!state.pin_enabled}
                        onClick={() => onSetPref("pin_idle_minutes", String(mins))}
                        className={`h-[34px] px-3.5 rounded-full sm:rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                          active && state.pin_enabled
                            ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                            : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Reminders & Budget Alerts Card */}
              <div className="m-elevated p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-[12px] bg-[var(--bg-card)] border border-[var(--border-strong)] text-[var(--accent)] flex items-center justify-center shrink-0">
                    <Bell size={18} />
                  </div>
                  <div>
                    <div className="text-[13.5px] font-bold text-[var(--text-primary)]">
                      Reminders &amp; Budget Cap Alerts
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      Notify 2 days before Recurring Bills or Invoices are due, and when categories cross 80% or 100% cap
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSetPref("notifications_enabled", state.notifications_enabled ? "0" : "1")
                  }
                  className={`w-full sm:w-auto h-[38px] sm:h-[36px] px-4 rounded-xl text-xs font-bold border cursor-pointer transition-colors shrink-0 ${
                    state.notifications_enabled
                      ? "bg-[var(--green-soft)] border-[var(--green)]/40 text-[var(--green)]"
                      : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-muted)]"
                  }`}
                >
                  {state.notifications_enabled ? "Alerts On" : "Alerts Off"}
                </button>
              </div>
            </div>

            {/* Security Summary Footer */}
            <div className="pt-4 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0">
              <div className="m-elevated p-3.5">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  PIN Storage
                </div>
                <div className="text-[13px] font-bold text-[var(--text-primary)] mt-1">
                  Salted SHA-256 Hash
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Never stored in plain text
                </div>
              </div>
              <div className="m-elevated p-3.5">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Quick Lock Shortcut
                </div>
                <div className="text-[13px] font-bold text-[var(--text-primary)] mt-1">
                  Header Lock / Ctrl+K
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Lock instantly from any page
                </div>
              </div>
              <div className="m-elevated p-3.5">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Privacy Mode
                </div>
                <div className="text-[13px] font-bold text-[var(--text-primary)] mt-1">
                  {state.privacy_mode ? "Amounts Masked" : "Amounts Visible"}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Toggle with eye icon in top bar
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PAGE 6: UPDATES & ABOUT (Full-Height Live OTA Updater!) */}
        {section === "updates" && (
          <div className="m-card p-6 h-full min-h-0 overflow-y-auto flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
                      SpendTrace Updates
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]">
                      v{state.app_version}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-1">
                    SpendTrace updates its internal app code directly in-app and restarts automatically — no new installer needed.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={checkingUpdate}
                  onClick={handleCheckUpdate}
                  className="m-btn-primary w-full sm:w-auto"
                >
                  <RefreshCw size={14} className={checkingUpdate ? "animate-spin" : ""} />
                  <span>{checkingUpdate ? "Checking..." : "Check for Updates"}</span>
                </button>
              </div>

              {updateResult?.updateAvailable && (
                <div className="m-elevated p-4 space-y-3 !border-[var(--border-strong)]">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <div className="text-[14px] font-bold text-[var(--text-primary)]">
                        Update available: v{updateResult.latestVersion}
                      </div>
                      {updateResult.releaseNotes && (
                        <p className="text-xs text-[var(--text-secondary)] mt-1 whitespace-pre-wrap line-clamp-5">
                          {updateResult.releaseNotes}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {updateResult.downloadUrl && (
                        <button
                          type="button"
                          disabled={installingUpdate}
                          onClick={handleInstallUpdate}
                          className="m-btn-primary"
                        >
                          <Download size={14} />
                          <span>
                            {installingUpdate ? "Applying Update..." : "Update & Restart"}
                          </span>
                        </button>
                      )}
                      {!updateResult.downloadUrl && updateResult.htmlUrl && (
                        <button
                          type="button"
                          onClick={() => onOpenExternal(updateResult.htmlUrl!)}
                          className="m-btn-secondary"
                        >
                          <ExternalLink size={14} />
                          <span>View Release</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {updateMsg && (
                <div className="text-xs font-medium text-[var(--text-primary)] px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)]">
                  {updateMsg}
                </div>
              )}
            </div>

            {/* Clean About & System Diagnostics Footer */}
            <div className="pt-4 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0">
              <div className="m-elevated p-3.5">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Update Engine
                </div>
                <div className="text-[13px] font-bold text-[var(--text-primary)] mt-1">
                  Live In-App OTA
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Hot-swaps internal code automatically
                </div>
              </div>
              <div className="m-elevated p-3.5">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Local Database
                </div>
                <div className="text-[13px] font-bold text-[var(--text-primary)] mt-1">
                  SQLite WAL ({formatFileSize(state.db_size_bytes)})
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate" title={state.db_path}>
                  {state.db_path}
                </div>
              </div>
              <div className="m-elevated p-3.5">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Cloud Backup
                </div>
                <div className="text-[13px] font-bold text-[var(--text-primary)] mt-1">
                  {state.gdrive_connected ? "Google Drive Linked" : "Not Connected"}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                  {state.gdrive_email || "Connect in Backups & Data"}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
