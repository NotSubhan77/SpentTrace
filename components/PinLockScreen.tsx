"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Delete, Lock } from "lucide-react";
import { SpendTraceLogo } from "./BrandLogos";

interface PinLockScreenProps {
  userName?: string;
  onVerify: (pin: string) => Promise<boolean>;
  onUnlocked: () => void;
}

export function PinLockScreen({ userName, onVerify, onUnlocked }: PinLockScreenProps) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const attemptUnlock = useCallback(
    async (candidate: string) => {
      if (candidate.length < 4 || checking) return;
      setChecking(true);
      try {
        const ok = await onVerify(candidate);
        if (ok) {
          setPin("");
          setError(null);
          onUnlocked();
        } else if (candidate.length >= 6) {
          setError("Incorrect PIN. Try again.");
          setPin("");
        } else {
          // Wait for explicit Enter or 6 digits if 4-5 didn't match, unless user clicked Unlock
          setError("Incorrect PIN.");
        }
      } finally {
        setChecking(false);
      }
    },
    [checking, onVerify, onUnlocked]
  );

  const handleDigit = useCallback(
    (d: string) => {
      setError(null);
      setPin((prev) => {
        if (prev.length >= 6) return prev;
        const next = prev + d;
        // Auto-check smoothly at 4 and 6 digits
        if (next.length === 4 || next.length === 6) {
          onVerify(next).then((ok) => {
            if (ok) {
              setPin("");
              setError(null);
              onUnlocked();
            } else if (next.length === 6) {
              setError("Incorrect PIN. Try again.");
              setPin("");
            }
          });
        }
        return next;
      });
    },
    [onVerify, onUnlocked]
  );

  const handleBackspace = useCallback(() => {
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= "0" && e.key <= "9") {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === "Enter" && pin.length >= 4) {
        e.preventDefault();
        attemptUnlock(pin);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pin, handleDigit, handleBackspace, attemptUnlock]);

  return (
    <div
      style={{ position: "fixed", inset: 0, zIndex: 130 }}
      className="material-canvas flex items-center justify-center p-6 select-none"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16, ease: "easeOut" }}
        className="m-card w-full max-w-[360px] p-8 flex flex-col items-center text-center gap-5"
      >
        <div className="flex flex-col items-center gap-2.5">
          <SpendTraceLogo size={48} />
          <div className="flex items-center gap-1.5 text-[18px] font-bold text-[var(--text-primary)]">
            <Lock size={16} className="text-[var(--accent)]" />
            <span>SpendTrace Locked</span>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            {userName ? `Enter PIN to unlock ${userName}'s vault` : "Enter your 4–6 digit PIN to unlock"}
          </p>
        </div>

        {/* PIN Dots */}
        <div className="flex items-center justify-center gap-3 h-7">
          {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
            <span
              key={i}
              className={`w-3.5 h-3.5 rounded-full border transition-all ${
                i < pin.length
                  ? "bg-[var(--accent)] border-[var(--accent)] scale-110"
                  : "bg-[var(--bg-input)] border-[var(--border-strong)]"
              }`}
            />
          ))}
        </div>

        {error && <div className="text-xs font-semibold text-[var(--red)]">{error}</div>}

        {/* Tactile Glass Numpad */}
        <div className="grid grid-cols-3 gap-2.5 w-full max-w-[240px]">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDigit(d)}
              className="h-[46px] rounded-[13px] m-elevated text-[17px] font-bold text-[var(--text-primary)] hover:border-[var(--border-strong)] active:scale-95 cursor-pointer transition-all"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setPin("");
              setError(null);
            }}
            className="h-[46px] rounded-[13px] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => handleDigit("0")}
            className="h-[46px] rounded-[13px] m-elevated text-[17px] font-bold text-[var(--text-primary)] hover:border-[var(--border-strong)] active:scale-95 cursor-pointer transition-all"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            title="Backspace"
            className="h-[46px] rounded-[13px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <Delete size={18} />
          </button>
        </div>

        {pin.length >= 4 && (
          <button
            type="button"
            disabled={checking}
            onClick={() => attemptUnlock(pin)}
            className="m-btn-primary w-full max-w-[240px]"
          >
            Unlock Vault
          </button>
        )}
      </motion.div>
    </div>
  );
}
