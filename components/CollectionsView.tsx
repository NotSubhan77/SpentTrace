"use client";

import React, { useState, useMemo, useEffect } from "react";
import { GlassSelect } from "./GlassSelect";
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  ShoppingBag,
  Undo2,
} from "lucide-react";
import {
  AppStatePayload,
  Collection,
  CollectionItem,
  MonthKey,
  MONTHS_SHORT,
  currentMonthKey,
  daysInMonth,
  formatMoney,
  monthAsYm,
  parseMoneyInput,
  todayIntDate,
} from "@/lib/types";
import { SpendTracePulseSvg } from "./BrandLogos";

interface CollectionsViewProps {
  state: AppStatePayload;
  activeMonth: MonthKey;
  activeCollectionId: string | null;
  onSelectCollection: (id: string) => void;
  onNewCollection: () => void;
  onEditCollection: (c: Collection) => void;
  onDeleteCollection: (id: string) => Promise<void>;
  onEditAllowance: (c: Collection, current: number) => void;
  onAddItem: (item: CollectionItem) => Promise<void>;
  onEditItem: (item: CollectionItem) => void;
  onDeleteItem: (id: string) => Promise<void>;
  onBuyItem: (item: CollectionItem, col: Collection) => Promise<void>;
  onUndoBuy: (item: CollectionItem) => Promise<void>;
  onAiRefreshStatuses: (col: Collection) => Promise<void>;
}

