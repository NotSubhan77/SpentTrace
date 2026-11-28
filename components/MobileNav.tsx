"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  ReceiptText,
  Layers,
  TrendingUp,
  BriefcaseBusiness,
  Settings,
} from "lucide-react";
import { TabId } from "@/lib/types";
import { SpendTraceAiLogo } from "./BrandLogos";

interface MobileNavProps {
  tab: TabId;
  onSelectTab: (tab: TabId) => void;
  aiBusy: boolean;
}

const SLIDER_TABS: {
  id: TabId;
  label: string;
  icon?: React.ComponentType<{ size?: number }>;
  isAi?: boolean;
}[] = [
  { id: "dashboard", label: "Home", icon: LayoutDashboard },
  { id: "transactions", label: "Ledger", icon: ReceiptText },
  { id: "collections", label: "Lists", icon: Layers },
  { id: "analytics", label: "Analytics", icon: TrendingUp },
  { id: "hub", label: "Hub", icon: BriefcaseBusiness },
  { id: "ai", label: "AI", isAi: true },
  { id: "settings", label: "Settings", icon: Settings },
];

export const MobileNav = React.memo(function MobileNav({
  tab,
  onSelectTab,
  aiBusy,
}: MobileNavProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  // Auto-hide bottom dock whenever the Android soft keyboard pops up so inputs stay completely clean!
  useEffect(() => {
    if (typeof window === "undefined") return;
    const initialH = window.innerHeight;

    const checkViewport = () => {
      const vv = window.visualViewport;
      if (vv && initialH - vv.height > 140) {
        setKeyboardOpen(true);
        return;
      }
      const activeEl = document.activeElement;
      const isTextFocused =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLSelectElement;
      if (isTextFocused && window.innerHeight < initialH - 120) {
        setKeyboardOpen(true);
      } else if (!isTextFocused) {
        setKeyboardOpen(false);
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      const t = e.target;
      if (
        (t instanceof HTMLInputElement &&
          !["checkbox", "radio", "button", "submit", "file"].includes(t.type)) ||
        t instanceof HTMLTextAreaElement
      ) {
        setKeyboardOpen(true);
      }
    };

    const onFocusOut = () => {
      setTimeout(() => {
        const activeEl = document.activeElement;
        const stillInput =
          (activeEl instanceof HTMLInputElement &&
            !["checkbox", "radio", "button", "submit", "file"].includes(activeEl.type)) ||
          activeEl instanceof HTMLTextAreaElement;
        if (!stillInput) setKeyboardOpen(false);
      }, 80);
    };

    window.addEventListener("focusin", onFocusIn);
    window.addEventListener("focusout", onFocusOut);
    window.visualViewport?.addEventListener("resize", checkViewport);
    return () => {
      window.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("focusout", onFocusOut);
      window.visualViewport?.removeEventListener("resize", checkViewport);
    };
  }, []);

  // Sync keyboard state to body class so <main> collapses bottom dock padding cleanly!
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.body.classList.toggle("kb-open", keyboardOpen);
    }
    return () => {
      if (typeof document !== "undefined") document.body.classList.remove("kb-open");
    };
  }, [keyboardOpen]);

  // Keep active tab smoothly centered in the Liquid Glass slider
  useEffect(() => {
    const btn = itemRefs.current[tab];
    if (btn) {
      btn.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }, [tab]);

  if (keyboardOpen) return null;

  return (
    <nav className="md:hidden glass-bottom-nav px-1.5 py-1.5">
      <div
        ref={scrollRef}
        className="flex items-center gap-1 overflow-x-auto no-scrollbar snap-x scroll-smooth"
      >
        {SLIDER_TABS.map(({ id, label, icon: Icon, isAi }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              ref={(el) => {
                itemRefs.current[id] = el;
              }}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`relative min-w-[66px] flex-1 shrink-0 snap-center py-1.5 px-2 rounded-[22px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer transition-all duration-150 ${
                active
                  ? "bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border-strong)] shadow-inner"
                  : "text-[var(--text-secondary)] border border-transparent hover:text-[var(--text-primary)]"
              }`}
            >
              {isAi ? (
                <SpendTraceAiLogo size={19} active={active || aiBusy} />
              ) : (
                Icon && <Icon size={18} />
              )}
              <span className="whitespace-nowrap">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
});
