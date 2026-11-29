"use client";

import React, { useState, useRef, useEffect } from "react";
import { GlassSelect } from "./GlassSelect";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Upload,
  ScanLine,
  Check,
  FileSpreadsheet,
  AlertTriangle,
  Sparkles,
  Camera,
  Image as ImageIcon,
} from "lucide-react";
import {
  Account,
  Category,
  Expense,
  SmartImportRow,
  formatIntDateIso,
  formatIntDatePretty,
  formatMoney,
  parseIsoDate,
  parseMoneyInput,
  todayIntDate,
} from "@/lib/types";
import { api } from "@/lib/api";

function OverlayModal({
  open,
  title,
  maxWidth = "max-w-[540px]",
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  maxWidth?: string;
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
          transition={{ duration: 0.14 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[105] bg-black/55 backdrop-blur-md flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.14 }}
            className={`glass-popover w-full ${maxWidth} p-6 shadow-2xl max-h-[90vh] flex flex-col`}
          >
            <div className="flex items-center justify-between mb-4 shrink-0">
              <h3 className="text-[16px] font-bold text-[var(--text-primary)]">{title}</h3>
              <button type="button" onClick={onClose} className="m-icon-btn !w-8 !h-8">
                <X size={16} />
              </button>
            </div>
            <div className="overflow-y-auto pr-1">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Feature #1: AI Receipt & UPI Screenshot Scanner */
export function ReceiptScannerModal({
  open,
  categories,
  accounts,
  currency,
  defaultIsIncome = false,
  onClose,
  onSaveExpense,
  onError,
}: {
  open: boolean;
  categories: Category[];
  accounts: Account[];
  currency: string;
  defaultIsIncome?: boolean;
  onClose: () => void;
  onSaveExpense: (exp: Expense) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const userLockedTypeRef = useRef(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [title, setTitle] = useState("");
  const [amountStr, setAmountStr] = useState("");
  const [dateStr, setDateStr] = useState(() => formatIntDateIso(todayIntDate()));
  const [categoryId, setCategoryId] = useState(
    () => categories.find((c) => c.name !== "Income")?.id ?? categories[0]?.id ?? ""
  );
  const [accountId, setAccountId] = useState(() => accounts[0]?.id ?? "acc_main");
  const [isIncome, setIsIncome] = useState(defaultIsIncome);
  const [taxDeductible, setTaxDeductible] = useState(false);
  const [notes, setNotes] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const pickCategoryForType = (credit: boolean) => {
    if (credit) {
      return (
        categories.find((c) => c.name.toLowerCase() === "income")?.id ??
        categories[0]?.id ??
        ""
      );
    }
    return (
      categories.find((c) => c.name.toLowerCase() !== "income")?.id ??
      categories[0]?.id ??
      ""
    );
  };

  useEffect(() => {
    if (!open) return;
    setIsIncome(Boolean(defaultIsIncome));
    // Always lock initial ledger side so Debit scans NEVER silently flip into Credits!
    userLockedTypeRef.current = true;
    setCategoryId(pickCategoryForType(Boolean(defaultIsIncome)));
    setAccountId(accounts[0]?.id ?? "acc_main");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultIsIncome]);

  const handleToggleType = (credit: boolean) => {
    userLockedTypeRef.current = true;
    setIsIncome(credit);
    setCategoryId(pickCategoryForType(credit));
  };

  const reset = () => {
    setPreviewUrl(null);
    setScanning(false);
    setScanned(false);
    setTitle("");
    setAmountStr("");
    setDateStr(formatIntDateIso(todayIntDate()));
    setNotes("");
    setIsIncome(Boolean(defaultIsIncome));
    userLockedTypeRef.current = true;
    setTaxDeductible(false);
  };

  const scanDataUrl = async (dataUrl: string, mimeType: string, fileName: string) => {
    setScanning(true);
    setScanned(false);
    try {
      if (mimeType.startsWith("image/")) {
        setPreviewUrl(dataUrl);
      } else {
        setPreviewUrl(null);
      }
      const res = await api.aiScanReceipt(dataUrl, mimeType || "image/png", fileName);
      setTitle(res.title);
      setAmountStr(res.amount > 0 ? res.amount.toFixed(2) : "");
      setDateStr(res.date);

      // Respect user's explicit Debit/Credit choice (or Credits tab context)!
      const effectiveIncome = userLockedTypeRef.current ? isIncome : Boolean(res.is_income);
      setIsIncome(effectiveIncome);
      if (effectiveIncome) {
        const incCat = categories.find((c) => c.name.toLowerCase() === "income")?.id;
        setCategoryId(incCat || res.category_id || categories[0]?.id || "");
      } else if (res.category_id) {
        setCategoryId(res.category_id);
      }
      setTaxDeductible(effectiveIncome ? false : res.tax_deductible);
      setNotes(res.notes);
      setScanned(true);
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setScanning(false);
    }
  };

  const processFile = async (file: File) => {
    if (!file) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Could not read file."));
        reader.readAsDataURL(file);
      });
      await scanDataUrl(dataUrl, file.type || "image/png", file.name);
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleOpenCamera = async () => {
    // Use native Android Camera plugin when running inside Capacitor!
    const cap = (window as unknown as {
      Capacitor?: {
        Plugins?: {
          Camera?: {
            getPhoto: (opts: Record<string, unknown>) => Promise<{ dataUrl?: string; base64String?: string; format?: string }>;
          };
        };
      };
    }).Capacitor;
    if (cap?.Plugins?.Camera?.getPhoto) {
      try {
        const photo = await cap.Plugins.Camera.getPhoto({
          quality: 85,
          allowEditing: false,
          resultType: "dataUrl",
          source: "CAMERA",
        });
        const dataUrl =
          photo.dataUrl ||
          (photo.base64String ? `data:image/${photo.format || "jpeg"};base64,${photo.base64String}` : "");
        if (dataUrl) {
          await scanDataUrl(dataUrl, `image/${photo.format || "jpeg"}`, "camera-receipt.jpg");
        }
        return;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.toLowerCase().includes("cancel")) return;
        // Fallback to HTML capture input below
      }
    }
    cameraInputRef.current?.click();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmt = parseMoneyInput(amountStr);
    const parsedDate = parseIsoDate(dateStr);
    if (!title.trim() || !parsedAmt || parsedAmt <= 0 || !parsedDate) {
      onError("Check the extracted title, amount, and date (YYYY-MM-DD).");
      return;
    }
    const finalAmt = Math.abs(parsedAmt);
    await onSaveExpense({
      id: crypto.randomUUID(),
      title: title.trim(),
      category_id: categoryId || pickCategoryForType(isIncome),
      amount: isIncome ? finalAmt : -finalAmt,
      date: parsedDate,
      notes: notes.trim() || "Scanned via SpendTrace AI",
      linked_item_id: null,
      tax_deductible: isIncome ? false : taxDeductible,
      account_id: accountId || accounts[0]?.id || "acc_main",
      project: "",
      reimbursable: false,
    });
    reset();
    onClose();
  };

  return (
    <OverlayModal
      open={open}
      title={isIncome ? "Scan Credit / Payment Received" : "Scan Debit Receipt"}
      maxWidth="max-w-[540px]"
      onClose={() => {
        reset();
        onClose();
      }}
    >
      <div className="space-y-4">
        {/* Clean Mode Indicator + Optional One-Tap Override (no noisy Credit clutter on Debits!) */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs">
          <span className="text-[var(--text-secondary)]">
            Logging into{" "}
            <strong className="font-semibold text-[var(--text-primary)]">
              {isIncome ? "Credits (Inflow)" : "Debits (Outflow)"}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => handleToggleType(!isIncome)}
            className="text-[11.5px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
          >
            Switch to {isIncome ? "Debit" : "Credit"}
          </button>
        </div>

        {/* Direct Camera & Gallery Action Buttons */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={scanning}
            onClick={handleOpenCamera}
            className="m-btn-primary w-full !h-[42px]"
          >
            <Camera size={16} />
            <span>Take Photo</span>
          </button>
          <button
            type="button"
            disabled={scanning}
            onClick={() => fileInputRef.current?.click()}
            className="m-btn-secondary w-full !h-[42px]"
          >
            <ImageIcon size={16} className="text-[var(--accent)]" />
            <span>Gallery / PDF</span>
          </button>
        </div>

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) processFile(f);
            e.target.value = "";
          }}
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) processFile(f);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`p-5 rounded-[16px] border-2 border-dashed cursor-pointer text-center transition-colors ${
            dragOver
              ? "border-[var(--accent)] bg-[var(--accent-soft)]"
              : "border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent)]"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) processFile(f);
              e.target.value = "";
            }}
          />
          {previewUrl ? (
            <div className="flex flex-col items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Receipt preview"
                className="max-h-[150px] rounded-xl object-contain border border-[var(--border-subtle)]"
              />
              <span className="text-[11px] text-[var(--text-muted)]">
                {scanning ? "SpendTrace AI is reading your receipt..." : "Click or drop another image to re-scan"}
              </span>
            </div>
          ) : (
            <div className="py-3 flex flex-col items-center gap-2">
              <div className="w-11 h-11 rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                {scanning ? <ScanLine size={20} className="animate-pulse" /> : <Upload size={20} />}
              </div>
              <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                {scanning
                  ? "Scanning receipt with SpendTrace AI Vision..."
                  : isIncome
                  ? "Drop a Payment Received Screenshot, Payout Slip, or Credit Invoice"
                  : "Drop a Receipt Photo, UPI Screenshot, or PDF Bill"}
              </div>
              <div className="text-xs text-[var(--text-muted)]">
                Works with GPay, PhonePe, Paytm, bank credits, restaurant bills &amp; GST invoices
              </div>
            </div>
          )}
        </div>

        {scanned && (
          <form onSubmit={handleSave} className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--accent)]">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles size={13} />
                <span>Extracted automatically — review &amp; save to your ledger</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                  isIncome
                    ? "bg-[var(--green-soft)] text-[var(--green)]"
                    : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                }`}
              >
                Saving as {isIncome ? "Credit (+)" : "Debit (−)"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">
                  {isIncome ? "Sender / Source / Title" : "Merchant / Title"}
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="m-input w-full"
                />
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">
                  Amount ({currency.trim()})
                </label>
                <input
                  type="text"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  className="m-input w-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">Date</label>
                <input
                  type="text"
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                  className="m-input w-full"
                />
              </div>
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
                <label className="text-xs text-[var(--text-secondary)] block mb-1">Wallet</label>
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

            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-1">Notes / GST / Ref</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="m-input w-full"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-4 text-xs text-[var(--text-secondary)]">
                {!isIncome && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={taxDeductible}
                      onChange={(e) => setTaxDeductible(e.target.checked)}
                    />
                    <span>Tax-Deductible</span>
                  </label>
                )}
              </div>

              <button type="submit" className="m-btn-primary">
                <Check size={14} />
                <span>{isIncome ? "Log Scanned Credit" : "Log Scanned Debit"}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </OverlayModal>
  );
}

