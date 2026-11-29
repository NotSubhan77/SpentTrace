"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";

/** Official SpendTrace Pulse-Trace SVG Mark */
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
      strokeWidth="2.1"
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
      className="relative rounded-[10px] bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] flex items-center justify-center border border-[var(--border-strong)] shrink-0"
    >
      <SpendTracePulseSvg size={size * 0.6} />
    </div>
  );
}

/**
 * SpendTrace AI Mark — crisp monochrome emblem with a restrained emerald hairline
 * ring that breathes only when actively processing an AI request.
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
      {active && (
        <div
          className="absolute inset-[-2px] rounded-[11px] border border-[var(--accent)] pointer-events-none ai-ring-active"
        />
      )}
      <div
        style={{ width: size * 0.86, height: size * 0.86 }}
        className={`relative rounded-[9px] flex items-center justify-center border transition-colors ${
          active
            ? "bg-[var(--accent)] text-white border-transparent"
            : "bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-strong)]"
        }`}
      >
        <SpendTracePulseSvg size={size * 0.5} />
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
          exit={{ opacity: 0, transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] } }}
          style={{ position: "fixed", inset: 0, zIndex: 100 }}
          className="flex flex-col items-center justify-center material-canvas"
        >
          <div className="flex flex-col items-center">
            <SpendTraceLogo size={48} />
            <h1 className="mt-3 text-[18px] font-semibold tracking-tight text-[var(--text-primary)]">
              SpendTrace
            </h1>
            <div className="mt-3 w-28 h-[2px] rounded-full bg-[var(--border-outer)] overflow-hidden">
              <motion.div
                initial={{ x: "-100%" }}
                animate={{ x: "200%" }}
                transition={{ duration: 0.7, repeat: Infinity, ease: [0.22, 1, 0.36, 1] }}
                className="h-full w-1/2 rounded-full bg-[var(--accent)]"
              />
            </div>
          </div>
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
