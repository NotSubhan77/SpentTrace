"use client";

import React, { useState, useEffect } from "react";
import { GlassSelect } from "./GlassSelect";
import { motion, AnimatePresence } from "framer-motion";
import { Check, X, Plus, AlertTriangle, Download, ExternalLink, ArrowUpCircle } from "lucide-react";
import {
  Account,
  Category,
  Collection,
  CollectionItem,
  Expense,
  GLOBAL_CURRENCIES,
  ItemStatus,
  MONOCHROME_SWATCHES,
  MonthKey,
  MONTHS_FULL,
  SavingsGoal,
  Subscription,
  UpdateCheckResult,
  formatIntDateIso,
  parseIsoDate,
  parseMoneyInput,
  todayIntDate,
} from "@/lib/types";
import { api } from "@/lib/api";
import { SpendTracePulseSvg } from "./BrandLogos";

function ModalShell({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <AnimatePresence>
      {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-md p-3.5 sm:p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) onClose();
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              style={{ background: "var(--bg-card-solid)" }}
              className="w-full max-w-[460px] m-card p-5 pb-6 shadow-2xl max-h-[86dvh] overflow-y-auto"
            >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[16px] font-bold text-[var(--text-primary)]">{title}</h3>
              <button type="button" onClick={onClose} className="m-icon-btn !w-8 !h-8">
                <X size={16} />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function TransactionModal({
  open,
  editing,
  categories,
  accounts,
  homeCurrency = "₹",
  defaultIsIncome = false,
  onClose,
  onSave,
  onError,
}: {
  open: boolean;
  editing: Expense | null;
  categories: Category[];
  accounts: Account[];
  homeCurrency?: string;
  defaultIsIncome?: boolean;
  onClose: () => void;
  onSave: (e: Expense) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [isIncome, setIsIncome] = useState(false);
  const [title, setTitle] = useState("");
  const [amountStr, setAmountStr] = useState("");
  const [entryCurrencyCode, setEntryCurrencyCode] = useState("HOME");
  const [fxRates, setFxRates] = useState<Record<string, number> | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [accountId, setAccountId] = useState("acc_main");
  const [project, setProject] = useState("");
  const [dateStr, setDateStr] = useState(formatIntDateIso(todayIntDate()));
  const [notes, setNotes] = useState("");
  const [taxDeductible, setTaxDeductible] = useState(false);
  const [reimbursable, setReimbursable] = useState(false);

  const homeCode =
    GLOBAL_CURRENCIES.find((c) => c.symbol === homeCurrency)?.code || "INR";

  useEffect(() => {
    if (!open || entryCurrencyCode === "HOME" || entryCurrencyCode === homeCode) return;
    api
      .getExchangeRates(entryCurrencyCode)
      .then((res) => setFxRates(res.rates))
      .catch(() => {});
  }, [open, entryCurrencyCode, homeCode]);

  useEffect(() => {
    if (!open) return;
    setEntryCurrencyCode("HOME");
    setFxRates(null);
    if (editing) {
      setIsIncome(editing.amount > 0);
      setTitle(editing.title);
      setAmountStr((Math.abs(editing.amount) / 100).toFixed(2));
      setCategoryId(editing.category_id);
      setAccountId(editing.account_id || accounts[0]?.id || "acc_main");
      setProject(editing.project || "");
      setDateStr(formatIntDateIso(editing.date));
      setNotes(editing.notes);
      setTaxDeductible(editing.tax_deductible);
      setReimbursable(editing.reimbursable);
    } else {
      const creditDefault = Boolean(defaultIsIncome);
      setIsIncome(creditDefault);
      setTitle("");
      setAmountStr("");
      setCategoryId(
        creditDefault
          ? categories.find((c) => c.name.toLowerCase() === "income")?.id ??
              categories[0]?.id ??
              ""
          : categories.find((c) => c.name.toLowerCase() !== "income")?.id ??
              categories[0]?.id ??
              ""
      );
      setAccountId(accounts[0]?.id ?? "acc_main");
      setProject("");
      setDateStr(formatIntDateIso(todayIntDate()));
      setNotes("");
      setTaxDeductible(false);
      setReimbursable(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id, defaultIsIncome]);

  const activeRate =
    entryCurrencyCode !== "HOME" && entryCurrencyCode !== homeCode && fxRates
      ? fxRates[homeCode] || null
      : null;
  const parsedRawCents = parseMoneyInput(amountStr);
  const convertedPreviewCents =
    activeRate && parsedRawCents && parsedRawCents > 0
      ? Math.round(parsedRawCents * activeRate)
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    const raw = parseMoneyInput(amountStr);
    const d = parseIsoDate(dateStr);
    if (!t || raw === null || raw <= 0) {
      onError("Enter both a title and a positive amount");
      return;
    }
    if (!d) {
      onError("Use YYYY-MM-DD date format");
      return;
    }
    const finalCents = convertedPreviewCents ?? Math.abs(raw);
    const fxNote =
      convertedPreviewCents && activeRate
        ? `FX: ${(Math.abs(raw) / 100).toFixed(2)} ${entryCurrencyCode} @ ${activeRate.toFixed(2)}`
        : "";
    const combinedNotes = [notes.trim(), fxNote].filter(Boolean).join(" • ");
    await onSave({
      id: editing?.id ?? crypto.randomUUID(),
      title: t,
      category_id: categoryId,
      amount: isIncome ? finalCents : -finalCents,
      date: d,
      notes: combinedNotes,
      linked_item_id: editing?.linked_item_id ?? null,
      tax_deductible: taxDeductible,
      account_id: accountId,
      project: project.trim(),
      reimbursable,
    });
    onClose();
  };

  return (
    <ModalShell
      open={open}
      title={editing ? "Edit Transaction" : "New Transaction"}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="h-[38px] p-1 rounded-[10px] bg-[var(--bg-input)] border border-[var(--border-subtle)] grid grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setIsIncome(false);
              const incId = categories.find((c) => c.name.toLowerCase() === "income")?.id;
              if (categoryId === incId) {
                setCategoryId(
                  categories.find((c) => c.name.toLowerCase() !== "income")?.id ??
                    categories[0]?.id ??
                    ""
                );
              }
            }}
            className={`rounded-[7px] text-xs font-semibold cursor-pointer transition-colors ${
              !isIncome
                ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                : "text-[var(--text-secondary)]"
            }`}
          >
            Debit (Expense)
          </button>
          <button
            type="button"
            onClick={() => {
              setIsIncome(true);
              const incId = categories.find((c) => c.name.toLowerCase() === "income")?.id;
              if (incId) setCategoryId(incId);
            }}
            className={`rounded-[7px] text-xs font-semibold cursor-pointer transition-colors ${
              isIncome
                ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                : "text-[var(--text-secondary)]"
            }`}
          >
            Credit (Income)
          </button>
        </div>

        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Store, vendor, client, or item name..."
            className="m-input w-full"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_104px_132px] gap-2">
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">
              Amount (math works)
            </label>
            <input
              type="text"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              placeholder="0.00"
              className="m-input w-full"
            />
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">Currency</label>
            <GlassSelect
              value={entryCurrencyCode}
              onChange={setEntryCurrencyCode}
              className="w-full !px-2.5 !text-xs"
              options={[
                { value: "HOME", label: homeCode },
                ...GLOBAL_CURRENCIES.filter((c) => c.code !== homeCode).map((c) => ({
                  value: c.code,
                  label: `${c.code} (${c.symbol.trim()})`,
                })),
              ]}
            />
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">
              Date
            </label>
            <input
              type="text"
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              className="m-input w-full !px-2.5 text-xs"
            />
          </div>
        </div>

        {convertedPreviewCents !== null && activeRate && (
          <div className="px-3 py-1.5 rounded-lg bg-[var(--accent-soft)] border border-[var(--border-strong)] text-xs font-semibold text-[var(--accent)] flex items-center justify-between">
            <span>Live FX Conversion</span>
            <span>
              ≈ {homeCurrency}
              {(convertedPreviewCents / 100).toFixed(2)} (@ {activeRate.toFixed(2)})
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">Category</label>
            <GlassSelect
              value={categoryId}
              onChange={setCategoryId}
              className="w-full"
              options={categories.map((c) => ({
                value: c.id,
                label: c.name,
                dotColor: c.color,
              }))}
            />
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">
              Account / Wallet
            </label>
            <GlassSelect
              value={accountId}
              onChange={setAccountId}
              className="w-full"
              options={accounts.map((a) => ({
                value: a.id,
                label: a.name,
                sublabel: a.account_type,
              }))}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">
              Project / Client / Dept
            </label>
            <input
              type="text"
              value={project}
              onChange={(e) => setProject(e.target.value)}
              placeholder="Optional..."
              className="m-input w-full"
            />
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note..."
              className="m-input w-full"
            />
          </div>
        </div>

        <div className="flex items-center gap-5 pt-1">
          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={taxDeductible}
              onChange={(e) => setTaxDeductible(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent)]"
            />
            <span>Tax-Deductible</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={reimbursable}
              onChange={(e) => setReimbursable(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent)]"
            />
            <span>Reimbursable / Billable</span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="m-btn-secondary">
            Cancel
          </button>
          <button type="submit" className="m-btn-primary">
            <Check size={15} />
            <span>Save</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function AmountModal({
  open,
  title,
  label,
  initialCents,
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  label: string;
  initialCents: number;
  onClose: () => void;
  onSave: (cents: number) => Promise<void>;
}) {
  const [val, setVal] = useState("");

  useEffect(() => {
    if (open) setVal((initialCents / 100).toFixed(2));
  }, [open, initialCents]);

  return (
    <ModalShell open={open} title={title} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const parsed = parseMoneyInput(val);
          if (parsed !== null && parsed >= 0) {
            await onSave(parsed);
            onClose();
          }
        }}
        className="space-y-3.5"
      >
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1.5">{label}</label>
          <input
            type="text"
            value={val}
            onChange={(e) => setVal(e.target.value)}
            className="m-input w-full"
            autoFocus
          />
        </div>
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="m-btn-secondary">
            Cancel
          </button>
          <button type="submit" className="m-btn-primary">
            <Check size={15} />
            <span>Save</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function CollectionModal({
  open,
  editing,
  categories,
  onClose,
  onSave,
  onAiGenerateStatuses,
}: {
  open: boolean;
  editing: Collection | null;
  categories: Category[];
  onClose: () => void;
  onSave: (col: Collection) => Promise<void>;
  onAiGenerateStatuses: (
    name: string,
    sector: string,
    description: string
  ) => Promise<string[] | null>;
}) {
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [sector, setSector] = useState("General");
  const [budgetStr, setBudgetStr] = useState("150.00");
  const [catId, setCatId] = useState("");
  const [color, setColor] = useState(MONOCHROME_SWATCHES[0]);
  const [statusOptions, setStatusOptions] = useState<string[]>([
    "Wishlist",
    "Owned",
    "Purchased",
    "Gifted",
    "Refunded",
  ]);
  const [newStatus, setNewStatus] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name);
      setDesc(editing.description);
      setSector(editing.sector || "General");
      setBudgetStr((editing.default_monthly_budget / 100).toFixed(2));
      setCatId(editing.default_category_id);
      setColor(editing.color);
      setStatusOptions(
        editing.status_options && editing.status_options.length > 0
          ? editing.status_options
          : ["Wishlist", "Owned", "Purchased", "Gifted", "Refunded"]
      );
    } else {
      setName("");
      setDesc("");
      setSector("General");
      setBudgetStr("150.00");
      setCatId(categories[0]?.id ?? "");
      setColor(MONOCHROME_SWATCHES[0]);
      setStatusOptions(["Wishlist", "Owned", "Purchased", "Gifted", "Refunded"]);
    }
    setNewStatus("");
    setAiMsg(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);

  const handleAddStatus = () => {
    const trimmed = newStatus.trim();
    if (!trimmed) return;
    if (!statusOptions.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      setStatusOptions((prev) => [...prev, trimmed]);
    }
    setNewStatus("");
  };

  const handleAiStatuses = async () => {
    if (!name.trim()) {
      setAiMsg({ type: "err", text: "Enter a collection name first so AI knows what to tailor statuses for." });
      return;
    }
    setAiBusy(true);
    setAiMsg(null);
    try {
      const list = await onAiGenerateStatuses(name.trim(), sector.trim(), desc.trim());
      if (list && list.length >= 2) {
        setStatusOptions(list);
        setAiMsg({
          type: "ok",
          text: `Generated ${list.length} statuses for ${sector.trim() || name.trim()}`,
        });
      } else {
        setAiMsg({
          type: "err",
          text: "Could not generate statuses right now — check internet connection or AI quota.",
        });
      }
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <ModalShell
      open={open}
      title={editing ? "Edit Collection" : "New Collection"}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          const finalStatuses =
            statusOptions.length >= 2
              ? statusOptions
              : ["Wishlist", "Owned", "Purchased", "Gifted", "Refunded"];
          await onSave({
            id: editing?.id ?? crypto.randomUUID(),
            name: name.trim(),
            description: desc.trim(),
            color,
            default_category_id: catId,
            default_monthly_budget: Math.max(0, parseMoneyInput(budgetStr) ?? 0),
            sector: sector.trim() || "General",
            wishlist_label: finalStatuses[0] || "Wishlist",
            owned_label: finalStatuses[1] || "Owned",
            status_options: finalStatuses,
          });
          onClose();
        }}
        className="space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Inventory, Gear, Games..."
              className="m-input w-full"
            />
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">
              Sector / Industry
            </label>
            <input
              type="text"
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              placeholder="Retail, Tech, Gaming..."
              className="m-input w-full"
            />
          </div>
        </div>
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">Description</label>
          <input
            type="text"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="What are you planning or tracking here?"
            className="m-input w-full"
          />
        </div>

        {/* Dynamic Statuses with AI Generator */}
        <div className="m-elevated p-3 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <label className="text-xs font-semibold text-[var(--text-primary)] block">
                Item Status Options
              </label>
              <span className="text-[11px] text-[var(--text-muted)] block mt-0.5">
                AI Suggest creates custom lifecycle statuses tailored to your collection name and sector
              </span>
            </div>
            <button
              type="button"
              disabled={aiBusy || !name.trim()}
              onClick={handleAiStatuses}
              title="Generate custom item statuses for this collection using AI"
              className="h-8 px-3 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 bg-[var(--bg-card)] border border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <SpendTracePulseSvg size={12} />
              <span>{aiBusy ? "Generating..." : "AI Suggest"}</span>
            </button>
          </div>
          {aiMsg && (
            <div
              className={`text-[11.5px] font-medium px-2.5 py-1.5 rounded-lg border ${
                aiMsg.type === "ok"
                  ? "bg-[var(--green-soft)] border-[var(--green)]/30 text-[var(--green)]"
                  : "bg-[var(--red-soft)] border-[var(--red)]/30 text-[var(--red)]"
              }`}
            >
              {aiMsg.text}
            </div>
          )}

          <div className="flex items-center gap-1.5 flex-wrap">
            {statusOptions.map((st) => (
              <span
                key={st}
                className="h-7 pl-2.5 pr-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[11.5px] font-medium inline-flex items-center gap-1"
              >
                <span>{st}</span>
                {statusOptions.length > 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      setStatusOptions((prev) => prev.filter((x) => x !== st))
                    }
                    className="w-4 h-4 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--red)] cursor-pointer"
                  >
                    <X size={11} />
                  </button>
                )}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddStatus();
                }
              }}
              placeholder="Add custom status (e.g. Gifted, Refunded)..."
              className="m-input !h-[32px] !text-xs flex-1"
            />
            <button
              type="button"
              onClick={handleAddStatus}
              className="m-btn-secondary !h-[32px] !px-2.5 !text-xs"
            >
              <Plus size={13} />
              <span>Add</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">
              Monthly Allowance
            </label>
            <input
              type="text"
              value={budgetStr}
              onChange={(e) => setBudgetStr(e.target.value)}
              className="m-input w-full"
            />
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">Category</label>
            <GlassSelect
              value={catId}
              onChange={setCatId}
              className="w-full"
              options={categories.map((c) => ({
                value: c.id,
                label: c.name,
                dotColor: c.color,
              }))}
            />
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          {MONOCHROME_SWATCHES.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => setColor(hex)}
              className={`w-6 h-6 rounded-full cursor-pointer border border-[var(--border-strong)] ${
                color.toLowerCase() === hex.toLowerCase()
                  ? "ring-2 ring-offset-2 ring-offset-[var(--bg-card)] ring-[var(--text-primary)]"
                  : ""
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="m-btn-secondary">
            Cancel
          </button>
          <button type="submit" className="m-btn-primary">
            <Check size={15} />
            <span>Save</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function ItemEditModal({
  item,
  statusOptions,
  onClose,
  onSave,
}: {
  item: CollectionItem | null;
  statusOptions: string[];
  onClose: () => void;
  onSave: (item: CollectionItem) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [priceStr, setPriceStr] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<ItemStatus>("Wishlist");

  useEffect(() => {
    if (!item) return;
    setName(item.name);
    setPriceStr((item.price / 100).toFixed(2));
    setSubtitle(item.subtitle);
    setNotes(item.notes);
    setStatus(item.status);
  }, [item]);

  const choices = React.useMemo(() => {
    const base =
      statusOptions && statusOptions.length > 0
        ? [...statusOptions]
        : ["Wishlist", "Owned", "Purchased", "Gifted", "Refunded"];
    if (item && !base.includes(item.status)) base.unshift(item.status);
    return base;
  }, [statusOptions, item]);

  return (
    <ModalShell open={Boolean(item)} title="Edit Item" onClose={onClose}>
      {item && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return;
            await onSave({
              ...item,
              name: name.trim(),
              price: Math.abs(parseMoneyInput(priceStr) ?? 0),
              subtitle: subtitle.trim(),
              notes: notes.trim(),
              status,
            });
            onClose();
          }}
          className="space-y-3"
        >
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="m-input w-full"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-1">Price</label>
              <input
                type="text"
                value={priceStr}
                onChange={(e) => setPriceStr(e.target.value)}
                className="m-input w-full"
              />
            </div>
            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-1">
                Tag / Vendor / Spec
              </label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                className="m-input w-full"
              />
            </div>
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="m-input w-full"
            />
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1.5">Status</label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {choices.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatus(st)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold border cursor-pointer ${
                    status === st
                      ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                      : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="m-btn-secondary">
              Cancel
            </button>
            <button type="submit" className="m-btn-primary">
              <Check size={15} />
              <span>Save</span>
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  );
}

export function GoalModal({
  open,
  editing,
  onClose,
  onSave,
}: {
  open: boolean;
  editing: SavingsGoal | null;
  onClose: () => void;
  onSave: (g: SavingsGoal) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [target, setTarget] = useState("1000.00");
  const [saved, setSaved] = useState("0.00");
  const [note, setNote] = useState("");
  const [color, setColor] = useState(MONOCHROME_SWATCHES[1]);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name);
      setTarget((editing.target_amount / 100).toFixed(2));
      setSaved((editing.saved_amount / 100).toFixed(2));
      setNote(editing.note || "");
      setColor(editing.color || MONOCHROME_SWATCHES[1]);
    } else {
      setName("");
      setTarget("1000.00");
      setSaved("0.00");
      setNote("");
      setColor(MONOCHROME_SWATCHES[1]);
    }
  }, [open, editing]);

  return (
    <ModalShell
      open={open}
      title={editing ? "Edit Savings Goal" : "New Savings Goal"}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const t = Math.abs(parseMoneyInput(target) ?? 0);
          const s = Math.abs(parseMoneyInput(saved) ?? 0);
          if (!name.trim() || t <= 0) return;
          await onSave({
            id: editing?.id ?? crypto.randomUUID(),
            name: name.trim(),
            target_amount: t,
            saved_amount: s,
            color,
            note: note.trim(),
          });
          onClose();
        }}
        className="space-y-3"
      >
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">Goal Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Emergency Fund, Runway, Equipment..."
            className="m-input w-full"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">
              Target Amount
            </label>
            <input
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="m-input w-full"
            />
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">
              Already Saved
            </label>
            <input
              type="text"
              value={saved}
              onChange={(e) => setSaved(e.target.value)}
              className="m-input w-full"
            />
          </div>
        </div>
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">Note</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note..."
            className="m-input w-full"
          />
        </div>
        <div className="flex items-center gap-2 pt-1">
          {MONOCHROME_SWATCHES.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => setColor(hex)}
              className={`w-6 h-6 rounded-full cursor-pointer border border-[var(--border-strong)] ${
                color.toLowerCase() === hex.toLowerCase()
                  ? "ring-2 ring-offset-2 ring-offset-[var(--bg-card)] ring-[var(--text-primary)]"
                  : ""
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
        <div className="flex items-center justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="m-btn-secondary">
            Cancel
          </button>
          <button type="submit" className="m-btn-primary">
            <Check size={15} />
            <span>{editing ? "Update Goal" : "Save Goal"}</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function SubModal({
  open,
  editing,
  categories,
  onClose,
  onSave,
}: {
  open: boolean;
  editing: Subscription | null;
  categories: Category[];
  onClose: () => void;
  onSave: (s: Subscription) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("19.99");
  const [day, setDay] = useState("1");
  const [catId, setCatId] = useState("");
  const [autoPay, setAutoPay] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name);
      setAmount((editing.amount / 100).toFixed(2));
      setDay(String(editing.billing_day));
      setCatId(editing.category_id || categories[0]?.id || "");
      setAutoPay(Boolean(editing.auto_pay));
    } else {
      setName("");
      setAmount("19.99");
      setDay("1");
      setCatId(categories[0]?.id ?? "");
      setAutoPay(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);

  return (
    <ModalShell
      open={open}
      title={editing ? "Edit Recurring Bill" : "Add Recurring Bill"}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const a = Math.abs(parseMoneyInput(amount) ?? 0);
          const d = Math.max(1, Math.min(28, Number(day) || 1));
          if (!name.trim() || a <= 0) return;
          await onSave({
            id: editing?.id ?? crypto.randomUUID(),
            name: name.trim(),
            amount: a,
            category_id: catId,
            billing_day: d,
            active: editing?.active ?? true,
            auto_pay: autoPay,
            paid_months: editing?.paid_months ?? [],
          });
          onClose();
        }}
        className="space-y-3"
      >
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Rent, Cloud Server, Software..."
            className="m-input w-full"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">
              Monthly Cost
            </label>
            <input
              type="text"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="m-input w-full"
            />
          </div>
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">
              Billing Day (1-28)
            </label>
            <input
              type="number"
              min={1}
              max={28}
              value={day}
              onChange={(e) => setDay(e.target.value)}
              className="m-input w-full"
            />
          </div>
        </div>
        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1">Category</label>
          <GlassSelect
            value={catId}
            onChange={setCatId}
            className="w-full"
            options={categories.map((c) => ({
              value: c.id,
              label: c.name,
              dotColor: c.color,
            }))}
          />
        </div>
        <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none pt-1">
          <input
            type="checkbox"
            checked={autoPay}
            onChange={(e) => setAutoPay(e.target.checked)}
            className="w-4 h-4 accent-[var(--accent)]"
          />
          <span>Auto-Pay automatically on billing day every month</span>
        </label>
        <div className="flex items-center justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="m-btn-secondary">
            Cancel
          </button>
          <button type="submit" className="m-btn-primary">
            <Check size={15} />
            <span>{editing ? "Update Bill" : "Add Bill"}</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function CategoryEditModal({
  category,
  onClose,
  onSave,
}: {
  category: Category | null;
  onClose: () => void;
  onSave: (c: Category) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [limitStr, setLimitStr] = useState("");
  const [color, setColor] = useState(MONOCHROME_SWATCHES[1]);

  useEffect(() => {
    if (!category) return;
    setName(category.name);
    setLimitStr(
      category.monthly_limit && category.monthly_limit > 0
        ? (category.monthly_limit / 100).toFixed(2)
        : ""
    );
    setColor(category.color || MONOCHROME_SWATCHES[1]);
  }, [category]);

  return (
    <ModalShell open={Boolean(category)} title="Edit Category & Monthly Limit" onClose={onClose}>
      {category && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return;
            const parsed = limitStr.trim() ? parseMoneyInput(limitStr) : null;
            await onSave({
              ...category,
              name: name.trim(),
              color,
              monthly_limit: parsed && parsed > 0 ? parsed : null,
            });
            onClose();
          }}
          className="space-y-3"
        >
          <div>
            <label className="text-xs text-[var(--text-secondary)] block mb-1">
              Category Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={category.name.toLowerCase() === "income"}
              className="m-input w-full disabled:opacity-60"
            />
          </div>
          {category.name.toLowerCase() !== "income" && (
            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-1">
                Monthly Limit (leave blank for no limit)
              </label>
              <input
                type="text"
                value={limitStr}
                onChange={(e) => setLimitStr(e.target.value)}
                placeholder="0.00"
                className="m-input w-full"
              />
            </div>
          )}
          <div className="flex items-center gap-2 pt-1">
            {MONOCHROME_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setColor(hex)}
                className={`w-6 h-6 rounded-full cursor-pointer border border-[var(--border-strong)] ${
                  color.toLowerCase() === hex.toLowerCase()
                    ? "ring-2 ring-offset-2 ring-offset-[var(--bg-card)] ring-[var(--text-primary)]"
                    : ""
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="m-btn-secondary">
              Cancel
            </button>
            <button type="submit" className="m-btn-primary">
              <Check size={15} />
              <span>Save Category</span>
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  );
}

export function ConfirmResetModal({
  open,
  onClose,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setTyped("");
  }, [open]);

  const matches = typed.trim() === "SpendTrace";

  return (
    <ModalShell open={open} title="Confirm Start Fresh Blank" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!matches) return;
          setBusy(true);
          try {
            await onConfirm();
            onClose();
          } finally {
            setBusy(false);
          }
        }}
        className="space-y-4"
      >
        <div className="p-3.5 rounded-[11px] bg-[var(--red-soft)] border border-[var(--red)]/40 flex items-start gap-3">
          <AlertTriangle size={18} className="text-[var(--red)] shrink-0 mt-0.5" />
          <div className="text-xs text-[var(--text-primary)] leading-relaxed">
            <div className="font-bold text-[var(--red)] mb-0.5">
              This will permanently delete all local data!
            </div>
            All transactions, collections, items, savings goals, recurring bills, wallets, and
            invoices will be wiped. Export a SQLite backup first if you want to keep a copy.
          </div>
        </div>

        <div>
          <label className="text-xs text-[var(--text-secondary)] block mb-1.5">
            Type <span className="font-bold text-[var(--text-primary)]">SpendTrace</span> below to
            confirm deletion:
          </label>
          <input
            type="text"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Type SpendTrace..."
            className="m-input w-full"
            autoFocus
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="m-btn-secondary">
            Cancel
          </button>
          <button
            type="submit"
            disabled={!matches || busy}
            className="h-[38px] px-4 rounded-[10px] text-[13px] font-semibold bg-[var(--red)] text-white cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-opacity"
          >
            {busy ? "Resetting..." : "Delete Everything & Start Blank"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function UpdateAvailableModal({
  update,
  downloadPercent,
  onClose,
  onInstall,
  onOpenRelease,
}: {
  update: UpdateCheckResult | null;
  downloadPercent: number | null;
  onClose: () => void;
  onInstall: (url: string) => Promise<void>;
  onOpenRelease: (url: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  return (
    <ModalShell
      open={Boolean(update && update.updateAvailable)}
      title="New SpendTrace Update Available"
      onClose={onClose}
    >
      {update && (
        <div className="space-y-4">
          <div className="m-elevated p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-[12px] bg-[var(--accent-soft)] border border-[var(--border-strong)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <ArrowUpCircle size={20} />
              </div>
              <div>
                <div className="text-[14.5px] font-bold text-[var(--text-primary)]">
                  SpendTrace v{update.latestVersion}
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  Currently installed: v{update.currentVersion}
                </div>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[var(--green-soft)] border border-[var(--border-strong)] text-[var(--green)]">
              Ready
            </span>
          </div>

          {update.releaseNotes && (
            <div className="m-elevated p-3.5 text-xs text-[var(--text-secondary)] whitespace-pre-wrap max-h-[150px] overflow-y-auto leading-relaxed">
              {update.releaseNotes}
            </div>
          )}

          {busy && downloadPercent !== null && (
            <div className="m-elevated p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-[var(--text-primary)]">
                  {downloadPercent >= 100
                    ? "Installing update & relaunching..."
                    : "Downloading SpendTrace update..."}
                </span>
                <span className="text-[var(--accent)]">{downloadPercent}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-[var(--bg-input)] overflow-hidden">
                <div
                  style={{
                    width: `${downloadPercent}%`,
                    background: "linear-gradient(90deg, #6366f1 0%, #a855f7 52%, #ec4899 100%)",
                  }}
                  className="h-full rounded-full transition-all duration-150"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button type="button" disabled={busy} onClick={onClose} className="m-btn-secondary">
              Later
            </button>
            {update.downloadUrl ? (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onInstall(update.downloadUrl!);
                  } catch {
                    setBusy(false);
                  }
                }}
                className="m-btn-primary"
              >
                <Download size={14} />
                <span>
                  {busy
                    ? downloadPercent !== null
                      ? `Installing (${downloadPercent}%)...`
                      : "Downloading..."
                    : "Update & Restart"}
                </span>
              </button>
            ) : (
              update.htmlUrl && (
                <button
                  type="button"
                  onClick={async () => {
                    await onOpenRelease(update.htmlUrl!);
                    onClose();
                  }}
                  className="m-btn-primary"
                >
                  <ExternalLink size={14} />
                  <span>Open Release Page</span>
                </button>
              )
            )}
          </div>
        </div>
      )}
    </ModalShell>
  );
}

export function monthLabelFull(m: MonthKey): string {
  return `${MONTHS_FULL[m.month - 1]} ${m.year}`;
}
