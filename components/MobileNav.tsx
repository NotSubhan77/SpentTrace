"use client";

import React, { useEffect, useRef } from "react";
import { motion } from "framer-motion";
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

  // Keep active tab smoothly centered in the bottom navigation slider
  useEffect(() => {
    const btn = itemRefs.current[tab];
    if (btn) {
      btn.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }, [tab]);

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
              className={`relative min-w-[66px] flex-1 shrink-0 snap-center py-1.5 px-2 rounded-[20px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer transition-colors duration-150 ${
                active
                  ? "text-[var(--accent)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {active && (
                <motion.div
                  layoutId="mobileNavActivePill"
                  transition={{ type: "spring", stiffness: 520, damping: 40 }}
                  className="absolute inset-0 rounded-[20px] bg-[var(--accent-soft)] border border-[var(--accent)]/25"
                />
              )}
              <span className="relative z-10 flex items-center justify-center">
                {isAi ? (
                  <SpendTraceAiLogo size={19} active={active || aiBusy} />
                ) : (
                  Icon && <Icon size={18} />
                )}
              </span>
              <span className="relative z-10 whitespace-nowrap">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
});
