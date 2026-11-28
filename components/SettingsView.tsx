"use client";

import React, { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Check,
  Plus,
  Eye,
  EyeOff,
  Trash2,
  Download,
  Upload,
  Pencil,
  MapPin,
  RefreshCw,
  FolderOpen,
  HardDrive,
  ExternalLink,
  ShieldAlert,
  Cloud,
  SlidersHorizontal,
  Briefcase,
  Tag,
  Database,
  ArrowUpCircle,
} from "lucide-react";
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
import { SpendTracePulseSvg } from "./BrandLogos";

type SettingsPageId = "general" | "presets" | "categories" | "backups" | "updates";

const SETTINGS_NAV: {
  id: SettingsPageId;
  label: string;
  desc: string;
  icon: React.ComponentType<{ size?: number }>;
}[] = [
  {
    id: "general",
    label: "General",
    desc: "Theme, currency & AI",
    icon: SlidersHorizontal,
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
    desc: "OneDrive, SQLite & reset",
    icon: Database,
  },
  {
    id: "updates",
    label: "Updates & About",
    desc: "Version & manual install",
    icon: ArrowUpCircle,
  },
];

const BACKUP_CADENCES: { days: number; label: string }[] = [
  { days: 0, label: "Off" },
  { days: 1, label: "Every 1 Day" },
  { days: 7, label: "Every 7 Days" },
  { days: 14, label: "Every 14 Days" },
  { days: 30, label: "Every 30 Days" },
];

interface SettingsViewProps {
  state: AppStatePayload;
  activeMonth: MonthKey;
  onApplyPreset: (preset: WorkspacePresetKey) => Promise<void>;
  onSetTheme: (theme: AppTheme) => Promise<void>;
  onSetCurrency: (sym: string) => Promise<void>;
  onDetectCurrency: () => Promise<void>;
  onSetDefaultBudget: (cents: number) => Promise<void>;
  onSetApiKey: (key: string) => Promise<void>;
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
  onLaunchOneDrive: () => Promise<string | null>;
  onCheckForUpdates: () => Promise<UpdateCheckResult | null>;
  onDownloadUpdate: (downloadUrl: string) => Promise<string | null>;
  onOpenExternal: (url: string) => Promise<void>;
}

