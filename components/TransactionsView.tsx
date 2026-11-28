"use client";

import React, { useMemo, useState } from "react";
import { GlassSelect } from "./GlassSelect";
import {
  Search,
  Briefcase,
  Download,
  Pencil,
  Trash2,
  Layers,
  ArrowDownLeft,
  ArrowUpRight,
  ScanLine,
  FileSpreadsheet,
  FileText,
} from "lucide-react";
import {
  AppStatePayload,
  Expense,
  MonthKey,
  MONTHS_SHORT,
  formatIntDatePretty,
  formatMoney,
  monthEndDate,
  monthStartDate,
} from "@/lib/types";

interface TransactionsViewProps {
  state: AppStatePayload;
  activeMonth: MonthKey;
  ledgerSide: "debits" | "credits";
  onChangeLedgerSide: (side: "debits" | "credits") => void;
  onEditExpense: (e: Expense) => void;
  onDeleteExpense: (id: string) => Promise<void>;
  onToggleTax: (e: Expense) => Promise<void>;
  onExportCsv: () => Promise<void>;
  onImportCsv: () => Promise<void>;
  onOpenReceiptScanner: (defaultCredit?: boolean) => void;
  onOpenSmartImport: () => void;
  onExportPdf: (scope: "month" | "year") => Promise<void>;
}

