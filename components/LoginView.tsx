"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Cloud,
  Eye,
  EyeOff,
  ExternalLink,
  HardDrive,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  X,
} from "lucide-react";
import { AppTheme } from "@/lib/types";
import { SpendTraceLogo, SpendTracePulseSvg } from "./BrandLogos";

interface LoginViewProps {
  theme: AppTheme;
  appVersion: string;
  onToggleTheme: () => Promise<void>;
  onZovioBrowserLogin: () => Promise<void>;
  onZovioCancelBrowser: () => Promise<void>;
  onZovioEmailLogin: (emailOrUser: string, password: string) => Promise<void>;
  onContinueLocal: () => Promise<void>;
  onOpenExternal: (url: string) => Promise<void>;
}

/** Crisp monochrome Zovio emblem */
function ZovioMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect
        x="2"
        y="2"
        width="20"
        height="20"
        rx="6"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M7.5 8H16.5L7.5 16H16.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LoginView({
  theme,
  appVersion,
  onToggleTheme,
  onZovioBrowserLogin,
  onZovioCancelBrowser,
  onZovioEmailLogin,
  onContinueLocal,
  onOpenExternal,
}: LoginViewProps) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [browserBusy, setBrowserBusy] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [localBusy, setLocalBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const anyBusy = browserBusy || emailBusy || localBusy;

  const handleBrowserClick = async () => {
    setErrorMsg(null);
    setBrowserBusy(true);
    try {
      await onZovioBrowserLogin();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.toLowerCase().includes("cancelled")) {
        setErrorMsg(msg);
      }
    } finally {
      setBrowserBusy(false);
    }
  };

  const handleCancelBrowser = async () => {
    await onZovioCancelBrowser();
    setBrowserBusy(false);
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!identifier.trim() || !password) {
      setErrorMsg("Enter your Zovio email or username and password.");
      return;
    }
    setEmailBusy(true);
    try {
      await onZovioEmailLogin(identifier.trim(), password);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setEmailBusy(false);
    }
  };

  const handleSkip = async () => {
    setErrorMsg(null);
    setLocalBusy(true);
    try {
      await onContinueLocal();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLocalBusy(false);
    }
  };

  return (
    <div className="relative z-10 w-full h-full flex flex-col justify-between p-6 overflow-y-auto select-none">
      {/* Top Bar */}
      <div className="flex items-center justify-between max-w-[980px] w-full mx-auto">
        <div className="flex items-center gap-2.5">
          <SpendTraceLogo size={34} />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[16px] font-bold tracking-tight text-[var(--text-primary)]">
                SpendTrace
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                v{appVersion}
              </span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Universal Finance &bull; Powered by Zovio ID
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          title="Switch Obsidian Glass / Alabaster Glass theme"
          className="m-icon-btn !w-[38px] !h-[38px] !rounded-full glass-pill"
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>

      {/* Main Split Liquid Glass Card */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        className="w-full max-w-[920px] mx-auto my-auto py-6 grid grid-cols-1 md:grid-cols-[1.05fr_1fr] gap-5 items-stretch"
      >
        {/* Left: Brand & Value Panel */}
        <div className="m-card p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[11.5px] font-semibold text-[var(--text-primary)]">
              <ZovioMark size={15} />
              <span>Sign in with Zovio</span>
            </div>

            <h1 className="text-[28px] font-extrabold tracking-tight leading-[1.18] text-[var(--text-primary)]">
              One account across Zovio &amp; SpendTrace.
            </h1>

            <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
              Sign in with your existing <strong>Zovio</strong> account to personalize your
              SpendTrace workspace, back up your financial vault to Google Drive, and stay ready
              for upcoming Wi-Fi Mobile Sync.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="m-elevated px-4 py-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded-[10px] bg-[var(--bg-input)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 text-[var(--text-primary)]">
                <ShieldCheck size={16} />
              </div>
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  Unified Zovio Identity
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Works with your Zovio Google SSO or Zovio email &amp; password
                </div>
              </div>
            </div>

            <div className="m-elevated px-4 py-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded-[10px] bg-[var(--bg-input)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 text-[var(--text-primary)]">
                <Cloud size={16} />
              </div>
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  WhatsApp-Style Google Drive Backup
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  1-click cloud backup &amp; restore directly to your own Drive
                </div>
              </div>
            </div>

            <div className="m-elevated px-4 py-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded-[10px] bg-[var(--bg-input)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 text-[var(--text-primary)]">
                <SpendTracePulseSvg size={16} />
              </div>
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  Local-First SQLite + Built-in AI
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Instant offline performance with SpendTrace AI ready out of the box
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Sign in with Zovio Card */}
        <div className="m-card p-8 flex flex-col justify-between gap-5">
          <div className="space-y-5">
            <div className="space-y-1">
              <h2 className="text-[20px] font-bold tracking-tight text-[var(--text-primary)]">
                Welcome back
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Choose how you want to sign in with your Zovio account
              </p>
            </div>

            {errorMsg && (
              <div className="px-3.5 py-2.5 rounded-[11px] bg-[var(--red-soft)] border border-[var(--red)]/40 text-xs font-medium text-[var(--red)] flex items-start justify-between gap-2">
                <span className="leading-relaxed">{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="shrink-0 hover:opacity-75 cursor-pointer mt-0.5"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* 1. Primary 1-Click Browser SSO via Zovio */}
            {!browserBusy ? (
              <button
                type="button"
                disabled={anyBusy}
                onClick={handleBrowserClick}
                className="m-btn-primary w-full !h-[46px] !rounded-[13px] !text-[14px] justify-between px-4"
              >
                <span className="flex items-center gap-2.5">
                  <ZovioMark size={18} />
                  <span>Continue with Zovio</span>
                </span>
                <ArrowRight size={16} />
              </button>
            ) : (
              <div className="m-elevated p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <span className="w-4 h-4 rounded-full border-2 border-[var(--border-strong)] border-t-[var(--text-primary)] animate-spin shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                      Waiting for Zovio sign-in...
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Complete sign-in in your browser — SpendTrace will unlock automatically.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCancelBrowser}
                  className="m-btn-secondary w-full !h-[34px] !text-xs"
                >
                  Cancel browser sign-in
                </button>
              </div>
            )}

            {/* Divider */}
            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-[var(--border-subtle)]" />
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                or Zovio email &amp; password
              </span>
              <div className="flex-1 h-px bg-[var(--border-subtle)]" />
            </div>

            {/* 2. Direct Zovio Email / Username + Password Form */}
            <form onSubmit={handleEmailSubmit} className="space-y-3">
              <div>
                <label className="text-[11.5px] font-medium text-[var(--text-secondary)] block mb-1">
                  Zovio Email or Username
                </label>
                <div className="relative">
                  <Mail
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                  />
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    disabled={anyBusy}
                    placeholder="you@gmail.com or @username"
                    autoComplete="username"
                    className="m-input w-full !h-[42px] !pl-10"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11.5px] font-medium text-[var(--text-secondary)] block mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                  />
                  <input
                    type={showPass ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={anyBusy}
                    placeholder="Enter your Zovio password"
                    autoComplete="current-password"
                    className="m-input w-full !h-[42px] !pl-10 !pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    tabIndex={-1}
                    title={showPass ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={anyBusy}
                className="m-btn-secondary w-full !h-[42px] !rounded-[12px] !font-semibold"
              >
                {emailBusy ? "Signing in with Zovio..." : "Sign in with Zovio Password"}
              </button>
            </form>
          </div>

          {/* 3. Continue Locally + Create Zovio Account */}
          <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
            <button
              type="button"
              disabled={anyBusy}
              onClick={handleSkip}
              className="w-full h-[38px] rounded-[11px] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <HardDrive size={14} />
              <span>
                {localBusy ? "Opening workspace..." : "Continue without account (Local Mode)"}
              </span>
            </button>

            <div className="text-center text-[11px] text-[var(--text-muted)]">
              New to Zovio?{" "}
              <button
                type="button"
                onClick={() => onOpenExternal("https://zovio.up.railway.app")}
                className="font-semibold text-[var(--text-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Create a free Zovio account</span>
                <ExternalLink size={11} />
              </button>
            </div>
          </div>
        </div>
      </motion.div>

      {/* Bottom Footnote */}
      <div className="text-center text-[11px] text-[var(--text-muted)] max-w-[980px] w-full mx-auto">
        Your financial ledger stays stored privately on your device in SQLite WAL &bull; You can
        sign in or switch accounts anytime in Settings
      </div>
    </div>
  );
}
