"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Moon, Sun, X } from "lucide-react";
import { AppTheme } from "@/lib/types";
import { SpendTraceLogo } from "./BrandLogos";
import BlurText from "./react-bits/BlurText";

interface LoginViewProps {
  theme: AppTheme;
  appVersion: string;
  onToggleTheme: () => Promise<void>;
  onGoogleLogin: () => Promise<void>;
  onCancelLogin: () => Promise<void>;
}

/** Official 4-color Google G Emblem */
function GoogleMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
      />
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
      />
      <path
        fill="#FBBC05"
        d="M5.3 14.8c-.2-.8-.4-1.6-.4-2.5s.2-1.7.4-2.5L1.6 7C.6 9 0 11.2 0 13.5s.6 4.5 1.6 6.5l3.7-2.9z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 21.4 7.4 24 12 24z"
      />
    </svg>
  );
}

export function LoginView({
  theme,
  appVersion,
  onToggleTheme,
  onGoogleLogin,
  onCancelLogin,
}: LoginViewProps) {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSignIn = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await onGoogleLogin();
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
    await onCancelLogin();
    setBusy(false);
  };

  return (
    <div className="relative z-10 w-full h-full flex flex-col items-center justify-center p-6 select-none">
      {/* Top-Right Theme Toggle */}
      <button
        type="button"
        onClick={onToggleTheme}
        title="Switch dark or light theme"
        className="fixed top-5 right-5 m-icon-btn !w-[40px] !h-[40px] !rounded-full glass-pill"
      >
        {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
      </button>

      {/* Clean Architectural Google Sign-In Card */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
        className="m-card w-full max-w-[392px] p-7 sm:p-9 flex flex-col items-center text-center gap-6"
      >
        <div className="flex flex-col items-center gap-3.5">
          <SpendTraceLogo size={52} />
          <div className="space-y-1.5">
            <div className="flex items-center justify-center gap-2">
              <BlurText
                text="SpendTrace"
                trigger="load"
                animateBy="letters"
                direction="bottom"
                delay={28}
                stepDuration={0.24}
                blur={5}
                distance={8}
                className="text-[22px] font-semibold tracking-tight text-[var(--text-primary)]"
              />
              <span className="px-2 py-0.5 rounded-md text-[10.5px] font-mono-code bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                v{appVersion}
              </span>
            </div>
            <p className="text-[13px] text-[var(--text-secondary)] max-w-[28ch] mx-auto">
              Sign in with Google to open your offline ledger and Drive backup
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--red-soft)] border border-[var(--red)]/35 text-xs font-medium text-[var(--red)] flex items-start justify-between gap-2 text-left">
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
            className="m-btn-primary w-full !h-[46px] !rounded-[12px] !text-[14px] !font-medium justify-between px-4"
          >
            <span className="flex items-center gap-3">
              <span className="w-7 h-7 rounded-full bg-white flex items-center justify-center shrink-0">
                <GoogleMark size={16} />
              </span>
              <span>Continue with Google</span>
            </span>
            <ArrowRight size={16} />
          </button>
        ) : (
          <div className="w-full m-elevated p-4 space-y-3 text-left">
            <div className="flex items-center gap-3">
              <span className="w-4 h-4 rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)] animate-spin shrink-0" />
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-[var(--text-primary)]">
                  Waiting for Google Sign-In
                </div>
                <div className="text-[11.5px] text-[var(--text-muted)]">
                  Finish signing in inside your browser to open SpendTrace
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
