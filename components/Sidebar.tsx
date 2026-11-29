"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  ReceiptText,
  Layers,
  TrendingUp,
  BriefcaseBusiness,
  Settings,
  Plus,
  LogIn,
  Smartphone,
} from "lucide-react";
import {
  Collection,
  CollectionItem,
  MonthKey,
  MONTHS_SHORT,
  TabId,
  Cents,
  AuthUser,
  LinkedPhoneInfo,
  formatMoney,
} from "@/lib/types";
import { SpendTraceAiLogo, SpendTraceLogo } from "./BrandLogos";

interface SidebarProps {
  tab: TabId;
  onSelectTab: (tab: TabId) => void;
  collections: Collection[];
  collectionItems: CollectionItem[];
  activeCollectionId: string | null;
  onSelectCollection: (id: string) => void;
  onNewCollection: () => void;
  activeMonth: MonthKey;
  monthRemaining: Cents;
  currency: string;
  privacy: boolean;
  aiBusy: boolean;
  appVersion: string;
  authUser: AuthUser | null;
  isDesktop?: boolean;
  linkedPhone?: LinkedPhoneInfo | null;
  onOpenLogin: () => void;
}

const NAV_ITEMS: { id: TabId; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "transactions", label: "Transactions", icon: ReceiptText },
  { id: "collections", label: "Collections", icon: Layers },
  { id: "analytics", label: "Analytics", icon: TrendingUp },
  { id: "hub", label: "Finance Hub", icon: BriefcaseBusiness },
];

