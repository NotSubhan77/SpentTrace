"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export interface GlassSelectOption {
  value: string;
  label: string;
  dotColor?: string;
  sublabel?: string;
}

interface GlassSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: GlassSelectOption[];
  placeholder?: string;
  className?: string;
  title?: string;
  disabled?: boolean;
  align?: "left" | "right";
}

export function GlassSelect({
  value,
  onChange,
  options,
  placeholder = "Select...",
  className = "",
  title,
  disabled = false,
  align = "left",
}: GlassSelectProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
    maxHeight: number;
  }>({ top: 0, left: 0, width: 180, openUp: false, maxHeight: 240 });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const selected = options.find((o) => o.value === value) || null;

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const estHeight = Math.min(256, Math.max(52, options.length * 40 + 12));
    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < Math.min(estHeight, 180) && spaceAbove > spaceBelow;
    const width = Math.min(vw - 20, Math.max(rect.width, 160));
    let left = align === "right" ? rect.right - width : rect.left;
    if (left + width > vw - 10) left = vw - width - 10;
    if (left < 10) left = 10;
    const maxHeight = Math.max(120, Math.min(264, (openUp ? spaceAbove : spaceBelow) - 8));
    const top = openUp ? rect.top - 6 : rect.bottom + 6;
    setCoords({ top, left, width, openUp, maxHeight });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown, { passive: true });
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title={title}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`m-input flex items-center justify-between gap-2 text-left cursor-pointer select-none disabled:opacity-50 disabled:cursor-not-allowed ${
          open ? "!border-[var(--accent)] ring-2 ring-[var(--accent)]/20" : ""
        } ${className}`}
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          {selected?.dotColor && (
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/20"
              style={{ backgroundColor: selected.dotColor }}
            />
          )}
          <span
            className={`truncate ${
              selected ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"
            }`}
          >
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown
          size={14}
          className={`shrink-0 text-[var(--text-muted)] transition-transform duration-150 ${
            open ? "rotate-180 text-[var(--accent)]" : ""
          }`}
        />
      </button>

      {open &&
        mounted &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{
              position: "fixed",
              left: coords.left,
              width: coords.width,
              top: coords.top,
              transform: coords.openUp ? "translateY(-100%)" : "none",
              maxHeight: coords.maxHeight,
              zIndex: 9999,
            }}
            className="rounded-[14px] p-1.5 overflow-y-auto bg-[var(--bg-card)]/96 backdrop-blur-2xl border border-[var(--border-strong)] shadow-[0_18px_48px_rgba(0,0,0,0.45)]"
          >
            {options.length === 0 ? (
              <div className="px-3 py-2.5 text-xs text-[var(--text-muted)] text-center">
                No options
              </div>
            ) : (
              options.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full min-h-[36px] px-2.5 py-2 rounded-[10px] text-left text-[12.5px] font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0 flex-1">
                      {opt.dotColor && (
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/20"
                          style={{ backgroundColor: opt.dotColor }}
                        />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{opt.label}</span>
                        {opt.sublabel && (
                          <span className="block text-[10.5px] text-[var(--text-muted)] truncate">
                            {opt.sublabel}
                          </span>
                        )}
                      </span>
                    </span>
                    {isSelected && (
                      <Check size={14} className="shrink-0 text-[var(--accent)]" />
                    )}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </>
  );
}
