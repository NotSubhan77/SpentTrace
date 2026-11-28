"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";

/** Official SpendTrace Company Pulse-Trace SVG Mark */
export function SpendTracePulseSvg({
  size = 20,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M3 14h4l3-7 4 10 3-6h2" />
      <circle cx="20" cy="11" r="1.65" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function SpendTraceLogo({ size = 34 }: { size?: number }) {
  return (
    <div
      style={{ width: size, height: size }}
      className="relative rounded-[10px] bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] flex items-center justify-center shadow-sm border border-[var(--border-strong)] shrink-0"
    >
      <SpendTracePulseSvg size={size * 0.62} />
    </div>
  );
}

/**
 * SpendTrace AI Logo — uses the official SpendTrace Company Logo
 * wrapped in a smooth breathing monochrome glow aura!
 */
export function SpendTraceAiLogo({
  size = 38,
  active = false,
}: {
  size?: number;
  active?: boolean;
}) {
  return (
    <div
      style={{ width: size, height: size }}
      className="relative flex items-center justify-center shrink-0"
    >
      <div
        className={`absolute inset-[-6px] rounded-full blur-md pointer-events-none ${
          active ? "ai-glow-aura-fast" : "ai-glow-aura"
        }`}
        style={{
          background:
            "radial-gradient(circle, var(--ai-glow-1) 0%, var(--ai-glow-2) 55%, transparent 78%)",
        }}
      />
      <div
        style={{ width: size * 0.84, height: size * 0.84 }}
        className="relative rounded-[10px] bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] flex items-center justify-center border border-[var(--border-strong)] shadow-sm"
      >
        <SpendTracePulseSvg size={size * 0.52} />
      </div>
    </div>
  );
}

export function StartupSplash({ visible }: { visible: boolean }) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.32, ease: "easeOut" } }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center material-canvas"
        >
          <motion.div
            initial={{ scale: 0.88, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.34, ease: "easeOut" }}
            className="flex flex-col items-center"
          >
            <div className="relative">
              <div
                className="absolute inset-[-28px] rounded-full blur-2xl ai-glow-aura"
                style={{
                  background:
                    "radial-gradient(circle, var(--ai-glow-1) 0%, transparent 72%)",
                }}
              />
              <SpendTraceLogo size={64} />
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              SpendTrace
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Universal Personal &amp; Business Finance
            </p>
            <div className="mt-6 w-44 h-1 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
              <motion.div
                initial={{ x: "-100%" }}
                animate={{ x: "0%" }}
                transition={{ duration: 0.72, ease: "easeInOut" }}
                className="h-full w-full rounded-full bg-[var(--accent)]"
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function FormattedMarkdown({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-[13.5px] leading-relaxed text-[var(--text-primary)]">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        const isBullet = trimmed.startsWith("* ") || trimmed.startsWith("- ");
        const content = isBullet ? trimmed.slice(2) : trimmed;
        const parts = content.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
        const rendered = parts.map((p, j) => {
          if (p.startsWith("**") && p.endsWith("**")) {
            return (
              <strong key={j} className="font-semibold text-[var(--text-primary)]">
                {p.slice(2, -2)}
              </strong>
            );
          }
          if (p.startsWith("*") && p.endsWith("*")) {
            return (
              <em key={j} className="italic text-[var(--text-secondary)]">
                {p.slice(1, -1)}
              </em>
            );
          }
          return <React.Fragment key={j}>{p}</React.Fragment>;
        });

        if (isBullet) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" />
              <span className="flex-1">{rendered}</span>
            </div>
          );
        }
        return <p key={i}>{rendered}</p>;
      })}
    </div>
  );
}