/** Feature #3: Smart Bank / UPI Statement CSV Importer (Duplicate Detection + AI Auto-Categorize) */
export function SmartImportModal({
  open,
  categories,
  currency,
  privacy,
  defaultSide = "debits",
  onClose,
  onCommitted,
  onError,
}: {
  open: boolean;
  categories: Category[];
  currency: string;
  privacy: boolean;
  defaultSide?: "debits" | "credits";
  onClose: () => void;
  onCommitted: (state: import("@/lib/types").AppStatePayload) => void;
  onError: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<SmartImportRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const handlePickStatement = async () => {
    setBusy(true);
    try {
      const res = await api.smartImportPreview(defaultSide);
      if (!res) return;
      setFileName(res.fileName);
      setRows(res.rows);
      // Pre-select all NON-duplicate rows automatically
      setSelectedIds(new Set(res.rows.filter((r) => !r.isDuplicate).map((r) => r.id)));
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const setAllRowsSide = (side: "debits" | "credits") => {
    const incCatId = categories.find((c) => c.name.toLowerCase() === "income")?.id;
    const expCatId = categories.find((c) => c.name.toLowerCase() !== "income")?.id;
    setRows((prev) =>
      prev.map((r) => {
        const nextAmt = side === "credits" ? Math.abs(r.amount) : -Math.abs(r.amount);
        return {
          ...r,
          amount: nextAmt,
          category_id:
            side === "credits"
              ? incCatId || r.category_id
              : r.category_id === incCatId && expCatId
              ? expCatId
              : r.category_id,
        };
      })
    );
  };

  const handleCommit = async () => {
    const chosen = rows.filter((r) => selectedIds.has(r.id));
    if (chosen.length === 0) return;
    setCommitting(true);
    try {
      const next = await api.smartImportCommit(chosen);
      onCommitted(next);
      setRows([]);
      setFileName("");
      onClose();
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setCommitting(false);
    }
  };

  const dupCount = rows.filter((r) => r.isDuplicate).length;

  return (
    <OverlayModal
      open={open}
      title="Smart Bank / UPI Statement Importer"
      maxWidth="max-w-[780px]"
      onClose={() => {
        setRows([]);
        setFileName("");
        onClose();
      }}
    >
      <div className="space-y-4">
        <div className="m-elevated p-4 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <FileSpreadsheet size={18} />
            </div>
            <div>
              <div className="text-[13.5px] font-bold text-[var(--text-primary)]">
                {fileName || "Choose any Bank, UPI, PayPal or Stripe CSV Statement"}
              </div>
              <div className="text-xs text-[var(--text-muted)]">
                Auto-detects columns, skips bank headers, flags duplicates &amp; AI-categorizes rows
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handlePickStatement}
            className="m-btn-primary shrink-0"
          >
            <Upload size={14} />
            <span>{busy ? "Analyzing CSV..." : rows.length > 0 ? "Pick Another CSV" : "Select CSV Statement"}</span>
          </button>
        </div>

        {rows.length > 0 && (
          <>
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>
                Found <strong>{rows.length}</strong> entries &bull;{" "}
                <strong className="text-[var(--accent)]">{selectedIds.size}</strong> selected
                {dupCount > 0 && (
                  <span className="ml-2 text-[var(--amber)] inline-flex items-center gap-1">
                    <AlertTriangle size={12} /> {dupCount} duplicate{dupCount === 1 ? "" : "s"} auto-skipped
                  </span>
                )}
              </span>
              <div className="flex items-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setAllRowsSide("debits")}
                  className="px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  All Debit
                </button>
                <button
                  type="button"
                  onClick={() => setAllRowsSide("credits")}
                  className="px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  All Credit
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set(rows.filter((r) => !r.isDuplicate).map((r) => r.id)))}
                  className="text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Select Fresh
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-[var(--text-muted)] hover:underline cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="max-h-[340px] overflow-y-auto space-y-1.5 pr-1">
              {rows.map((row) => {
                const checked = selectedIds.has(row.id);
                return (
                  <div
                    key={row.id}
                    className={`px-3 py-2 rounded-[11px] border flex items-center gap-3 text-xs ${
                      row.isDuplicate
                        ? "bg-[var(--amber-soft)]/40 border-[var(--amber)]/30 opacity-75"
                        : "bg-[var(--bg-elevated)] border-[var(--border-subtle)]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(row.id)) next.delete(row.id);
                          else next.add(row.id);
                          return next;
                        });
                      }}
                    />
                    <span className="text-[11px] text-[var(--text-muted)] w-[72px] shrink-0">
                      {formatIntDatePretty(row.date)}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-[var(--text-primary)] truncate">
                        {row.title}
                        {row.isDuplicate && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded text-[9.5px] bg-[var(--amber-soft)] text-[var(--amber)] font-bold">
                            Duplicate
                          </span>
                        )}
                      </div>
                    </div>
                    <GlassSelect
                      value={row.category_id}
                      onChange={(val) => {
                        setRows((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, category_id: val } : r))
                        );
                      }}
                      align="right"
                      className="!h-[28px] !text-[11px] !px-2 w-[135px] shrink-0"
                      options={categories.map((c) => ({
                        value: c.id,
                        label: c.name,
                        dotColor: c.color,
                      }))}
                    />
                    <button
                      type="button"
                      title="Click to switch between Debit and Credit"
                      onClick={() => {
                        const incCatId = categories.find(
                          (c) => c.name.toLowerCase() === "income"
                        )?.id;
                        const expCatId = categories.find(
                          (c) => c.name.toLowerCase() !== "income"
                        )?.id;
                        setRows((prev) =>
                          prev.map((r) => {
                            if (r.id !== row.id) return r;
                            const nextAmt = -r.amount;
                            return {
                              ...r,
                              amount: nextAmt,
                              category_id:
                                nextAmt >= 0
                                  ? incCatId || r.category_id
                                  : r.category_id === incCatId && expCatId
                                  ? expCatId
                                  : r.category_id,
                            };
                          })
                        );
                      }}
                      className={`h-[26px] px-2 rounded-md text-[10.5px] font-bold border cursor-pointer shrink-0 transition-colors ${
                        row.amount >= 0
                          ? "bg-[var(--green-soft)] border-[var(--green)]/35 text-[var(--green)]"
                          : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {row.amount >= 0 ? "Credit" : "Debit"}
                    </button>
                    <span
                      className={`font-bold w-[88px] text-right shrink-0 ${
                        row.amount >= 0 ? "text-[var(--green)]" : "text-[var(--text-primary)]"
                      }`}
                    >
                      {row.amount > 0 ? "+" : ""}
                      {formatMoney(row.amount, currency, privacy)}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <button type="button" onClick={onClose} className="m-btn-secondary">
                Cancel
              </button>
              <button
                type="button"
                disabled={selectedIds.size === 0 || committing}
                onClick={handleCommit}
                className="m-btn-primary"
              >
                <Check size={14} />
                <span>
                  {committing ? "Importing..." : `Import ${selectedIds.size} Transactions`}
                </span>
              </button>
            </div>
          </>
        )}
      </div>
    </OverlayModal>
  );
}