export const Sidebar = React.memo(function Sidebar({
  tab,
  onSelectTab,
  collections,
  collectionItems,
  activeCollectionId,
  onSelectCollection,
  onNewCollection,
  activeMonth,
  monthRemaining,
  currency,
  privacy,
  aiBusy,
  appVersion,
  authUser,
  isDesktop = false,
  linkedPhone = null,
  onOpenLogin,
}: SidebarProps) {
  return (
    <aside className="relative hidden md:flex w-[244px] shrink-0 h-[calc(100%-20px)] my-2.5 ml-2.5 rounded-[22px] flex-col glass-sidebar px-3.5 py-4 select-none">
      {/* 1. Brand Header */}
      <div className="flex items-center gap-2.5 px-1.5 mb-5 shrink-0">
        <SpendTraceLogo size={34} />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[16px] font-bold tracking-tight text-[var(--text-primary)] leading-tight">
              SpendTrace
            </span>
            <span className="px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
              v{appVersion}
            </span>
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">Universal Finance</div>
        </div>
      </div>

      {/* 2. Primary Navigation */}
      <nav className="space-y-1 shrink-0">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`relative w-full h-[38px] px-3 rounded-[10px] flex items-center gap-3 text-[13.5px] font-medium cursor-pointer transition-colors ${
                active
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              {active && (
                <motion.div
                  layoutId="sidebarActivePill"
                  transition={{ type: "spring", stiffness: 520, damping: 40 }}
                  className="absolute inset-0 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent)]/25"
                />
              )}
              <span
                className={`relative z-10 ${
                  active ? "text-[var(--accent)]" : "text-[var(--text-muted)]"
                }`}
              >
                <Icon size={17} />
              </span>
              <span className="relative z-10">{label}</span>
            </button>
          );
        })}

        {/* Glowing SpendTrace AI Nav Item (Official Company Logo!) */}
        <button
          type="button"
          onClick={() => onSelectTab("ai")}
          className={`relative w-full h-[40px] px-2.5 rounded-[10px] flex items-center gap-2.5 text-[13.5px] font-medium cursor-pointer transition-colors ${
            tab === "ai"
              ? "text-[var(--text-primary)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          }`}
        >
          {tab === "ai" && (
            <motion.div
              layoutId="sidebarActivePill"
              transition={{ type: "spring", stiffness: 520, damping: 40 }}
              className="absolute inset-0 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent)]/25"
            />
          )}
          <span className="relative z-10">
            <SpendTraceAiLogo size={24} active={tab === "ai" || aiBusy} />
          </span>
          <span className="relative z-10 font-semibold">SpendTrace AI</span>
        </button>
      </nav>

      {/* 3. Collections Section */}
      <div className="mt-5 flex-1 min-h-0 flex flex-col">
        <div className="flex items-center justify-between px-2 mb-1.5 shrink-0">
          <span className="text-[11.5px] font-medium text-[var(--text-muted)]">
            Collections
          </span>
          <button
            type="button"
            onClick={onNewCollection}
            title="New collection"
            className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
          >
            <Plus size={14} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-0.5 pr-0.5">
          {collections.map((col) => {
            const count = collectionItems.filter((i) => i.collection_id === col.id).length;
            const selected = tab === "collections" && activeCollectionId === col.id;
            return (
              <button
                key={col.id}
                type="button"
                onClick={() => onSelectCollection(col.id)}
                className={`w-full h-[33px] px-2.5 rounded-[9px] flex items-center justify-between text-[13px] cursor-pointer transition-colors ${
                  selected
                    ? "bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0 border border-[var(--border-strong)]"
                    style={{ backgroundColor: col.color }}
                  />
                  <span className="truncate">{col.name}</span>
                </span>
                <span className="text-[11px] text-[var(--text-muted)] ml-2 shrink-0">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Pinned Bottom Footer — Account chip, Amount card, and Settings directly below */}
      <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-2 shrink-0">
        {authUser ? (
          <button
            type="button"
            onClick={() => onSelectTab("settings")}
            title={`Signed in as ${authUser.email}`}
            className="w-full px-2.5 py-2 rounded-[12px] bg-[var(--bg-elevated)] border border-[var(--border-outer)] hover:border-[var(--border-strong)] flex items-center gap-2.5 text-left cursor-pointer transition-colors"
          >
            <span className="w-7 h-7 rounded-full bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] text-[11px] font-bold flex items-center justify-center shrink-0 overflow-hidden">
              {authUser.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={authUser.avatar}
                  alt={authUser.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                (authUser.name || "S").charAt(0).toUpperCase()
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-semibold text-[var(--text-primary)] truncate leading-tight">
                {authUser.name}
              </div>
              <div className="text-[10px] text-[var(--text-muted)] truncate">
                {authUser.email}
              </div>
            </div>
          </button>
        ) : isDesktop ? (
          <button
            type="button"
            onClick={() => onSelectTab("settings")}
            title={linkedPhone ? `Linked to ${linkedPhone.name}` : "Linked Device"}
            className="w-full px-2.5 py-2 rounded-[12px] bg-[var(--bg-elevated)] border border-[var(--border-outer)] hover:border-[var(--border-strong)] flex items-center gap-2.5 text-left cursor-pointer transition-colors"
          >
            <span className="w-7 h-7 rounded-full bg-[var(--green-soft)] text-[var(--green)] flex items-center justify-center shrink-0">
              <Smartphone size={14} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-semibold text-[var(--text-primary)] truncate leading-tight">
                {linkedPhone?.name || "Android Phone"}
              </div>
              <div className="text-[10px] text-[var(--green)] font-medium truncate">
                QR Linked • Wi-Fi Ready
              </div>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenLogin}
            className="w-full h-[34px] px-3 rounded-[11px] bg-[var(--bg-elevated)] border border-[var(--border-outer)] hover:border-[var(--border-strong)] flex items-center justify-between text-[12px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-2">
              <LogIn size={13} />
              <span>Sign in with Google</span>
            </span>
          </button>
        )}

        <div className="w-full px-3.5 py-2.5 rounded-[13px] m-elevated">
          <div className="text-[10.5px] text-[var(--text-muted)]">
            {MONTHS_SHORT[activeMonth.month - 1]} Left
          </div>
          <div
            className={`text-[16px] font-bold truncate mt-0.5 ${
              monthRemaining >= 0 ? "text-[var(--text-primary)]" : "text-[var(--red)]"
            }`}
          >
            {formatMoney(monthRemaining, currency, privacy)}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onSelectTab("settings")}
          title="Open Settings"
          className={`w-full h-[38px] px-3 rounded-[12px] flex items-center justify-between text-[13px] font-semibold border cursor-pointer transition-all ${
            tab === "settings"
              ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)] shadow-sm"
              : "bg-[var(--bg-elevated)] border-[var(--border-outer)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Settings size={15} />
            <span>Settings</span>
          </span>
          <span className="text-[10.5px] opacity-65">v{appVersion}</span>
        </button>
      </div>
    </aside>
  );
});