export const TransactionsView = React.memo(function TransactionsView({
  state,
  activeMonth,
  ledgerSide,
  onChangeLedgerSide,
  onEditExpense,
  onDeleteExpense,
  onToggleTax,
  onExportCsv,
  onOpenReceiptScanner,
  onOpenSmartImport,
  onExportPdf,
}: TransactionsViewProps) {
  const [search, setSearch] = useState("");
  const [allTime, setAllTime] = useState(false);
  const [taxOnly, setTaxOnly] = useState(false);
  const [filterCat, setFilterCat] = useState<string | null>(null);
  const [filterAcc, setFilterAcc] = useState<string>("all");

  const start = monthStartDate(activeMonth);
  const end = monthEndDate(activeMonth);
  const catMap = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories]
  );
  const accMap = useMemo(
    () => new Map(state.accounts.map((a) => [a.id, a])),
    [state.accounts]
  );

  // Scoped transactions (matching time, search, wallet, category) before splitting Debits vs Credits
  const baseScoped = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.expenses.filter((e) => {
      if (!allTime && (e.date < start || e.date > end)) return false;
      if (filterCat && e.category_id !== filterCat) return false;
      if (filterAcc !== "all" && (e.account_id || "acc_main") !== filterAcc) return false;
      if (
        q &&
        !e.title.toLowerCase().includes(q) &&
        !e.notes.toLowerCase().includes(q) &&
        !e.project.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [state.expenses, allTime, start, end, filterCat, filterAcc, search]);

  const debitRows = useMemo(
    () => baseScoped.filter((e) => e.amount < 0 && (!taxOnly || e.tax_deductible)),
    [baseScoped, taxOnly]
  );
  const creditRows = useMemo(
    () => baseScoped.filter((e) => e.amount >= 0),
    [baseScoped]
  );

  const totalDebits = debitRows.reduce((a, e) => a + -e.amount, 0);
  const totalCredits = creditRows.reduce((a, e) => a + e.amount, 0);
  const totalTax = debitRows
    .filter((e) => e.tax_deductible)
    .reduce((a, e) => a + -e.amount, 0);
  const totalReimb = debitRows
    .filter((e) => e.reimbursable)
    .reduce((a, e) => a + -e.amount, 0);

  const visibleRows = ledgerSide === "debits" ? debitRows : creditRows;

  return (
    <div className="space-y-3.5 pb-24">
      {/* 1. Liquid Glass Two-Part Switcher: Debits (Default) | Credits */}
      <div className="grid grid-cols-2 gap-2.5 md:gap-3 items-stretch">
        <button
          type="button"
          onClick={() => onChangeLedgerSide("debits")}
          className={`relative overflow-hidden p-3 sm:p-4 rounded-[18px] m-card text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer transition-colors duration-150 ${
            ledgerSide === "debits"
              ? "!border-[var(--border-strong)] ring-1 ring-[var(--border-strong)]"
              : "opacity-75 hover:opacity-100 hover:!border-[var(--border-strong)]"
          }`}
        >
          {ledgerSide === "debits" && (
            <div className="pointer-events-none absolute inset-0 rounded-[18px] bg-[var(--accent-soft)]" />
          )}
          <div className="relative z-10 flex items-center gap-2.5 sm:gap-3">
            <div
              className={`w-8 h-8 sm:w-10 sm:h-10 rounded-[10px] sm:rounded-[12px] flex items-center justify-center border shrink-0 transition-colors ${
                ledgerSide === "debits"
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] border-[var(--border-strong)] shadow-sm"
                  : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-outer)]"
              }`}
            >
              <ArrowUpRight size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[13.5px] sm:text-[14.5px] font-bold text-[var(--text-primary)]">Debits</span>
                {ledgerSide === "debits" && (
                  <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)]">
                    Active
                  </span>
                )}
              </div>
              <div className="text-[11px] sm:text-[11.5px] text-[var(--text-muted)]">
                {debitRows.length} outflow{debitRows.length === 1 ? "" : "s"}
              </div>
            </div>
          </div>
          <div className="relative z-10 text-[17px] sm:text-[20px] font-bold tracking-tight text-[var(--text-primary)] truncate">
            {formatMoney(totalDebits, state.currency, state.privacy_mode)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onChangeLedgerSide("credits")}
          className={`relative overflow-hidden p-3 sm:p-4 rounded-[18px] m-card text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer transition-colors duration-150 ${
            ledgerSide === "credits"
              ? "!border-[var(--border-strong)] ring-1 ring-[var(--border-strong)]"
              : "opacity-75 hover:opacity-100 hover:!border-[var(--border-strong)]"
          }`}
        >
          {ledgerSide === "credits" && (
            <div className="pointer-events-none absolute inset-0 rounded-[18px] bg-[var(--accent-soft)]" />
          )}
          <div className="relative z-10 flex items-center gap-2.5 sm:gap-3">
            <div
              className={`w-8 h-8 sm:w-10 sm:h-10 rounded-[10px] sm:rounded-[12px] flex items-center justify-center border shrink-0 transition-colors ${
                ledgerSide === "credits"
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] border-[var(--border-strong)] shadow-sm"
                  : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-outer)]"
              }`}
            >
              <ArrowDownLeft size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[13.5px] sm:text-[14.5px] font-bold text-[var(--text-primary)]">Credits</span>
                {ledgerSide === "credits" && (
                  <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)]">
                    Active
                  </span>
                )}
              </div>
              <div className="text-[11px] sm:text-[11.5px] text-[var(--text-muted)]">
                {creditRows.length} inflow{creditRows.length === 1 ? "" : "s"}
              </div>
            </div>
          </div>
          <div className="relative z-10 text-[17px] sm:text-[20px] font-bold tracking-tight text-[var(--text-primary)] truncate">
            +{formatMoney(totalCredits, state.currency, state.privacy_mode)}
          </div>
        </button>
      </div>

      {/* 2. Clean Compact Filter & Action Strip (zero clutter on mobile!) */}
      <div className="m-card p-3 sm:p-4 space-y-2.5 sm:space-y-3">
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <div className="relative flex-1 min-w-[160px]">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${ledgerSide}...`}
              className="m-input w-full !h-[36px] !pl-8 !text-[13px]"
            />
          </div>

          <div className="h-[36px] p-1 rounded-[10px] bg-[var(--bg-input)] border border-[var(--border-subtle)] inline-flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setAllTime(false)}
              className={`h-full px-2.5 sm:px-3 rounded-[7px] text-[11.5px] sm:text-xs font-semibold cursor-pointer transition-colors ${
                !allTime
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {MONTHS_SHORT[activeMonth.month - 1]}
            </button>
            <button
              type="button"
              onClick={() => setAllTime(true)}
              className={`h-full px-2.5 sm:px-3 rounded-[7px] text-[11.5px] sm:text-xs font-semibold cursor-pointer transition-colors ${
                allTime
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              All
            </button>
          </div>

          {state.accounts.length > 1 && (
            <GlassSelect
              value={filterAcc}
              onChange={setFilterAcc}
              className="!h-[36px] w-[132px] sm:w-[155px] shrink-0 !text-xs"
              options={[
                { value: "all", label: "All Wallets" },
                ...state.accounts.map((a) => ({ value: a.id, label: a.name })),
              ]}
            />
          )}

          {ledgerSide === "debits" && (
            <button
              type="button"
              onClick={() => setTaxOnly((v) => !v)}
              title="Filter Business / Tax-Deductible Debits only"
              className={`w-[36px] h-[36px] rounded-[10px] flex items-center justify-center border cursor-pointer transition-colors shrink-0 ${
                taxOnly
                  ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                  : "bg-[var(--bg-input)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Briefcase size={15} />
            </button>
          )}
        </div>

        {/* Single-Row Scrollable Quick Tools Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => onOpenReceiptScanner(ledgerSide === "credits")}
            className="m-btn-secondary !h-[32px] !px-3 !text-xs whitespace-nowrap shrink-0"
            title={
              ledgerSide === "credits"
                ? "Scan payment received / credit screenshot with AI Vision"
                : "Scan receipt or UPI screenshot with AI Vision"
            }
          >
            <ScanLine size={13.5} className="text-[var(--accent)]" />
            <span>{ledgerSide === "credits" ? "Scan Credit" : "Scan"}</span>
          </button>
          <button
            type="button"
            onClick={onOpenSmartImport}
            className="m-btn-secondary !h-[32px] !px-3 !text-xs whitespace-nowrap shrink-0"
            title="Smart Bank / UPI CSV Importer"
          >
            <FileSpreadsheet size={13.5} />
            <span>Import CSV</span>
          </button>
          <button
            type="button"
            onClick={() => onExportPdf("month")}
            className="m-btn-secondary !h-[32px] !px-3 !text-xs whitespace-nowrap shrink-0"
            title="Export Monthly PDF Report"
          >
            <FileText size={13.5} />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={onExportCsv}
            className="m-btn-secondary !h-[32px] !px-3 !text-xs whitespace-nowrap shrink-0"
            title="Export to CSV"
          >
            <Download size={13.5} />
            <span>CSV</span>
          </button>
        </div>

        {/* Single-Row Horizontal Scrollable Category Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5">
          <button
            type="button"
            onClick={() => setFilterCat(null)}
            className={`h-[28px] px-3 rounded-full text-[11.5px] font-medium border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              filterCat === null
                ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            All
          </button>
          {state.categories.map((c) => {
            const active = filterCat === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setFilterCat(active ? null : c.id)}
                className={`h-[28px] px-3 rounded-full text-[11.5px] font-medium border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                    : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full border border-current/30"
                  style={{ backgroundColor: active ? "currentColor" : c.color }}
                />
                {c.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Tailored Summary Strip */}
      <div className="flex items-center gap-4 px-1 text-[13px] flex-wrap">
        <span className="text-[var(--text-muted)]">
          Showing {visibleRows.length} {ledgerSide}
        </span>
        {ledgerSide === "debits" ? (
          <>
            {totalTax > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                Deductible: {formatMoney(totalTax, state.currency, state.privacy_mode)}
              </span>
            )}
            {totalReimb > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                Reimbursable: {formatMoney(totalReimb, state.currency, state.privacy_mode)}
              </span>
            )}
          </>
        ) : (
          <span className="font-semibold text-[var(--text-secondary)]">
            Net Balance (Credits − Debits):{" "}
            {formatMoney(totalCredits - totalDebits, state.currency, state.privacy_mode)}
          </span>
        )}
      </div>

      {/* 4. Transaction Rows */}
      <div className="space-y-2">
        {visibleRows.length === 0 ? (
          <div className="m-card p-10 text-center text-sm text-[var(--text-muted)]">
            No {ledgerSide} logged yet — click the bottom-right{" "}
            <strong className="text-[var(--text-primary)]">Record Entry</strong> button to log a{" "}
            {ledgerSide === "debits" ? "debit" : "credit"}.
          </div>
        ) : (
          visibleRows.map((e) => {
            const cat = catMap.get(e.category_id);
            const acc = accMap.get(e.account_id || "acc_main");
            return (
              <div
                key={e.id}
                className="m-row-card p-3.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 hover:border-[var(--border-strong)] transition-colors"
              >
                {/* Top / Left Content */}
                <div className="min-w-0 flex-1 space-y-1.5">
                  {/* Line 1: Title + Mobile Right-Aligned Amount */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/20 sm:hidden"
                        style={{ backgroundColor: cat?.color ?? "#94a3b8" }}
                      />
                      <span className="text-[14.5px] sm:text-[14px] font-semibold text-[var(--text-primary)] truncate">
                        {e.title}
                      </span>
                      {e.linked_item_id && (
                        <span
                          title="Synced from Collection"
                          className="text-[var(--accent)] shrink-0"
                        >
                          <Layers size={13} />
                        </span>
                      )}
                    </div>

                    <span
                      className={`text-[15px] font-bold shrink-0 sm:hidden ${
                        e.amount > 0 ? "text-[var(--green)]" : "text-[var(--text-primary)]"
                      }`}
                    >
                      {e.amount > 0 ? "+" : ""}
                      {formatMoney(e.amount, state.currency, state.privacy_mode)}
                    </span>
                  </div>

                  {/* Line 2: Category Pill, Tags & Metadata */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-secondary)] shrink-0">
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: cat?.color ?? "#94a3b8" }}
                      />
                      {cat?.name ?? "Other"}
                    </span>
                    {e.project && (
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                        {e.project}
                      </span>
                    )}
                    {e.tax_deductible && (
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[var(--accent-soft)] border border-[var(--border-strong)] text-[var(--accent)]">
                        Deductible
                      </span>
                    )}
                    {e.reimbursable && (
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                        Reimbursable
                      </span>
                    )}
                    <span className="text-[11px] text-[var(--text-muted)] truncate">
                      {formatIntDatePretty(e.date)}
                      {acc ? ` • ${acc.name}` : ""}
                      {e.notes ? ` • ${e.notes}` : ""}
                    </span>
                  </div>
                </div>

                {/* Bottom / Right Action Bar */}
                <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t border-[var(--border-subtle)] sm:border-t-0 shrink-0">
                  <span
                    className={`hidden sm:inline text-[15px] font-bold mr-2 ${
                      e.amount > 0 ? "text-[var(--green)]" : "text-[var(--text-primary)]"
                    }`}
                  >
                    {e.amount > 0 ? "+" : ""}
                    {formatMoney(e.amount, state.currency, state.privacy_mode)}
                  </span>

                  <div className="flex items-center gap-1.5 w-full sm:w-auto justify-end">
                    {ledgerSide === "debits" && (
                      <button
                        type="button"
                        onClick={() => onToggleTax(e)}
                        title="Toggle Business / Tax-Deductible"
                        className={`h-[32px] sm:w-[32px] px-2.5 sm:px-0 rounded-[9px] inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold border cursor-pointer transition-colors mr-auto sm:mr-0 ${
                          e.tax_deductible
                            ? "bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]"
                            : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <Briefcase size={13.5} />
                        <span className="sm:hidden">
                          {e.tax_deductible ? "Deductible" : "Tax"}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditExpense(e)}
                      title="Edit"
                      className="m-icon-btn !w-[32px] !h-[32px]"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteExpense(e.id)}
                      title="Delete"
                      className="m-icon-btn !w-[32px] !h-[32px] hover:!text-[var(--red)]"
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
