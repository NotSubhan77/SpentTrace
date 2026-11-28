"use client";

import React, { useState, useEffect, useMemo } from "react";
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
  CloudUpload,
  HardDrive,
  ExternalLink,
  ShieldAlert,
  Link2,
  Unlink,
  FileJson,
  ChevronDown,
  ChevronUp,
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
  onGdriveImportJson: () => Promise<string | null>;
  onGdriveSaveClient: (clientId: string, clientSecret: string) => Promise<string | null>;
  onGdriveConnect: () => Promise<string | null>;
  onGdriveDisconnect: () => Promise<void>;
  onUploadBackupGdrive: () => Promise<string | null>;
  onCheckForUpdates: (repo?: string) => Promise<UpdateCheckResult | null>;
  onDownloadUpdate: (downloadUrl: string) => Promise<string | null>;
  onOpenExternal: (url: string) => Promise<void>;
}

export function SettingsView({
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
  onGdriveImportJson,
  onGdriveSaveClient,
  onGdriveConnect,
  onGdriveDisconnect,
  onUploadBackupGdrive,
  onCheckForUpdates,
  onDownloadUpdate,
  onOpenExternal,
}: SettingsViewProps) {
  const [budgetStr, setBudgetStr] = useState(
    (state.default_monthly_budget / 100).toFixed(2)
  );
  const [apiKey, setApiKey] = useState(state.gemini_api_key);
  const [revealKey, setRevealKey] = useState(false);

  const [catName, setCatName] = useState("");
  const [catLimit, setCatLimit] = useState("");
  const [catColor, setCatColor] = useState(MONOCHROME_SWATCHES[1]);

  // Updater state
  const [repoStr, setRepoStr] = useState(state.update_repo || "");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  // Backup & Google Drive state
  const [gdriveConnecting, setGdriveConnecting] = useState(false);
  const [showGdriveSetup, setShowGdriveSetup] = useState(false);
  const [clientIdInput, setClientIdInput] = useState(state.gdrive_client_id || "");
  const [clientSecretInput, setClientSecretInput] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  useEffect(() => {
    setClientIdInput(state.gdrive_client_id || "");
  }, [state.gdrive_client_id]);

  useEffect(() => {
    setBudgetStr((state.default_monthly_budget / 100).toFixed(2));
  }, [state.default_monthly_budget]);

  useEffect(() => {
    setApiKey(state.gemini_api_key);
  }, [state.gemini_api_key]);

  useEffect(() => {
    setRepoStr(state.update_repo || "");
  }, [state.update_repo]);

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
      if (repoStr.trim() && repoStr.trim() !== state.update_repo) {
        await onSetPref("update_repo", repoStr.trim());
      }
      const res = await onCheckForUpdates(repoStr.trim() || undefined);
      setUpdateResult(res);
      if (res && !res.updateAvailable) {
        setUpdateMsg(`SpendTrace v${res.currentVersion} is up to date.`);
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

  const handleGdriveConnect = async () => {
    if (!state.gdrive_client_configured) {
      setShowGdriveSetup(true);
      setBackupMsg(
        "Import your Google Cloud Desktop OAuth JSON once below, then click Connect Google Drive."
      );
      return;
    }
    setGdriveConnecting(true);
    setBackupMsg("Waiting for Google Sign-In in your browser...");
    try {
      const msg = await onGdriveConnect();
      if (msg) setBackupMsg(msg);
      else setBackupMsg(null);
    } finally {
      setGdriveConnecting(false);
    }
  };

  const handleGdriveUpload = async () => {
    setBackupBusy(true);
    setBackupMsg(null);
    try {
      const msg = await onUploadBackupGdrive();
      if (msg) setBackupMsg(msg);
    } finally {
      setBackupBusy(false);
    }
  };

  const formattedLastBackup = state.last_backup_at
    ? new Date(state.last_backup_at).toLocaleString()
    : "Never";

  return (
    <div className="space-y-3.5 pb-24">
      {/* 1. 9 Universal Industry Workspace Presets — 3x3 Equal-Height Cards */}
      <div className="m-card p-5">
        <div className="mb-4">
          <h2 className="text-[16px] font-bold text-[var(--text-primary)]">
            Industry &amp; Sector Presets
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Combine any workflow packs — adding a pack keeps previous presets &amp; deleting a pack&apos;s collections automatically resets its status
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 items-stretch">
          {WORKSPACE_PRESETS.map((preset) => {
            const installed = state.installed_presets.includes(preset.key);
            return (
              <div
                key={preset.key}
                className={`p-4 rounded-[13px] bg-[var(--bg-elevated)] border flex flex-col justify-between min-h-[144px] transition-colors ${
                  installed
                    ? "border-[var(--border-strong)]"
                    : "border-[var(--border-subtle)]"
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
                  className={`mt-4 w-full h-[36px] rounded-[10px] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 border cursor-pointer transition-all ${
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

      {/* 2. Appearance, Global Currency (with Location Detection) & SpendTrace AI */}
      <div className="m-card p-5 space-y-4">
        <h2 className="text-[16px] font-bold text-[var(--text-primary)]">
          Appearance, Currency &amp; SpendTrace AI
        </h2>

        <div className="grid grid-cols-[190px_1fr] gap-y-4 items-start text-[13px]">
          <span className="text-[var(--text-secondary)] font-medium pt-2">Theme</span>
          <div>
            <div className="h-[38px] p-1 rounded-[10px] bg-[var(--bg-input)] border border-[var(--border-subtle)] inline-flex items-center">
              {(
                [
                  ["dark", "Obsidian Black"],
                  ["light", "Alabaster White"],
                ] as [AppTheme, string][]
              ).map(([t, lbl]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onSetTheme(t)}
                  className={`h-full px-3.5 rounded-[7px] text-xs font-semibold cursor-pointer transition-colors ${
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

          <span className="text-[var(--text-secondary)] font-medium pt-1.5">Currency</span>
          <div className="space-y-2.5">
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
                        : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="font-bold">{cur.symbol.trim()}</span>
                    <span className="text-[10.5px] opacity-75">{cur.code}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onDetectCurrency}
                className="m-btn-secondary !h-[32px] !px-3 !text-xs"
              >
                <MapPin size={13} />
                <span>
                  Auto-Detect from Location ({state.detected_currency.trim()})
                </span>
              </button>
              <span className="text-[11px] text-[var(--text-muted)]">
                Uses your system region &amp; timezone
              </span>
            </div>
          </div>

          <span className="text-[var(--text-secondary)] font-medium pt-2">
            Default Monthly Budget
          </span>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={budgetStr}
              onChange={(e) => setBudgetStr(e.target.value)}
              className="m-input w-[170px]"
            />
            <button
              type="button"
              onClick={() => {
                const parsed = parseMoneyInput(budgetStr);
                if (parsed !== null && parsed >= 0) onSetDefaultBudget(parsed);
              }}
              className="m-btn-secondary"
            >
              <Check size={14} />
              <span>Save</span>
            </button>
          </div>

          <span className="text-[var(--text-secondary)] font-medium pt-2">SpendTrace AI Key</span>
          <div className="flex items-center gap-2">
            <div className="relative w-[340px]">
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
              className="m-btn-secondary"
            >
              <Check size={14} />
              <span>Save</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3. Modern Categories & Monthly Limits Card Grid */}
      <div className="m-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-bold text-[var(--text-primary)]">
              Categories &amp; Monthly Limits
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Organize spending buckets, set optional monthly caps, and track live usage
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
            {state.categories.length} total
          </span>
        </div>

        <form onSubmit={handleAddCat} className="m-elevated p-3 flex items-center gap-2.5 flex-wrap">
          <input
            type="text"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            placeholder="New category name..."
            className="m-input flex-1 min-w-[200px]"
          />
          <input
            type="text"
            value={catLimit}
            onChange={(e) => setCatLimit(e.target.value)}
            placeholder={`Monthly limit (${state.currency.trim()} opt)`}
            className="m-input w-[160px]"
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
                className="p-3.5 rounded-[12px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors flex flex-col justify-between gap-2.5"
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
                          ? `Limit: ${formatMoney(limit, state.currency, state.privacy_mode)}`
                          : "No monthly limit"}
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
                    <div className="w-full h-1.5 rounded-full bg-[var(--bg-card)] overflow-hidden">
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

      {/* 4. App Version & In-App Updates */}
      <div className="m-card p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[16px] font-bold text-[var(--text-primary)]">
                App Version &amp; In-App Updates
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]">
                v{state.app_version}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Check GitHub Releases directly from SpendTrace and install new Windows updates in 1 click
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

        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="text-xs text-[var(--text-secondary)] font-medium">
            GitHub Repo:
          </span>
          <input
            type="text"
            value={repoStr}
            onChange={(e) => setRepoStr(e.target.value)}
            placeholder="username/SpentTrace"
            className="m-input w-[260px]"
          />
          <button
            type="button"
            onClick={() => onSetPref("update_repo", repoStr.trim())}
            className="m-btn-secondary"
          >
            <Check size={14} />
            <span>Save Repo</span>
          </button>
        </div>

        {updateResult?.updateAvailable && (
          <div className="m-elevated p-3.5 space-y-2.5 border-[var(--border-strong)]">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <div className="text-[13.5px] font-bold text-[var(--text-primary)]">
                  New version available: v{updateResult.latestVersion}
                </div>
                {updateResult.releaseNotes && (
                  <p className="text-xs text-[var(--text-secondary)] mt-1 whitespace-pre-wrap line-clamp-4">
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
          <div className="text-xs text-[var(--text-secondary)] font-medium">
            {updateMsg}
          </div>
        )}
      </div>

      {/* 5. Local Data, Scheduled Auto-Backup & Google Drive Cloud Sync */}
      <div className="m-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold text-[var(--text-primary)]">
              Local Data, Auto-Backup &amp; Google Drive
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5 font-mono truncate">
              SQLite: {state.db_path}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] mt-1">
              Last auto/cloud backup: <span className="font-semibold">{formattedLastBackup}</span>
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

        {/* Scheduled Auto-Backup Cadence (1 / 7 / 14 / 30 days) */}
        <div className="m-elevated p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <HardDrive size={15} className="text-[var(--text-secondary)]" />
              <span className="text-[13.5px] font-semibold">Scheduled Auto-Backup</span>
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

          <div className="flex items-center gap-2 flex-wrap pt-1">
            <span className="text-xs text-[var(--text-muted)] font-mono truncate flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)]">
              {state.auto_backup_dir || "Default Backups folder"}
            </span>
            <button
              type="button"
              onClick={onPickBackupFolder}
              className="m-btn-secondary !h-[36px] !text-xs"
            >
              <FolderOpen size={14} />
              <span>Choose Folder</span>
            </button>
            {state.detected_gdrive_dir && (
              <button
                type="button"
                onClick={() => onSetPref("auto_backup_dir", state.detected_gdrive_dir)}
                className="m-btn-secondary !h-[36px] !text-xs"
                title={state.detected_gdrive_dir}
              >
                <CloudUpload size={14} />
                <span>Use Google Drive Folder</span>
              </button>
            )}
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Tip: Pointing the backup folder to your Google Drive Desktop sync folder automatically syncs every scheduled SQLite snapshot to Google Drive.
          </p>
        </div>

        {/* Native Direct Google Drive Connection (Browser OAuth 2.0 + Auto-Refresh) */}
        <div className="m-elevated p-4 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0">
              <CloudUpload size={16} className="text-[var(--text-primary)] shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[13.5px] font-semibold">Google Drive Cloud Sync</span>
                  {state.gdrive_connected ? (
                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]">
                      Connected{state.gdrive_email ? ` • ${state.gdrive_email}` : ""}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                      Not connected
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {state.gdrive_connected
                    ? "Automatically uploads SQLite snapshots to your Google Drive 'SpendTrace Backups' folder."
                    : "Sign in directly with Google in your browser — stays connected & auto-syncs on your schedule."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {state.gdrive_connected ? (
                <>
                  <button
                    type="button"
                    disabled={backupBusy}
                    onClick={handleGdriveUpload}
                    className="m-btn-primary"
                  >
                    <CloudUpload size={14} />
                    <span>{backupBusy ? "Uploading..." : "Upload SQLite Now"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onGdriveDisconnect();
                      setBackupMsg("Disconnected Google Drive.");
                    }}
                    className="m-btn-secondary"
                  >
                    <Unlink size={14} />
                    <span>Disconnect</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={gdriveConnecting}
                    onClick={handleGdriveConnect}
                    className="m-btn-primary"
                  >
                    <Link2 size={14} />
                    <span>
                      {gdriveConnecting ? "Signing in with Google..." : "Connect Google Drive"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowGdriveSetup((v) => !v)}
                    className="m-btn-secondary !px-3"
                    title="One-time Google Cloud Desktop OAuth setup"
                  >
                    <span>App Setup</span>
                    {showGdriveSetup ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </>
              )}
            </div>
          </div>

          {!state.gdrive_connected && (showGdriveSetup || !state.gdrive_client_configured) && (
            <div className="p-3.5 rounded-[11px] bg-[var(--bg-card)] border border-[var(--border-subtle)] space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  One-Time Google App Setup (enables direct Google Sign-In forever)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onOpenExternal("https://console.cloud.google.com/apis/credentials")
                  }
                  className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer underline"
                >
                  <span>Open Google Cloud Credentials</span>
                  <ExternalLink size={11} />
                </button>
              </div>

              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                In Google Cloud Console: enable <strong>Google Drive API</strong> → create an{" "}
                <strong>OAuth Client ID (Desktop app)</strong> → click <strong>Download JSON</strong>{" "}
                and import it below. No manual token pasting ever needed.
              </p>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={async () => {
                    const msg = await onGdriveImportJson();
                    if (msg) {
                      setBackupMsg(msg);
                      setShowGdriveSetup(false);
                    }
                  }}
                  className="m-btn-secondary !h-[34px] !text-xs"
                >
                  <FileJson size={14} />
                  <span>Import Google OAuth JSON</span>
                </button>
                {state.gdrive_client_configured && (
                  <span className="text-[11px] font-semibold text-[var(--green)]">
                    ✓ OAuth Desktop App linked — click Connect Google Drive above!
                  </span>
                )}
              </div>

              <div className="grid grid-cols-[1fr_1fr_auto] gap-2 pt-1">
                <input
                  type="text"
                  value={clientIdInput}
                  onChange={(e) => setClientIdInput(e.target.value)}
                  placeholder="Or paste Desktop Client ID..."
                  className="m-input !h-[34px] !text-xs"
                />
                <input
                  type="password"
                  value={clientSecretInput}
                  onChange={(e) => setClientSecretInput(e.target.value)}
                  placeholder="Client Secret (optional)"
                  className="m-input !h-[34px] !text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!clientIdInput.trim()) return;
                    const msg = await onGdriveSaveClient(
                      clientIdInput.trim(),
                      clientSecretInput.trim()
                    );
                    if (msg) {
                      setBackupMsg(msg);
                      setClientSecretInput("");
                      setShowGdriveSetup(false);
                    }
                  }}
                  className="m-btn-secondary !h-[34px] !px-3 !text-xs"
                >
                  <Check size={13} />
                  <span>Save</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {backupMsg && (
          <div className="text-xs font-medium text-[var(--text-primary)] px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)]">
            {backupMsg}
          </div>
        )}

        {/* Danger Zone — Requires typing "SpendTrace" to confirm */}
        <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <ShieldAlert size={15} className="text-[var(--red)] shrink-0" />
            <span>
              Permanently erase all transactions, collections, goals, and invoices to start blank.
            </span>
          </div>
          <button type="button" onClick={onRequestResetBlank} className="m-btn-danger">
            <span>Start Fresh Blank</span>
          </button>
        </div>
      </div>
    </div>
  );
}