export const CollectionsView = React.memo(function CollectionsView({
  state,
  activeMonth,
  activeCollectionId,
  onSelectCollection,
  onNewCollection,
  onEditCollection,
  onDeleteCollection,
  onEditAllowance,
  onAddItem,
  onEditItem,
  onDeleteItem,
  onBuyItem,
  onUndoBuy,
  onAiRefreshStatuses,
}: CollectionsViewProps) {
  const [filter, setFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [priceStr, setPriceStr] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [selectedStatus, setSelectedStatus] = useState<string>("Wishlist");
  const [aiStatusBusy, setAiStatusBusy] = useState(false);

  const activeCol =
    state.collections.find((c) => c.id === activeCollectionId) ??
    state.collections[0] ??
    null;

  const statusOptions = useMemo(() => {
    const raw =
      activeCol?.status_options && activeCol.status_options.length > 0
        ? activeCol.status_options
        : ["Wishlist", "Owned", "Purchased", "Gifted", "Refunded"];
    return raw;
  }, [activeCol]);

  useEffect(() => {
    if (statusOptions.length > 0 && !statusOptions.includes(selectedStatus)) {
      setSelectedStatus(statusOptions[0]);
    }
  }, [statusOptions, selectedStatus]);

  const ym = monthAsYm(activeMonth);

  const stats = useMemo(() => {
    if (!activeCol) return null;
    const items = state.collection_items.filter((i) => i.collection_id === activeCol.id);
    const allowance =
      state.collection_month_budgets[`${activeCol.id}|${ym}`] ??
      activeCol.default_monthly_budget;
    const boughtThisMonth = items.filter(
      (i) => i.status === "Purchased" && i.purchased_month === ym
    );
    const spentThisMonth = boughtThisMonth.reduce((a, i) => a + i.price, 0);
    const remaining = allowance - spentThisMonth;
    const ownedLike = items.filter(
      (i) => !["wishlist", "planned", "to procure", "to restock", "to order", "requisition", "refunded", "returned"].includes(i.status.toLowerCase())
    );
    const libraryVal = ownedLike.reduce((a, i) => a + i.price, 0);
    const wishlistStatus = (statusOptions[0] || "Wishlist").toLowerCase();
    const wishlistItems = items.filter((i) => i.status.toLowerCase() === wishlistStatus);
    const pct =
      allowance > 0 ? Math.min(100, Math.round((spentThisMonth / allowance) * 100)) : 0;

    return {
      items,
      allowance,
      boughtCount: boughtThisMonth.length,
      spentThisMonth,
      remaining,
      libraryCount: ownedLike.length,
      libraryVal,
      wishlistCount: wishlistItems.length,
      pct,
    };
  }, [activeCol, state.collection_items, state.collection_month_budgets, ym, statusOptions]);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCol || !name.trim()) return;
    const price = Math.abs(parseMoneyInput(priceStr) ?? 0);
    const chosenStatus = selectedStatus || statusOptions[0] || "Wishlist";
    const isPurchased = chosenStatus.toLowerCase() === "purchased";
    const cur = currentMonthKey();
    const pDate = isPurchased
      ? activeMonth.year === cur.year && activeMonth.month === cur.month
        ? todayIntDate()
        : activeMonth.year * 10000 +
          activeMonth.month * 100 +
          Math.min(15, daysInMonth(activeMonth))
      : null;

    await onAddItem({
      id: crypto.randomUUID(),
      collection_id: activeCol.id,
      name: name.trim(),
      price,
      subtitle: subtitle.trim(),
      notes: "",
      status: chosenStatus,
      purchased_month: isPurchased ? ym : null,
      purchased_date: pDate,
    });
    setName("");
    setPriceStr("");
    setSubtitle("");
  };

  if (!activeCol || !stats) {
    return (
      <div className="m-card p-12 text-center space-y-4">
        <h3 className="text-lg font-bold">No Collections Yet</h3>
        <p className="text-sm text-[var(--text-muted)]">
          Create a collection for any sector — with custom AI-generated lifecycle statuses like Wishlist, Owned, Gifted, Refunded, or Rented.
        </p>
        <button type="button" onClick={onNewCollection} className="m-btn-primary">
          <Plus size={16} />
          <span>New Collection</span>
        </button>
      </div>
    );
  }

  const wishStatusName = statusOptions[0] || "Wishlist";
  const q = search.trim().toLowerCase();
  const visibleItems = stats.items.filter((i) => {
    if (filter === "bought_month") {
      if (!(i.status === "Purchased" && i.purchased_month === ym)) return false;
    } else if (filter !== "all") {
      if (i.status.toLowerCase() !== filter.toLowerCase()) return false;
    }
    if (q && !i.name.toLowerCase().includes(q) && !i.subtitle.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-3.5 pb-24">
      {/* 1. Collection Switcher Chips */}
      <div className="flex items-center gap-2 flex-wrap">
        {state.collections.map((c) => {
          const active = c.id === activeCol.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                onSelectCollection(c.id);
                setFilter("all");
              }}
              className={`h-[34px] px-3.5 rounded-[10px] text-[13px] font-semibold border inline-flex items-center gap-2 cursor-pointer transition-colors ${
                active
                  ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)] shadow-sm"
                  : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span
                className="w-2 h-2 rounded-full border border-current/30"
                style={{ backgroundColor: active ? "currentColor" : c.color }}
              />
              {c.name}
            </button>
          );
        })}
        <button
          type="button"
          onClick={onNewCollection}
          title="New Collection"
          className="h-[34px] w-[34px] rounded-[10px] bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
        >
          <Plus size={16} />
        </button>
      </div>

      {/* 2. Hero Card + 4 Strictly Equal Metric Cards */}
      <div className="m-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-[19px] font-bold tracking-tight text-[var(--text-primary)]">
                {activeCol.name}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                {activeCol.sector || "General"}
              </span>
            </div>
            {activeCol.description && (
              <p className="text-xs text-[var(--text-muted)] mt-0.5">{activeCol.description}</p>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={aiStatusBusy}
              onClick={async () => {
                setAiStatusBusy(true);
                await onAiRefreshStatuses(activeCol);
                setAiStatusBusy(false);
              }}
              className="m-btn-secondary !h-[34px] !px-3 !text-xs"
              title="Use SpendTrace AI to generate tailored status options (e.g. Wishlist, Owned, Gifted, Refunded, Rented) for this collection"
            >
              <SpendTracePulseSvg size={14} />
              <span>{aiStatusBusy ? "Generating..." : "AI Statuses"}</span>
            </button>
            <button
              type="button"
              onClick={() => onEditCollection(activeCol)}
              title="Edit collection & customize status options"
              className="m-icon-btn"
            >
              <Pencil size={15} />
            </button>
            <button
              type="button"
              onClick={() => onDeleteCollection(activeCol.id)}
              title="Delete collection"
              className="m-icon-btn hover:!text-[var(--red)]"
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 items-stretch">
          <div className="m-elevated p-3.5 flex flex-col justify-between min-h-[100px]">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                {MONTHS_SHORT[activeMonth.month - 1]} Allowance
              </span>
              <button
                type="button"
                onClick={() => onEditAllowance(activeCol, stats.allowance)}
                title="Set allocated money for this month"
                className="m-icon-btn !w-6 !h-6"
              >
                <Pencil size={12.5} />
              </button>
            </div>
            <div className="text-[22px] font-bold text-[var(--text-primary)]">
              {formatMoney(stats.allowance, state.currency, state.privacy_mode)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">Monthly allocation</div>
          </div>

          <div className="m-elevated p-3.5 flex flex-col justify-between min-h-[100px]">
            <div className="h-6 flex items-center text-[11.5px] font-medium text-[var(--text-secondary)]">
              Bought in {MONTHS_SHORT[activeMonth.month - 1]}
            </div>
            <div className="text-[22px] font-bold text-[var(--text-primary)]">
              {formatMoney(stats.spentThisMonth, state.currency, state.privacy_mode)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">{stats.boughtCount} items</div>
          </div>

          <div className="m-elevated p-3.5 flex flex-col justify-between min-h-[100px]">
            <div className="h-6 flex items-center text-[11.5px] font-medium text-[var(--text-secondary)]">
              Remaining Left
            </div>
            <div
              className={`text-[22px] font-bold ${
                stats.remaining >= 0 ? "text-[var(--text-primary)]" : "text-[var(--red)]"
              }`}
            >
              {formatMoney(stats.remaining, state.currency, state.privacy_mode)}
            </div>
            <div
              className={`text-[11px] font-medium ${
                stats.remaining >= 0 ? "text-[var(--text-muted)]" : "text-[var(--red)]"
              }`}
            >
              {stats.remaining >= 0 ? "Available to allocate" : "Over allowance"}
            </div>
          </div>

          <div className="m-elevated p-3.5 flex flex-col justify-between min-h-[100px]">
            <div className="h-6 flex items-center text-[11.5px] font-medium text-[var(--text-secondary)]">
              Collection Value
            </div>
            <div className="text-[22px] font-bold text-[var(--text-primary)]">
              {formatMoney(stats.libraryVal, state.currency, state.privacy_mode)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">
              {stats.libraryCount} active • {stats.wishlistCount} {wishStatusName.toLowerCase()}
            </div>
          </div>
        </div>

        <div className="w-full h-2 rounded-full bg-[var(--bg-input)] overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${stats.pct}%`,
              backgroundColor: stats.remaining < 0 ? "var(--red)" : "var(--accent)",
            }}
          />
        </div>
      </div>

      {/* 3. Clean "+ Add Item" Bar — Dynamic Status Selector (Custom Liquid Glass Dropdown!) */}
      <form onSubmit={handleQuickAdd} className="m-card p-3.5 sm:px-4 sm:py-3">
        <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:gap-2.5 flex-wrap">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={`Add item to ${activeCol.name}...`}
            className="m-input col-span-2 sm:flex-1 sm:min-w-[180px]"
          />
          <input
            type="text"
            value={priceStr}
            onChange={(e) => setPriceStr(e.target.value)}
            placeholder="Price"
            className="m-input w-full sm:w-[110px] shrink-0"
          />
          <input
            type="text"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="Tag / Vendor / Platform"
            className="m-input w-full sm:w-[165px] shrink-0"
          />

          <GlassSelect
            value={selectedStatus}
            onChange={setSelectedStatus}
            title="Select item status"
            className="w-full sm:w-[148px] shrink-0 font-medium"
            options={statusOptions.map((st) => ({ value: st, label: st }))}
          />

          <button type="submit" className="m-btn-primary w-full sm:w-auto shrink-0">
            <Plus size={15} />
            <span>Add</span>
          </button>
        </div>
      </form>

      {/* 4. Dynamic Status Filter Slider + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="w-full sm:w-auto max-w-full flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`h-[31px] px-3 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              filter === "all"
                ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            All ({stats.items.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("bought_month")}
            className={`h-[31px] px-3 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              filter === "bought_month"
                ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Bought {MONTHS_SHORT[activeMonth.month - 1]} ({stats.boughtCount})
          </button>
          {statusOptions.map((st) => {
            const cnt = stats.items.filter(
              (i) => i.status.toLowerCase() === st.toLowerCase()
            ).length;
            const active = filter.toLowerCase() === st.toLowerCase();
            return (
              <button
                key={st}
                type="button"
                onClick={() => setFilter(st)}
                className={`h-[31px] px-3 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                    : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {st} ({cnt})
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-[210px] shrink-0">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search items..."
            className="m-input w-full !pl-8 !h-[33px]"
          />
        </div>
      </div>

      {/* 5. Collection Items with Direct Status Switcher */}
      <div className="space-y-2">
        {visibleItems.length === 0 ? (
          <div className="m-card p-10 text-center text-sm text-[var(--text-muted)]">
            No items match this filter yet. Add an item above with any status ({statusOptions.join(", ")}).
          </div>
        ) : (
          visibleItems.map((item) => {
            const isWishlistLike =
              item.status.toLowerCase() === wishStatusName.toLowerCase() ||
              ["wishlist", "planned", "to procure", "to restock", "to order", "requisition"].includes(
                item.status.toLowerCase()
              );
            const isRefunded = ["refunded", "returned"].includes(item.status.toLowerCase());

            return (
              <div
                key={item.id}
                className="m-card p-3.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 hover:border-[var(--border-strong)] transition-colors"
              >
                {/* Top / Left Info Row (Zero overlap on narrow mobile screens!) */}
                <div className="flex items-start justify-between gap-3 min-w-0 flex-1">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <span
                      className={`mt-0.5 h-[26px] px-2.5 rounded-full sm:rounded-lg text-[11px] font-semibold border inline-flex items-center shrink-0 select-none ${
                        item.status === "Purchased"
                          ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                          : isRefunded
                          ? "bg-[var(--red-soft)] border-[var(--red)]/35 text-[var(--red)]"
                          : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)]"
                      }`}
                    >
                      {item.status}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                        {item.name}
                      </div>
                      {(item.subtitle || item.notes || item.purchased_month) && (
                        <div className="text-[11.5px] text-[var(--text-muted)] truncate mt-0.5">
                          {[
                            item.subtitle,
                            item.purchased_month ? `Bought ${item.purchased_month}` : "",
                            item.notes,
                          ]
                            .filter(Boolean)
                            .join("  •  ")}
                        </div>
                      )}
                    </div>
                  </div>

                  <span
                    className={`text-[15px] font-bold shrink-0 sm:hidden ${
                      isRefunded ? "line-through text-[var(--text-muted)]" : "text-[var(--text-primary)]"
                    }`}
                  >
                    {formatMoney(item.price, state.currency, state.privacy_mode)}
                  </span>
                </div>

                {/* Bottom / Right Action Bar */}
                <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t border-[var(--border-subtle)] sm:border-t-0 shrink-0">
                  <span
                    className={`hidden sm:inline text-[15px] font-bold mr-1 ${
                      isRefunded ? "line-through text-[var(--text-muted)]" : "text-[var(--text-primary)]"
                    }`}
                  >
                    {formatMoney(item.price, state.currency, state.privacy_mode)}
                  </span>

                  <div className="flex items-center gap-1.5 flex-wrap w-full sm:w-auto justify-end">
                    {isWishlistLike && (
                      <>
                        {stats.allowance > 0 &&
                          (item.price <= stats.remaining ? (
                            <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[var(--green-soft)] border border-[var(--green)]/30 text-[var(--green)] mr-auto sm:mr-0">
                              Fits budget
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[var(--red-soft)] text-[var(--red)] mr-auto sm:mr-0">
                              Over{" "}
                              {formatMoney(
                                item.price - stats.remaining,
                                state.currency,
                                state.privacy_mode
                              )}
                            </span>
                          ))}
                        <button
                          type="button"
                          onClick={() => onBuyItem(item, activeCol)}
                          className="m-btn-primary !h-[33px] !px-3 !text-xs"
                          title="Buy out of this month's allocation"
                        >
                          <ShoppingBag size={13.5} />
                          <span>Buy {MONTHS_SHORT[activeMonth.month - 1]}</span>
                        </button>
                      </>
                    )}

                    {item.status === "Purchased" && (
                      <button
                        type="button"
                        onClick={() => onUndoBuy(item)}
                        title="Undo purchase"
                        className="m-icon-btn !w-[33px] !h-[33px]"
                      >
                        <Undo2 size={14} />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onEditItem(item)}
                      title="Edit item"
                      className="m-icon-btn !w-[33px] !h-[33px]"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      title="Delete item"
                      className="m-icon-btn !w-[33px] !h-[33px] hover:!text-[var(--red)]"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});
