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
  SlidersHorizontal,
  X,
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
  const [filtersOpen, setFiltersOpen] = useState(false);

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

  const activeFilterCount =
    (filterCat ? 1 : 0) +
    (filterAcc !== "all" ? 1 : 0) +
    (ledgerSide === "debits" && taxOnly ? 1 : 0);

  const visibleRows = ledgerSide === "debits" ? debitRows : creditRows;

  return (
    <div className="space-y-4 pb-24">
      {/* 1. Quiet Two-Part Switcher: Debits | Credits */}
      <div className="grid grid-cols-2 gap-3 items-stretch">
        <button
          type="button"
          onClick={() => onChangeLedgerSide("debits")}
          className={`p-3.5 sm:p-4 rounded-[16px] m-card text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer transition-colors ${
            ledgerSide === "debits"
              ? "!border-[var(--accent)]/60 bg-[var(--accent-soft)]"
              : "opacity-70 hover:opacity-100 hover:!border-[var(--border-strong)]"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 ${
                ledgerSide === "debits"
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                  : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
              }`}
            >
              <ArrowUpRight size={15} />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[var(--text-primary)] leading-tight">
                Debits
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                {debitRows.length} outflow{debitRows.length === 1 ? "" : "s"}
              </div>
            </div>
          </div>
          <div className="text-[17px] sm:text-[20px] font-semibold tracking-tight text-[var(--text-primary)] truncate tabular-nums">
            {formatMoney(totalDebits, state.currency, state.privacy_mode)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onChangeLedgerSide("credits")}
          className={`p-3.5 sm:p-4 rounded-[16px] m-card text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer transition-colors ${
            ledgerSide === "credits"
              ? "!border-[var(--accent)]/60 bg-[var(--accent-soft)]"
              : "opacity-70 hover:opacity-100 hover:!border-[var(--border-strong)]"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 ${
                ledgerSide === "credits"
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                  : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
              }`}
            >
              <ArrowDownLeft size={15} />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[var(--text-primary)] leading-tight">
                Credits
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                {creditRows.length} inflow{creditRows.length === 1 ? "" : "s"}
              </div>
            </div>
          </div>
          <div className="text-[17px] sm:text-[20px] font-semibold tracking-tight text-[var(--green)] truncate tabular-nums">
            +{formatMoney(totalCredits, state.currency, state.privacy_mode)}
          </div>
        </button>
      </div>

      {/* 2. Calm Single-Bar Toolbar + Expandable Filters Drawer */}
      <div className="m-card p-3 sm:p-3.5 space-y-2.5">
        <div className="flex items-center gap-2 flex-wrap">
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
              className={`h-full px-2.5 rounded-[7px] text-xs font-medium cursor-pointer transition-colors ${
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
              className={`h-full px-2.5 rounded-[7px] text-xs font-medium cursor-pointer transition-colors ${
                allTime
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              All
            </button>
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            className={`h-[36px] px-3 rounded-[10px] text-xs font-medium inline-flex items-center gap-1.5 border cursor-pointer shrink-0 transition-colors ${
              filtersOpen || activeFilterCount > 0
                ? "bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]"
                : "bg-[var(--bg-elevated)] border-[var(--border-outer)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <SlidersHorizontal size={13.5} />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-[var(--accent)] text-white tabular-nums">
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* Compact Contextual Actions */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => onOpenReceiptScanner(ledgerSide === "credits")}
              className="m-btn-secondary !h-[36px] !px-3 !text-xs whitespace-nowrap shrink-0"
              title={
                ledgerSide === "credits"
                  ? "Scan payment received screenshot into Credits"
                  : "Scan receipt photo or UPI bill into Debits"
              }
            >
              <ScanLine size={13.5} className="text-[var(--accent)]" />
              <span>{ledgerSide === "credits" ? "Scan Credit" : "Scan Receipt"}</span>
            </button>
            <button
              type="button"
              onClick={onOpenSmartImport}
              className="m-btn-secondary !h-[36px] !px-3 !text-xs whitespace-nowrap shrink-0"
              title={`Import CSV into ${ledgerSide === "debits" ? "Debits" : "Credits"}`}
            >
              <FileSpreadsheet size={13.5} />
              <span>Import CSV</span>
            </button>
            <button
              type="button"
              onClick={() => onExportPdf("month")}
              className="m-icon-btn !w-[36px] !h-[36px] !bg-[var(--bg-elevated)] !border-[var(--border-outer)] shrink-0"
              title="Export PDF report"
            >
              <FileText size={14} />
            </button>
            <button
              type="button"
              onClick={onExportCsv}
              className="m-icon-btn !w-[36px] !h-[36px] !bg-[var(--bg-elevated)] !border-[var(--border-outer)] shrink-0"
              title="Export CSV"
            >
              <Download size={14} />
            </button>
          </div>
        </div>

        {/* Collapsible Secondary Filters (keeps default Ledger screen clean!) */}
        {filtersOpen && (
          <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              {state.accounts.length > 1 && (
                <GlassSelect
                  value={filterAcc}
                  onChange={setFilterAcc}
                  className="!h-[32px] w-[150px] !text-xs"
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
                  className={`h-[32px] px-3 rounded-[9px] text-xs font-medium inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
                    taxOnly
                      ? "bg-[var(--accent-btn)] border-transparent text-[var(--accent-btn-fg)]"
                      : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Briefcase size={13} />
                  <span>Tax-Deductible Only</span>
                </button>
              )}
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterCat(null);
                    setFilterAcc("all");
                    setTaxOnly(false);
                  }}
                  className="h-[32px] px-2.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <X size={12} />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5">
              <button
                type="button"
                onClick={() => setFilterCat(null)}
                className={`h-[28px] px-3 rounded-full text-[11.5px] font-medium border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  filterCat === null
                    ? "bg-[var(--accent-btn)] border-transparent text-[var(--accent-btn-fg)]"
                    : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                All Categories
              </button>
              {state.categories
                .filter((c) =>
                  ledgerSide === "debits" ? c.name.toLowerCase() !== "income" : true
                )
                .map((c) => {
                  const active = filterCat === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setFilterCat(active ? null : c.id)}
                      className={`h-[28px] px-3 rounded-full text-[11.5px] font-medium border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? "bg-[var(--accent-btn)] border-transparent text-[var(--accent-btn-fg)]"
                          : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: active ? "currentColor" : c.color }}
                      />
                      {c.name}
                    </button>
                  );
                })}
            </div>
          </div>
        )}
      </div>

      {/* 3. Quiet Meta Row */}
      <div className="flex items-center justify-between gap-3 px-1 text-xs text-[var(--text-muted)] tabular-nums flex-wrap">
        <span>
          {visibleRows.length} {ledgerSide === "debits" ? "debit" : "credit"}
          {visibleRows.length === 1 ? "" : "s"}
          {!allTime ? ` in ${MONTHS_SHORT[activeMonth.month - 1]} ${activeMonth.year}` : " (all time)"}
        </span>
        {ledgerSide === "debits" && totalTax > 0 && (
          <span className="text-[var(--accent)] font-medium">
            Deductible: {formatMoney(totalTax, state.currency, state.privacy_mode)}
          </span>
        )}
        {ledgerSide === "credits" && (
          <span className="text-[var(--text-secondary)] font-medium">
            Net: {formatMoney(totalCredits - totalDebits, state.currency, state.privacy_mode)}
          </span>
        )}
      </div>

      {/* 4. Streamlined Transaction Rows */}
      <div className="space-y-1.5">
        {visibleRows.length === 0 ? (
          <div className="m-card p-10 text-center text-sm text-[var(--text-muted)]">
            No {ledgerSide} recorded for this period. Tap{" "}
            <strong className="font-medium text-[var(--text-primary)]">Record Entry</strong> to add one.
          </div>
        ) : (
          visibleRows.map((e) => {
            const cat = catMap.get(e.category_id);
            const acc = accMap.get(e.account_id || "acc_main");
            return (
              <div
                key={e.id}
                className="m-row-card px-3.5 py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: cat?.color ?? "#687080" }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[14px] font-medium text-[var(--text-primary)] truncate">
                        {e.title}
                      </span>
                      {e.linked_item_id && (
                        <span title="Synced from Collection" className="text-[var(--accent)] shrink-0">
                          <Layers size={12.5} />
                        </span>
                      )}
                      {e.tax_deductible && ledgerSide === "debits" && (
                        <span className="hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] font-medium bg-[var(--accent-soft)] text-[var(--accent)] shrink-0">
                          Tax
                        </span>
                      )}
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)] truncate mt-0.5 tabular-nums">
                      {[
                        cat?.name ?? "Other",
                        formatIntDatePretty(e.date),
                        acc && state.accounts.length > 1 ? acc.name : "",
                        e.project || "",
                        e.notes && e.notes !== "Imported CSV" ? e.notes : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`text-[14.5px] font-semibold tabular-nums mr-1 ${
                      e.amount > 0 ? "text-[var(--green)]" : "text-[var(--text-primary)]"
                    }`}
                  >
                    {e.amount > 0 ? "+" : ""}
                    {formatMoney(e.amount, state.currency, state.privacy_mode)}
                  </span>

                  {ledgerSide === "debits" && (
                    <button
                      type="button"
                      onClick={() => onToggleTax(e)}
                      title={e.tax_deductible ? "Remove Tax-Deductible" : "Mark Tax-Deductible"}
                      className={`hidden sm:inline-flex w-[30px] h-[30px] rounded-[8px] items-center justify-center border cursor-pointer transition-colors ${
                        e.tax_deductible
                          ? "bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]"
                          : "border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Briefcase size={13} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onEditExpense(e)}
                    title="Edit"
                    className="m-icon-btn !w-[30px] !h-[30px]"
                  >
                    <Pencil size={13.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteExpense(e.id)}
                    title="Delete"
                    className="m-icon-btn !w-[30px] !h-[30px] hover:!text-[var(--red)]"
                  >
                    <Trash2 size={13.5} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});
