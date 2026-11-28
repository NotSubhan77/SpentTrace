"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Moon, Sun, X } from "lucide-react";
import { AppTheme } from "@/lib/types";
import { SpendTraceLogo } from "./BrandLogos";

interface LoginViewProps {
  theme: AppTheme;
  appVersion: string;
  onToggleTheme: () => Promise<void>;
  onZovioBrowserLogin: () => Promise<void>;
  onZovioCancelBrowser: () => Promise<void>;
}

/** Crisp Zovio Z Emblem */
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
        strokeWidth="2.1"
      />
      <path
        d="M7.5 8H16.5L7.5 16H16.5"
        stroke="currentColor"
        strokeWidth="2.3"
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
}: LoginViewProps) {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSignIn = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await onZovioBrowserLogin();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.toLowerCase().includes("cancelled")) {
        setErrorMsg(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    await onZovioCancelBrowser();
    setBusy(false);
  };

  return (
    <div className="relative z-10 w-full h-full flex flex-col items-center justify-center p-6 select-none">
      {/* Top-Right Theme Toggle */}
      <button
        type="button"
        onClick={onToggleTheme}
        title="Switch Ocean Glass / Glacier Mint Glass theme"
        className="fixed top-5 right-5 m-icon-btn !w-[40px] !h-[40px] !rounded-full glass-pill"
      >
        {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
      </button>

      {/* Ultra-Clean Centered Sign in with Zovio Liquid Glass Card */}
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        className="m-card w-full max-w-[400px] p-9 flex flex-col items-center text-center gap-6"
      >
        <div className="flex flex-col items-center gap-3">
          <SpendTraceLogo size={58} />
          <div className="space-y-1">
            <div className="flex items-center justify-center gap-2">
              <h1 className="text-[24px] font-extrabold tracking-tight text-[var(--text-primary)]">
                SpendTrace
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--accent-soft)] border border-[var(--border-strong)] text-[var(--accent)]">
                v{appVersion}
              </span>
            </div>
            <p className="text-[13px] text-[var(--text-muted)]">
              Sign in with your Zovio account to continue
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--red-soft)] border border-[var(--red)]/40 text-xs font-medium text-[var(--red)] flex items-start justify-between gap-2 text-left">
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

        {!busy ? (
          <button
            type="button"
            onClick={handleSignIn}
            className="m-btn-primary w-full !h-[48px] !rounded-[14px] !text-[14.5px] !font-bold justify-between px-5"
          >
            <span className="flex items-center gap-2.5">
              <ZovioMark size={20} />
              <span>Sign in with Zovio</span>
            </span>
            <ArrowRight size={17} />
          </button>
        ) : (
          <div className="w-full m-elevated p-4 space-y-3 text-left">
            <div className="flex items-center gap-3">
              <span className="w-4 h-4 rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)] animate-spin shrink-0" />
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                  Signing in with Zovio...
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Finish in your browser to return straight to SpendTrace.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCancel}
              className="m-btn-secondary w-full !h-[34px] !text-xs"
            >
              Cancel
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
}