export const SettingsView = React.memo(function SettingsView({
  state,
  activeMonth,
  onApplyPreset,
  onSetTheme,
  onSetCurrency,
  onDetectCurrency,
  onSetDefaultBudget,
  onSetApiKey,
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
  onLaunchOneDrive,
  onCheckForUpdates,
  onDownloadUpdate,
  onOpenExternal,
}: SettingsViewProps) {
  const [section, setSection] = useState<SettingsPageId>("general");

  const [budgetStr, setBudgetStr] = useState(
    (state.default_monthly_budget / 100).toFixed(2)
  );
  const [apiKey, setApiKey] = useState(state.gemini_api_key);
  const [revealKey, setRevealKey] = useState(false);

  const [catName, setCatName] = useState("");
  const [catLimit, setCatLimit] = useState("");
  const [catColor, setCatColor] = useState(MONOCHROME_SWATCHES[1]);

  // Updater state (100% manual — only installs when user clicks!)
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  // Backup state
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  useEffect(() => {
    setBudgetStr((state.default_monthly_budget / 100).toFixed(2));
  }, [state.default_monthly_budget]);

  useEffect(() => {
    setApiKey(state.gemini_api_key);
  }, [state.gemini_api_key]);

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

  const handleRunBackupNow = async () => {
    setBackupBusy(true);
    setBackupMsg(null);
    try {
      const msg = await onRunAutoBackupNow();
      if (msg) setBackupMsg(msg);
    } finally {
      setBackupBusy(false);
    }
  };

  const formattedLastBackup = state.last_backup_at
    ? new Date(state.last_backup_at).toLocaleString()
    : "Never";

  return (
    <div className="grid grid-cols-[220px_1fr] gap-4 items-start pb-24">
      {/* Left Multi-Page Settings Navigation Rail (Zovio-style focused sections) */}
      <div className="m-card p-2.5 space-y-1 sticky top-0">
        <div className="px-2.5 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
          Preferences
        </div>
        {SETTINGS_NAV.map(({ id, label, desc, icon: Icon }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`w-full px-3 py-2.5 rounded-[12px] text-left flex items-center gap-2.5 cursor-pointer transition-all border ${
                active
                  ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)] shadow-sm"
                  : "bg-transparent border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span className="shrink-0">
                <Icon size={16} />
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold leading-tight truncate">{label}</div>
                <div
                  className={`text-[10.5px] truncate mt-0.5 ${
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

      {/* Right Focused Settings Page */}
      <div className="min-w-0">
        <AnimatePresence mode="wait">
          <motion.div
            key={section}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
          >
            {/* PAGE 1: GENERAL & APPEARANCE */}
            {section === "general" && (
              <div className="m-card p-6 space-y-6">
                <div>
                  <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
                    General &amp; Appearance
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Personalize your Liquid Glass theme, default currency, monthly budget, and SpendTrace AI key
                  </p>
                </div>

                <div className="space-y-5 text-[13px]">
                  {/* Theme */}
                  <div className="m-elevated p-4 flex items-center justify-between gap-4 flex-wrap">
                    <div>
                      <div className="font-semibold text-[var(--text-primary)]">
                        Liquid Glass Theme
                      </div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">
                        Switch between Obsidian Dark Glass and Alabaster Light Glass
                      </div>
                    </div>
                    <div className="h-[38px] p-1 rounded-[12px] bg-[var(--bg-input)] border border-[var(--border-subtle)] inline-flex items-center">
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

                  {/* Global Currencies */}
                  <div className="m-elevated p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">
                          Currency &amp; Formatting
                        </div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">
                          Auto-detects from your system location or pick from 14 global currencies
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onDetectCurrency}
                        className="m-btn-secondary !h-[32px] !px-3 !text-xs"
                      >
                        <MapPin size={13} />
                        <span>Auto-Detect ({state.detected_currency.trim()})</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {GLOBAL_CURRENCIES.map((cur) => {
                        const active = state.currency === cur.symbol;
                        return (
                          <button
                            key={cur.code}
                            type="button"
                            onClick={() => onSetCurrency(cur.symbol)}
                            title={`${cur.name} (${cur.code})`}
                            className={`h-[32px] px-2.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors inline-flex items-center gap-1 ${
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
                  <div className="m-elevated p-4 flex items-center justify-between gap-4 flex-wrap">
                    <div>
                      <div className="font-semibold text-[var(--text-primary)]">
                        Default Monthly Budget
                      </div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">
                        Fallback spending budget for months without a custom limit
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={budgetStr}
                        onChange={(e) => setBudgetStr(e.target.value)}
                        className="m-input w-[150px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const parsed = parseMoneyInput(budgetStr);
                          if (parsed !== null && parsed >= 0) onSetDefaultBudget(parsed);
                        }}
                        className="m-btn-primary"
                      >
                        <Check size={14} />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>

                  {/* SpendTrace AI Key */}
                  <div className="m-elevated p-4 space-y-2.5">
                    <div>
                      <div className="font-semibold text-[var(--text-primary)]">
                        SpendTrace AI API Key
                      </div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">
                        Stored locally in your SQLite database to power live AI chat, Quick Log &amp; collection statuses
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="relative flex-1 min-w-[260px]">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] pointer-events-none">
                          <SpendTracePulseSvg size={14} />
                        </span>
                        <input
                          type={revealKey ? "text" : "password"}
                          value={apiKey}
                          onChange={(e) => setApiKey(e.target.value)}
                          placeholder="Gemini API key..."
                          className="m-input w-full !pl-9"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setRevealKey((v) => !v)}
                        className="m-icon-btn !w-[38px] !h-[38px] !border !border-[var(--border-subtle)]"
                        title="Show / Hide API key"
                      >
                        {revealKey ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetApiKey(apiKey.trim())}
                        className="m-btn-primary"
                      >
                        <Check size={14} />
                        <span>Save Key</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* PAGE 2: INDUSTRY PRESETS */}
            {section === "presets" && (
              <div className="m-card p-6 space-y-4">
                <div>
                  <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
                    Industry &amp; Sector Presets
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Combine any workflow packs — adding a pack keeps previous presets &amp; deleting a pack&apos;s collections resets its status automatically
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3 items-stretch">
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
              <div className="m-card p-6 space-y-4">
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

                  <button type="submit" className="m-btn-primary">
                    <Plus size={15} />
                    <span>Add Category</span>
                  </button>
                </form>

                <div className="grid grid-cols-3 gap-2.5">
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

            {/* PAGE 4: BACKUPS & DATA */}
            {section === "backups" && (
              <div className="m-card p-6 space-y-5">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
                      Local Data &amp; Cloud Auto-Backup
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5 font-mono truncate">
                      SQLite: {state.db_path}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-1">
                      Last backup: <span className="font-semibold">{formattedLastBackup}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button type="button" onClick={onBackup} className="m-btn-primary">
                      <Download size={15} />
                      <span>Export SQLite</span>
                    </button>
                    <button type="button" onClick={onRestore} className="m-btn-secondary">
                      <Upload size={15} />
                      <span>Restore</span>
                    </button>
                  </div>
                </div>

                {/* OneDrive / Cloud Drive Auto-Backup */}
                <div className="m-elevated p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <Cloud size={15} className="text-[var(--text-primary)]" />
                      <span className="text-[13.5px] font-semibold">
                        Cloud Drive Sync &amp; Scheduled Auto-Backup
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={handleRunBackupNow}
                      className="m-btn-secondary !h-[32px] !px-3 !text-xs"
                    >
                      <RefreshCw size={13} className={backupBusy ? "animate-spin" : ""} />
                      <span>Backup Now</span>
                    </button>
                  </div>

                  {state.detected_cloud_drives && state.detected_cloud_drives.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                        Instant Cloud Drives on this PC
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {state.detected_cloud_drives.map((drive) => {
                          const isActive =
                            state.auto_backup_dir.toLowerCase() ===
                            drive.backup_path.toLowerCase();
                          return (
                            <button
                              key={drive.id}
                              type="button"
                              onClick={async () => {
                                await onSetPref("auto_backup_dir", drive.backup_path);
                                if (state.auto_backup_days === 0) {
                                  await onSetPref("auto_backup_days", "7");
                                }
                                setBackupMsg(
                                  `Cloud sync switched to ${drive.name} (${drive.backup_path})`
                                );
                              }}
                              className={`p-3 rounded-[11px] border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                isActive
                                  ? "bg-[var(--bg-card)] border-[var(--border-strong)]"
                                  : "bg-[var(--bg-card)]/60 border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                                  {drive.name}
                                </div>
                                <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                                  SpendTrace Backups folder
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 ${
                                  isActive
                                    ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                                    : "bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                                }`}
                              >
                                {isActive ? "Active" : "Use Drive"}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                      Backup Frequency
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {BACKUP_CADENCES.map((c) => {
                        const active = state.auto_backup_days === c.days;
                        return (
                          <button
                            key={c.days}
                            type="button"
                            onClick={() => onSetPref("auto_backup_days", String(c.days))}
                            className={`h-[32px] px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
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

                  <div className="flex items-center gap-2 flex-wrap pt-0.5">
                    <span className="text-xs text-[var(--text-muted)] font-mono truncate flex-1 min-w-[200px] px-3 py-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)]">
                      <HardDrive size={12} className="inline mr-1.5 opacity-70" />
                      {state.auto_backup_dir || "Default Backups folder"}
                    </span>
                    <button
                      type="button"
                      onClick={onOpenBackupFolder}
                      className="m-btn-secondary !h-[36px] !text-xs"
                      title="View your saved .sqlite backup files in File Explorer"
                    >
                      <ExternalLink size={14} />
                      <span>Open Folder</span>
                    </button>
                    <button
                      type="button"
                      onClick={onPickBackupFolder}
                      className="m-btn-secondary !h-[36px] !text-xs"
                    >
                      <FolderOpen size={14} />
                      <span>Change Folder</span>
                    </button>
                  </div>

                  {/* Honest OneDrive Desktop Sync Status Indicator */}
                  {state.auto_backup_dir.toLowerCase().includes("onedrive") && (
                    <div
                      className={`p-3 rounded-[11px] border flex items-center justify-between gap-3 flex-wrap text-xs ${
                        state.onedrive_running
                          ? "bg-[var(--bg-card)] border-[var(--border-strong)] text-[var(--text-primary)]"
                          : "bg-[var(--amber-soft)] border-[var(--border-strong)] text-[var(--text-primary)]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold">
                          {state.onedrive_running
                            ? "● Microsoft OneDrive is running — backups sync automatically to the cloud"
                            : "Microsoft OneDrive desktop app is currently closed"}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                          {state.onedrive_running
                            ? "Your .sqlite snapshots inside SpendTrace Backups are synced by Windows."
                            : "SpendTrace saved your .sqlite backup locally in your OneDrive folder, but Windows needs the OneDrive app running & signed in to upload it to onedrive.live.com."}
                        </div>
                      </div>
                      {!state.onedrive_running && (
                        <button
                          type="button"
                          onClick={async () => {
                            const msg = await onLaunchOneDrive();
                            if (msg) setBackupMsg(msg);
                          }}
                          className="m-btn-primary !h-[32px] !px-3 !text-xs shrink-0"
                        >
                          <Cloud size={13} />
                          <span>Launch OneDrive</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {backupMsg && (
                  <div className="text-xs font-medium text-[var(--text-primary)] px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)]">
                    {backupMsg}
                  </div>
                )}

                {/* Danger Zone */}
                <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                    <ShieldAlert size={15} className="text-[var(--red)] shrink-0" />
                    <span>
                      Permanently erase all local data (requires typing <strong>SpendTrace</strong>).
                    </span>
                  </div>
                  <button type="button" onClick={onRequestResetBlank} className="m-btn-danger">
                    <span>Start Fresh Blank</span>
                  </button>
                </div>
              </div>
            )}

            {/* PAGE 5: UPDATES & ABOUT (Strictly Manual Install!) */}
            {section === "updates" && (
              <div className="m-card p-6 space-y-5">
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
                      Updates are never installed automatically — click Check for Updates and install only when you choose to.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={checkingUpdate}
                    onClick={handleCheckUpdate}
                    className="m-btn-primary"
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
                          New version ready: v{updateResult.latestVersion}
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
                              {installingUpdate ? "Downloading..." : "Download & Install"}
                            </span>
                          </button>
                        )}
                        {updateResult.htmlUrl && (
                          <button
                            type="button"
                            onClick={() => onOpenExternal(updateResult.htmlUrl!)}
                            className="m-btn-secondary"
                          >
                            <ExternalLink size={14} />
                            <span>Release Page</span>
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
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
});
