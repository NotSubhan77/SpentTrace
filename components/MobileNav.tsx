"use client";

import React, { useState } from "react";
import {
  LayoutDashboard,
  ReceiptText,
  Layers,
  TrendingUp,
  BriefcaseBusiness,
  Settings,
  Menu,
  X,
  ScanLine,
  Lock,
  Plus,
  QrCode,
} from "lucide-react";
import { Collection, TabId } from "@/lib/types";
import { SpendTraceAiLogo } from "./BrandLogos";

interface MobileNavProps {
  tab: TabId;
  onSelectTab: (tab: TabId) => void;
  collections: Collection[];
  onSelectCollection: (id: string) => void;
  onNewCollection: () => void;
  onOpenReceiptScanner: () => void;
  onOpenQrScanner: () => void;
  pinEnabled: boolean;
  onLockNow: () => void;
  aiBusy: boolean;
}

export const MobileNav = React.memo(function MobileNav({
  tab,
  onSelectTab,
  collections,
  onSelectCollection,
  onNewCollection,
  onOpenReceiptScanner,
  onOpenQrScanner,
  pinEnabled,
  onLockNow,
  aiBusy,
}: MobileNavProps) {
  const [moreOpen, setMoreOpen] = useState(false);

  const isMoreActive = tab === "analytics" || tab === "hub" || tab === "settings";

  const go = (next: TabId) => {
    setMoreOpen(false);
    onSelectTab(next);
  };

  return (
    <>
      {/* Slide-Up More Sheet on Mobile */}
      {moreOpen && (
        <div
          className="md:hidden fixed inset-0 z-[85] bg-black/60 backdrop-blur-sm flex items-end"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMoreOpen(false);
          }}
        >
          <div className="w-full glass-popover !rounded-b-none !rounded-t-[26px] p-5 pb-[max(24px,env(safe-area-inset-bottom))] space-y-4 max-h-[82vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-bold text-[var(--text-primary)]">
                SpendTrace Menu
              </span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="m-icon-btn !w-8 !h-8"
              >
                <X size={16} />
              </button>
            </div>

            {/* Primary Secondary Views */}
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => go("analytics")}
                className={`p-3 rounded-[14px] border flex flex-col items-center gap-1.5 text-xs font-semibold cursor-pointer ${
                  tab === "analytics"
                    ? "bg-[var(--accent-soft)] border-[var(--border-strong)] text-[var(--text-primary)]"
                    : "bg-[var(--bg-elevated)] border-[var(--border-outer)] text-[var(--text-secondary)]"
                }`}
              >
                <TrendingUp size={18} className="text-[var(--accent)]" />
                <span>Analytics</span>
              </button>

              <button
                type="button"
                onClick={() => go("hub")}
                className={`p-3 rounded-[14px] border flex flex-col items-center gap-1.5 text-xs font-semibold cursor-pointer ${
                  tab === "hub"
                    ? "bg-[var(--accent-soft)] border-[var(--border-strong)] text-[var(--text-primary)]"
                    : "bg-[var(--bg-elevated)] border-[var(--border-outer)] text-[var(--text-secondary)]"
                }`}
              >
                <BriefcaseBusiness size={18} className="text-[var(--accent)]" />
                <span>Finance Hub</span>
              </button>

              <button
                type="button"
                onClick={() => go("settings")}
                className={`p-3 rounded-[14px] border flex flex-col items-center gap-1.5 text-xs font-semibold cursor-pointer ${
                  tab === "settings"
                    ? "bg-[var(--accent-soft)] border-[var(--border-strong)] text-[var(--text-primary)]"
                    : "bg-[var(--bg-elevated)] border-[var(--border-outer)] text-[var(--text-secondary)]"
                }`}
              >
                <Settings size={18} className="text-[var(--accent)]" />
                <span>Settings</span>
              </button>
            </div>

            {/* Quick Tools */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenReceiptScanner();
                }}
                className="m-btn-secondary w-full !h-[42px]"
              >
                <ScanLine size={15} className="text-[var(--accent)]" />
                <span>Scan Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenQrScanner();
                }}
                className="m-btn-primary w-full !h-[42px]"
              >
                <QrCode size={15} />
                <span>Link Windows PC</span>
              </button>
              {pinEnabled ? (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onLockNow();
                  }}
                  className="m-btn-secondary w-full !h-[40px] col-span-2"
                >
                  <Lock size={15} className="text-[var(--accent)]" />
                  <span>Lock App</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onNewCollection();
                  }}
                  className="m-btn-secondary w-full !h-[40px] col-span-2"
                >
                  <Plus size={15} className="text-[var(--accent)]" />
                  <span>New Collection</span>
                </button>
              )}
            </div>

            {/* Collections Quick Switcher */}
            {collections.length > 0 && (
              <div className="space-y-2">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Collections
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {collections.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onSelectCollection(c.id);
                      }}
                      className="h-[34px] px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-outer)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: c.color }}
                      />
                      <span>{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating Liquid Glass Capsule Bottom Dock (Mobile Only) */}
      <nav className="md:hidden glass-bottom-nav px-1.5 py-1.5 flex items-center justify-around gap-0.5">
        {(
          [
            { id: "dashboard" as TabId, label: "Home", icon: LayoutDashboard },
            { id: "transactions" as TabId, label: "Ledger", icon: ReceiptText },
            { id: "collections" as TabId, label: "Lists", icon: Layers },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => go(id)}
              className={`relative flex-1 py-1.5 rounded-[22px] flex flex-col items-center gap-0.5 text-[10px] font-semibold cursor-pointer transition-all duration-150 ${
                active
                  ? "bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border-strong)] shadow-inner"
                  : "text-[var(--text-secondary)] border border-transparent hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => go("ai")}
          className={`relative flex-1 py-1.5 rounded-[22px] flex flex-col items-center gap-0.5 text-[10px] font-semibold cursor-pointer transition-all duration-150 ${
            tab === "ai"
              ? "bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border-strong)] shadow-inner"
              : "text-[var(--text-secondary)] border border-transparent hover:text-[var(--text-primary)]"
          }`}
        >
          <SpendTraceAiLogo size={19} active={tab === "ai" || aiBusy} />
          <span>AI</span>
        </button>

        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          className={`relative flex-1 py-1.5 rounded-[22px] flex flex-col items-center gap-0.5 text-[10px] font-semibold cursor-pointer transition-all duration-150 ${
            isMoreActive || moreOpen
              ? "bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border-strong)] shadow-inner"
              : "text-[var(--text-secondary)] border border-transparent hover:text-[var(--text-primary)]"
          }`}
        >
          <Menu size={18} />
          <span>More</span>
        </button>
      </nav>
    </>
  );
});
