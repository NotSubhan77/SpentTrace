"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Delete, Lock, ShieldAlert } from "lucide-react";
import { SpendTraceLogo } from "./BrandLogos";

interface PinLockScreenProps {
  userName?: string;
  onVerify: (pin: string) => Promise<boolean>;
  onUnlocked: () => void;
}

const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 30;
const LOCKOUT_KEY = "spendtrace_pin_lockout_until";
const ATTEMPTS_KEY = "spendtrace_pin_attempts";

export function PinLockScreen({ userName, onVerify, onUnlocked }: PinLockScreenProps) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [shakeSeq, setShakeSeq] = useState(0);
  const [attempts, setAttempts] = useState(() => {
    if (typeof window === "undefined") return 0;
    return Number(localStorage.getItem(ATTEMPTS_KEY) || 0) || 0;
  });
  const [cooldownLeft, setCooldownLeft] = useState(() => {
    if (typeof window === "undefined") return 0;
    const until = Number(localStorage.getItem(LOCKOUT_KEY) || 0);
    return until > Date.now() ? Math.ceil((until - Date.now()) / 1000) : 0;
  });

  // Live cooldown countdown ticker
  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const t = setInterval(() => {
      const until = Number(localStorage.getItem(LOCKOUT_KEY) || 0);
      const rem = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setCooldownLeft(rem);
      if (rem === 0) {
        localStorage.removeItem(LOCKOUT_KEY);
        localStorage.removeItem(ATTEMPTS_KEY);
        setAttempts(0);
        setError(null);
      }
    }, 500);
    return () => clearInterval(t);
  }, [cooldownLeft]);

  const registerFailure = useCallback(() => {
    setShakeSeq((s) => s + 1);
    setAttempts((prev) => {
      const next = prev + 1;
      localStorage.setItem(ATTEMPTS_KEY, String(next));
      if (next >= MAX_ATTEMPTS) {
        const until = Date.now() + LOCKOUT_SECONDS * 1000;
        localStorage.setItem(LOCKOUT_KEY, String(until));
        setCooldownLeft(LOCKOUT_SECONDS);
        setError(`Too many wrong attempts. Locked for ${LOCKOUT_SECONDS}s.`);
      } else {
        setError(`Incorrect PIN (${MAX_ATTEMPTS - next} attempts left).`);
      }
      return next;
    });
    setPin("");
  }, []);

  const attemptUnlock = useCallback(
    async (candidate: string, silentIfShort = false) => {
      if (candidate.length < 4 || checking || cooldownLeft > 0) return;
      setChecking(true);
      try {
        const ok = await onVerify(candidate);
        if (ok) {
          localStorage.removeItem(ATTEMPTS_KEY);
          localStorage.removeItem(LOCKOUT_KEY);
          setAttempts(0);
          setPin("");
          setError(null);
          onUnlocked();
        } else if (!silentIfShort || candidate.length >= 6) {
          registerFailure();
        }
      } finally {
        setChecking(false);
      }
    },
    [checking, cooldownLeft, onVerify, onUnlocked, registerFailure]
  );

  const handleDigit = useCallback(
    (d: string) => {
      if (cooldownLeft > 0 || checking) return;
      setError(null);
      setPin((prev) => {
        if (prev.length >= 6) return prev;
        const next = prev + d;
        // Auto-verify at 4 digits (silent if user actually has a 6-digit PIN) and at 6 digits
        if (next.length === 4) {
          attemptUnlock(next, true);
        } else if (next.length === 6) {
          attemptUnlock(next, false);
        }
        return next;
      });
    },
    [cooldownLeft, checking, attemptUnlock]
  );

  const handleBackspace = useCallback(() => {
    if (cooldownLeft > 0) return;
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }, [cooldownLeft]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (cooldownLeft > 0) return;
      if (e.key >= "0" && e.key <= "9") {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === "Escape") {
        e.preventDefault();
        setPin("");
        setError(null);
      } else if (e.key === "Enter" && pin.length >= 4) {
        e.preventDefault();
        attemptUnlock(pin, false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pin, cooldownLeft, handleDigit, handleBackspace, attemptUnlock]);

  const isLockedOut = cooldownLeft > 0;

  return (
    <div
      style={{ position: "fixed", inset: 0, zIndex: 130 }}
      className="material-canvas flex items-center justify-center p-6 select-none"
    >
      <motion.div
        key={shakeSeq}
        initial={shakeSeq > 0 ? { x: 0 } : { opacity: 0, scale: 0.97, y: 10 }}
        animate={
          shakeSeq > 0
            ? { x: [0, -10, 10, -7, 7, -3, 0] }
            : { opacity: 1, scale: 1, y: 0 }
        }
        transition={
          shakeSeq > 0
            ? { duration: 0.36, ease: "easeInOut" }
            : { duration: 0.24, ease: [0.22, 1, 0.36, 1] }
        }
        className="m-card w-full max-w-[368px] p-7 sm:p-8 flex flex-col items-center text-center gap-5"
      >
        <div className="flex flex-col items-center gap-2.5">
          <SpendTraceLogo size={46} />
          <div className="flex items-center gap-1.5 text-[18px] font-semibold tracking-tight text-[var(--text-primary)]">
            {isLockedOut ? (
              <ShieldAlert size={16} className="text-[var(--red)]" />
            ) : (
              <Lock size={15} className="text-[var(--accent)]" />
            )}
            <span>{isLockedOut ? "Temporarily Locked" : "Vault Locked"}</span>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            {isLockedOut
              ? `Try again in ${cooldownLeft}s`
              : userName
              ? `Enter PIN to unlock ${userName}'s ledger`
              : "Enter your 4–6 digit PIN to unlock"}
          </p>
        </div>

        {/* Fixed-Height PIN Dots */}
        <div className="flex items-center justify-center gap-3 h-7">
          {Array.from({ length: Math.max(4, Math.min(6, Math.max(pin.length, 4))) }).map((_, i) => (
            <span
              key={i}
              className={`w-3 h-3 rounded-full border transition-all duration-150 ${
                i < pin.length
                  ? "bg-[var(--accent)] border-[var(--accent)] scale-110"
                  : "bg-[var(--bg-input)] border-[var(--border-strong)]"
              }`}
            />
          ))}
        </div>

        <div className="min-h-[18px] text-xs font-medium text-[var(--red)] tabular-nums">
          {error || (attempts > 0 && !isLockedOut ? `${MAX_ATTEMPTS - attempts} attempts remaining` : "")}
        </div>

        {/* Tactile Numpad */}
        <div className={`grid grid-cols-3 gap-2.5 w-full max-w-[246px] ${isLockedOut ? "opacity-40 pointer-events-none" : ""}`}>
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <button
              key={d}
              type="button"
              disabled={isLockedOut}
              onClick={() => handleDigit(d)}
              className="h-[48px] rounded-[12px] m-elevated text-[17px] font-semibold tabular-nums text-[var(--text-primary)] hover:border-[var(--border-strong)] active:scale-95 cursor-pointer transition-transform"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            disabled={isLockedOut}
            onClick={() => {
              setPin("");
              setError(null);
            }}
            className="h-[48px] rounded-[12px] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            Clear
          </button>
          <button
            type="button"
            disabled={isLockedOut}
            onClick={() => handleDigit("0")}
            className="h-[48px] rounded-[12px] m-elevated text-[17px] font-semibold tabular-nums text-[var(--text-primary)] hover:border-[var(--border-strong)] active:scale-95 cursor-pointer transition-transform"
          >
            0
          </button>
          <button
            type="button"
            disabled={isLockedOut}
            onClick={handleBackspace}
            title="Backspace"
            className="h-[48px] rounded-[12px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <Delete size={18} />
          </button>
        </div>

        {pin.length >= 4 && !isLockedOut && (
          <button
            type="button"
            disabled={checking}
            onClick={() => attemptUnlock(pin, false)}
            className="m-btn-primary w-full max-w-[246px]"
          >
            {checking ? "Verifying..." : "Unlock Vault"}
          </button>
        )}
      </motion.div>
    </div>
  );
}
