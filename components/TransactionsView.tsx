"use client";

import React, { useMemo, useState } from "react";
import {
  Search,
  Briefcase,
  Download,
  Upload,
  Pencil,
  Trash2,
  Layers,
  ArrowDownLeft,
  ArrowUpRight,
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
  onEditExpense: (e: Expense) => void;
  onDeleteExpense: (id: string) => Promise<void>;
  onToggleTax: (e: Expense) => Promise<void>;
  onExportCsv: () => Promise<void>;
  onImportCsv: () => Promise<void>;
}

export function TransactionsView({
  state,
  activeMonth,
  onEditExpense,
  onDeleteExpense,
  onToggleTax,
  onExportCsv,
  onImportCsv,
}: TransactionsViewProps) {
  // Default view is Debits (Requirement #6)
  const [ledgerSide, setLedgerSide] = useState<"debits" | "credits">("debits");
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
      {/* 1. Prominent Two-Part Switcher: Debits (Default) | Credits */}
      <div className="grid grid-cols-2 gap-3 items-stretch">
        <button
          type="button"
          onClick={() => setLedgerSide("debits")}
          className={`p-4 rounded-[14px] border text-left flex items-center justify-between cursor-pointer transition-all ${
            ledgerSide === "debits"
              ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)] shadow-md"
              : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-[10px] flex items-center justify-center ${
                ledgerSide === "debits"
                  ? "bg-current/15"
                  : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
              }`}
            >
              <ArrowUpRight size={18} />
            </div>
            <div>
              <div className="text-[14px] font-bold">Debits</div>
              <div
                className={`text-[11.5px] ${
                  ledgerSide === "debits" ? "opacity-75" : "text-[var(--text-muted)]"
                }`}
              >
                {debitRows.length} outflow{debitRows.length === 1 ? "" : "s"}
              </div>
            </div>
          </div>
          <div className="text-[19px] font-bold">
            {formatMoney(totalDebits, state.currency, state.privacy_mode)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setLedgerSide("credits")}
          className={`p-4 rounded-[14px] border text-left flex items-center justify-between cursor-pointer transition-all ${
            ledgerSide === "credits"
              ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)] shadow-md"
              : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-[10px] flex items-center justify-center ${
                ledgerSide === "credits"
                  ? "bg-current/15"
                  : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
              }`}
            >
              <ArrowDownLeft size={18} />
            </div>
            <div>
              <div className="text-[14px] font-bold">Credits</div>
              <div
                className={`text-[11.5px] ${
                  ledgerSide === "credits" ? "opacity-75" : "text-[var(--text-muted)]"
                }`}
              >
                {creditRows.length} inflow{creditRows.length === 1 ? "" : "s"}
              </div>
            </div>
          </div>
          <div className="text-[19px] font-bold">
            +{formatMoney(totalCredits, state.currency, state.privacy_mode)}
          </div>
        </button>
      </div>

      {/* 2. Unified Symmetrical Filter Bar */}
      <div className="m-card p-4 space-y-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${ledgerSide}, project, client or notes...`}
              className="m-input w-full !pl-9"
            />
          </div>

          <div className="h-[38px] p-1 rounded-[10px] bg-[var(--bg-input)] border border-[var(--border-subtle)] inline-flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setAllTime(false)}
              className={`h-full px-3 rounded-[7px] text-xs font-semibold cursor-pointer transition-colors ${
                !allTime
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {MONTHS_SHORT[activeMonth.month - 1]} {activeMonth.year}
            </button>
            <button
              type="button"
              onClick={() => setAllTime(true)}
              className={`h-full px-3 rounded-[7px] text-xs font-semibold cursor-pointer transition-colors ${
                allTime
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              All Time
            </button>
          </div>

          {state.accounts.length > 1 && (
            <select
              value={filterAcc}
              onChange={(e) => setFilterAcc(e.target.value)}
              className="m-input w-[150px] shrink-0 cursor-pointer"
            >
              <option value="all" className="bg-[#111216] text-white">
                All Wallets
              </option>
              {state.accounts.map((a) => (
                <option key={a.id} value={a.id} className="bg-[#111216] text-white">
                  {a.name}
                </option>
              ))}
            </select>
          )}

          {ledgerSide === "debits" && (
            <button
              type="button"
              onClick={() => setTaxOnly((v) => !v)}
              title="Filter Business / Tax-Deductible Debits only"
              className={`w-[38px] h-[38px] rounded-[10px] flex items-center justify-center border cursor-pointer transition-colors shrink-0 ${
                taxOnly
                  ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                  : "bg-[var(--bg-input)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Briefcase size={16} />
            </button>
          )}

          <div className="flex items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={onImportCsv}
              className="m-btn-secondary"
              title="Import CSV statement"
            >
              <Upload size={15} />
              <span>Import CSV</span>
            </button>
            <button
              type="button"
              onClick={onExportCsv}
              className="m-btn-secondary"
              title="Export to CSV"
            >
              <Download size={15} />
              <span>Export</span>
            </button>
          </div>
        </div>

        {/* Category Filter Chips */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setFilterCat(null)}
            className={`h-[30px] px-3 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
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
                className={`h-[30px] px-3 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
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
            <strong className="text-[var(--text-primary)]">+ Add</strong> button to record a{" "}
            {ledgerSide === "debits" ? "debit" : "credit"}.
          </div>
        ) : (
          visibleRows.map((e) => {
            const cat = catMap.get(e.category_id);
            const acc = accMap.get(e.account_id || "acc_main");
            return (
              <div
                key={e.id}
                className="m-card px-4 py-3 flex items-center justify-between gap-4 hover:border-[var(--border-strong)] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] shrink-0">
                    <span
                      className="w-2 h-2 rounded-full border border-[var(--border-strong)]"
                      style={{ backgroundColor: cat?.color ?? "#94a3b8" }}
                    />
                    {cat?.name ?? "Other"}
                  </span>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                        {e.title}
                      </span>
                      {e.linked_item_id && (
                        <span
                          title="Synced from Collection"
                          className="text-[var(--text-secondary)]"
                        >
                          <Layers size={13} />
                        </span>
                      )}
                      {e.project && (
                        <span className="px-2 py-0.5 rounded-md text-[10.5px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                          {e.project}
                        </span>
                      )}
                      {e.tax_deductible && (
                        <span className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-[var(--accent-soft)] border border-[var(--border-strong)] text-[var(--text-primary)]">
                          Deductible
                        </span>
                      )}
                      {e.reimbursable && (
                        <span className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                          Reimbursable
                        </span>
                      )}
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                      {formatIntDatePretty(e.date)}
                      {acc ? `  •  ${acc.name}` : ""}
                      {e.notes ? `  •  ${e.notes}` : ""}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[15px] font-bold mr-2 text-[var(--text-primary)]">
                    {e.amount > 0 ? "+" : ""}
                    {formatMoney(e.amount, state.currency, state.privacy_mode)}
                  </span>
                  {ledgerSide === "debits" && (
                    <button
                      type="button"
                      onClick={() => onToggleTax(e)}
                      title="Toggle Business / Tax-Deductible"
                      className={`m-icon-btn ${
                        e.tax_deductible
                          ? "!text-[var(--text-primary)] !bg-[var(--bg-elevated)]"
                          : ""
                      }`}
                    >
                      <Briefcase size={15} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onEditExpense(e)}
                    title="Edit"
                    className="m-icon-btn"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteExpense(e.id)}
                    title="Delete"
                    className="m-icon-btn hover:!text-[var(--red)]"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
