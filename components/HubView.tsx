"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  FileText,
  Calculator,
  Wallet,
  Plus,
  Check,
  Trash2,
  Download,
  Printer,
  Scale,
  Undo2,
  Pencil,
} from "lucide-react";
import {
  Account,
  AccountType,
  AppStatePayload,
  Expense,
  Invoice,
  InvoiceStatus,
  MonthKey,
  MONTHS_SHORT,
  formatIntDateIso,
  formatIntDatePretty,
  formatMoney,
  monthEndDate,
  monthStartDate,
  parseIsoDate,
  parseMoneyInput,
  todayIntDate,
} from "@/lib/types";

type HubTab = "invoices" | "tax_pnl" | "accounts_calc";

interface HubViewProps {
  state: AppStatePayload;
  activeMonth: MonthKey;
  onUpsertInvoice: (inv: Invoice) => Promise<void>;
  onDeleteInvoice: (id: string) => Promise<void>;
  onMarkInvoicePaid: (id: string) => Promise<void>;
  onUnmarkInvoicePaid: (id: string) => Promise<void>;
  onExportInvoiceHtml: (id: string) => Promise<void>;
  onSetTaxRate: (pct: number) => Promise<void>;
  onExportTaxCsv: (year: number) => Promise<void>;
  onUpsertAccount: (acc: Account) => Promise<void>;
  onDeleteAccount: (id: string) => Promise<void>;
  onLogQuickExpense: (exp: Expense) => Promise<void>;
  onError: (msg: string) => void;
}

export function HubView({
  state,
  activeMonth,
  onUpsertInvoice,
  onDeleteInvoice,
  onMarkInvoicePaid,
  onUnmarkInvoicePaid,
  onExportInvoiceHtml,
  onSetTaxRate,
  onExportTaxCsv,
  onUpsertAccount,
  onDeleteAccount,
  onLogQuickExpense,
  onError,
}: HubViewProps) {
  const [subTab, setSubTab] = useState<HubTab>("invoices");

  // Invoice form (create + edit)
  const [editingInvId, setEditingInvId] = useState<string | null>(null);
  const [invClient, setInvClient] = useState("");
  const [invProject, setInvProject] = useState("");
  const [invAmt, setInvAmt] = useState("");
  const [invDue, setInvDue] = useState(() => formatIntDateIso(todayIntDate()));
  const [invStatus, setInvStatus] = useState<InvoiceStatus>("Sent");

  // P&L period toggle + smooth local tax rate slider (zero lag while dragging!)
  const [pnlScope, setPnlScope] = useState<"year" | "month">("year");
  const [localTaxRate, setLocalTaxRate] = useState<number>(state.tax_rate_pct);
  useEffect(() => {
    setLocalTaxRate(state.tax_rate_pct);
  }, [state.tax_rate_pct]);

  // Account form (create + edit)
  const [editingAccId, setEditingAccId] = useState<string | null>(null);
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState<AccountType>("Bank");
  const [accBal, setAccBal] = useState("0.00");

  // Universal Calculators (safe numeric parsing)
  const [splitDesc, setSplitDesc] = useState("Team Lunch");
  const [splitTotal, setSplitTotal] = useState("120.00");
  const [splitPeople, setSplitPeople] = useState("3");
  const [splitTip, setSplitTip] = useState("10");
  const [splitLogged, setSplitLogged] = useState(false);

  const [marginCost, setMarginCost] = useState("45.00");
  const [marginPrice, setMarginPrice] = useState("89.00");

  const [runwayCash, setRunwayCash] = useState("25000");
  const [runwayBurn, setRunwayBurn] = useState("3200");

  const year = activeMonth.year;
  const pStart = pnlScope === "year" ? year * 10000 + 101 : monthStartDate(activeMonth);
  const pEnd = pnlScope === "year" ? year * 10000 + 1231 : monthEndDate(activeMonth);
  const scopeLabel =
    pnlScope === "year" ? `${year}` : `${MONTHS_SHORT[activeMonth.month - 1]} ${year}`;

  // P&L & Tax Calculations
  const pnl = useMemo(() => {
    const scoped = state.expenses.filter((e) => e.date >= pStart && e.date <= pEnd);
    const revenue = scoped.filter((e) => e.amount > 0).reduce((a, e) => a + e.amount, 0);
    const expenses = scoped.filter((e) => e.amount < 0).reduce((a, e) => a + -e.amount, 0);
    const deductible = scoped
      .filter((e) => e.tax_deductible && e.amount < 0)
      .reduce((a, e) => a + -e.amount, 0);
    const reimbursable = scoped
      .filter((e) => e.reimbursable && e.amount < 0)
      .reduce((a, e) => a + -e.amount, 0);
    const netProfit = revenue - expenses;
    const taxableIncome = Math.max(0, revenue - deductible);
    const estTax = Math.round(taxableIncome * (localTaxRate / 100));
    const postTax = netProfit - estTax;
    const marginPct = revenue > 0 ? (netProfit / revenue) * 100 : 0;

    const byProject = new Map<string, { income: number; spent: number }>();
    for (const e of scoped) {
      const key = e.project?.trim() || "General / Unassigned";
      const cur = byProject.get(key) ?? { income: 0, spent: 0 };
      if (e.amount >= 0) cur.income += e.amount;
      else cur.spent += -e.amount;
      byProject.set(key, cur);
    }

    return {
      revenue,
      expenses,
      deductible,
      reimbursable,
      netProfit,
      taxableIncome,
      estTax,
      postTax,
      marginPct,
      projects: Array.from(byProject.entries()).sort(
        (a, b) => b[1].income + b[1].spent - (a[1].income + a[1].spent)
      ),
    };
  }, [state.expenses, pStart, pEnd, localTaxRate]);

  // Live Account Balances — fixes blank account_id attribution to acc_main!
  const accountBalances = useMemo(() => {
    return state.accounts.map((acc) => {
      const delta = state.expenses
        .filter((e) => {
          const aid = e.account_id || "acc_main";
          return aid === acc.id;
        })
        .reduce((a, e) => a + e.amount, 0);
      return { ...acc, liveBalance: acc.opening_balance + delta };
    });
  }, [state.accounts, state.expenses]);

  const totalNetWorth = accountBalances.reduce((a, x) => a + x.liveBalance, 0);

  const resetInvoiceForm = () => {
    setEditingInvId(null);
    setInvClient("");
    setInvProject("");
    setInvAmt("");
    setInvDue(formatIntDateIso(todayIntDate()));
    setInvStatus("Sent");
  };

  const handleSaveInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = invClient.trim();
    const amt = parseMoneyInput(invAmt);
    const due = parseIsoDate(invDue);
    if (!client) {
      onError("Enter a client or customer name for the invoice.");
      return;
    }
    if (amt === null || amt <= 0) {
      onError("Enter a valid positive invoice amount (e.g. 1500.00).");
      return;
    }
    if (!due) {
      onError("Use YYYY-MM-DD format for the due date.");
      return;
    }

    const existing = editingInvId
      ? state.invoices.find((i) => i.id === editingInvId)
      : null;
    const invNum =
      existing?.invoice_number ??
      `INV-${year}-${String(state.invoices.length + 1).padStart(3, "0")}`;

    await onUpsertInvoice({
      id: existing?.id ?? crypto.randomUUID(),
      invoice_number: invNum,
      client_name: client,
      project: invProject.trim(),
      amount: amt,
      due_date: due,
      status: existing?.status === "Paid" ? "Paid" : invStatus,
      notes: existing?.notes ?? "",
      linked_expense_id: existing?.linked_expense_id ?? null,
    });
    resetInvoiceForm();
  };

  const resetAccForm = () => {
    setEditingAccId(null);
    setAccName("");
    setAccType("Bank");
    setAccBal("0.00");
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = accName.trim();
    if (!name) {
      onError("Enter an account or wallet name.");
      return;
    }
    const bal = parseMoneyInput(accBal);
    if (bal === null) {
      onError("Enter a valid opening balance (e.g. 5000.00).");
      return;
    }
    await onUpsertAccount({
      id: editingAccId ?? crypto.randomUUID(),
      name,
      account_type: accType,
      opening_balance: bal,
      notes: "",
    });
    resetAccForm();
  };

  // Safe calculator math (zero NaN / Infinity)
  const splitNum = Math.max(1, Math.floor(Number(splitPeople) || 1));
  const splitBaseCents = Math.max(0, parseMoneyInput(splitTotal) ?? 0);
  const splitTipPct = Math.max(0, Number(splitTip) || 0);
  const splitWithTipCents = Math.round(splitBaseCents * (1 + splitTipPct / 100));
  const perPersonCents = Math.round(splitWithTipCents / splitNum);

  const costCents = Math.max(0, parseMoneyInput(marginCost) ?? 0);
  const priceCents = Math.max(0, parseMoneyInput(marginPrice) ?? 0);
  const unitProfitCents = priceCents - costCents;
  const grossMarginPct = priceCents > 0 ? (unitProfitCents / priceCents) * 100 : 0;
  const markupPct = costCents > 0 ? (unitProfitCents / costCents) * 100 : 0;

  const cashCents = Math.max(0, parseMoneyInput(runwayCash) ?? 0);
  const burnCents = Math.max(0, parseMoneyInput(runwayBurn) ?? 0);
  const runwayMonths = burnCents > 0 ? cashCents / burnCents : 0;

  const totalInvoiced = state.invoices.reduce((a, i) => a + i.amount, 0);
  const totalCollected = state.invoices
    .filter((i) => i.status === "Paid")
    .reduce((a, i) => a + i.amount, 0);
  const totalOutstanding = totalInvoiced - totalCollected;

  return (
    <div className="space-y-4 pb-24">
      {/* Sub-tab Segmented Bar */}
      <div className="h-[42px] p-1 rounded-[12px] bg-[var(--bg-card)] border border-[var(--border-subtle)] inline-flex items-center gap-1">
        {(
          [
            ["invoices", "Invoices & Receivables", FileText],
            ["tax_pnl", "P&L & Tax Report", Scale],
            ["accounts_calc", "Accounts & Calculators", Calculator],
          ] as [HubTab, string, React.ComponentType<{ size?: number }>][]
        ).map(([id, label, Icon]) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`h-full px-4 rounded-[9px] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                active
                  ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] shadow-sm"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: INVOICES & RECEIVABLES */}
      {subTab === "invoices" && (
        <div className="space-y-3.5">
          <div className="grid grid-cols-3 gap-3.5 items-stretch">
            <div className="m-card p-5 min-h-[110px] flex flex-col justify-between">
              <span className="text-xs text-[var(--text-secondary)]">Total Invoiced</span>
              <span className="text-2xl font-bold">
                {formatMoney(totalInvoiced, state.currency, state.privacy_mode)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                {state.invoices.length} invoice(s)
              </span>
            </div>
            <div className="m-card p-5 min-h-[110px] flex flex-col justify-between">
              <span className="text-xs text-[var(--text-secondary)]">Collected (Paid)</span>
              <span className="text-2xl font-bold">
                {formatMoney(totalCollected, state.currency, state.privacy_mode)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">Synced to Credits</span>
            </div>
            <div className="m-card p-5 min-h-[110px] flex flex-col justify-between">
              <span className="text-xs text-[var(--text-secondary)]">Outstanding Receivables</span>
              <span className="text-2xl font-bold">
                {formatMoney(totalOutstanding, state.currency, state.privacy_mode)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">Awaiting settlement</span>
            </div>
          </div>

          <form onSubmit={handleSaveInvoice} className="m-card px-4 py-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <input
                type="text"
                value={invClient}
                onChange={(e) => setInvClient(e.target.value)}
                placeholder="Client / Customer / Organization..."
                className="m-input flex-1 min-w-[170px]"
              />
              <input
                type="text"
                value={invProject}
                onChange={(e) => setInvProject(e.target.value)}
                placeholder="Project / Service"
                className="m-input w-[160px]"
              />
              <input
                type="text"
                value={invAmt}
                onChange={(e) => setInvAmt(e.target.value)}
                placeholder="Amount"
                className="m-input w-[105px]"
              />
              <input
                type="text"
                value={invDue}
                onChange={(e) => setInvDue(e.target.value)}
                placeholder="YYYY-MM-DD"
                className="m-input w-[118px]"
              />
              <select
                value={invStatus}
                onChange={(e) => setInvStatus(e.target.value as InvoiceStatus)}
                className="m-input w-[105px] cursor-pointer"
              >
                {(["Draft", "Sent", "Overdue"] as InvoiceStatus[]).map((st) => (
                  <option key={st} value={st} className="bg-[#111216] text-white">
                    {st}
                  </option>
                ))}
              </select>
              {editingInvId && (
                <button type="button" onClick={resetInvoiceForm} className="m-btn-secondary">
                  Cancel
                </button>
              )}
              <button type="submit" className="m-btn-primary shrink-0">
                {editingInvId ? <Check size={15} /> : <Plus size={15} />}
                <span>{editingInvId ? "Update" : "Create Invoice"}</span>
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {state.invoices.length === 0 ? (
              <div className="m-card p-10 text-center text-sm text-[var(--text-muted)]">
                No invoices yet. Create client invoices, export printable HTML/PDF statements, and 1-click mark paid to auto-log a Credit transaction.
              </div>
            ) : (
              state.invoices.map((inv) => (
                <div
                  key={inv.id}
                  className="m-card px-4 py-3 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 ${
                        inv.status === "Paid"
                          ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                          : inv.status === "Overdue"
                          ? "bg-[var(--red-soft)] text-[var(--red)]"
                          : "bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {inv.status}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold truncate">
                        {inv.invoice_number} — {inv.client_name}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                        {inv.project ? `${inv.project}  •  ` : ""}Due{" "}
                        {formatIntDatePretty(inv.due_date)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[15px] font-bold mr-2">
                      {formatMoney(inv.amount, state.currency, state.privacy_mode)}
                    </span>
                    {inv.status !== "Paid" ? (
                      <button
                        type="button"
                        onClick={() => onMarkInvoicePaid(inv.id)}
                        className="m-btn-primary !h-[34px] !px-3 !text-xs"
                        title="Mark Paid & log Credit automatically"
                      >
                        <Check size={14} />
                        <span>Mark Paid</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onUnmarkInvoicePaid(inv.id)}
                        className="m-icon-btn"
                        title="Undo Paid status & remove linked Credit"
                      >
                        <Undo2 size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingInvId(inv.id);
                        setInvClient(inv.client_name);
                        setInvProject(inv.project);
                        setInvAmt((inv.amount / 100).toFixed(2));
                        setInvDue(formatIntDateIso(inv.due_date));
                        setInvStatus(inv.status === "Paid" ? "Sent" : inv.status);
                      }}
                      className="m-icon-btn"
                      title="Edit invoice"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onExportInvoiceHtml(inv.id)}
                      className="m-icon-btn"
                      title="Export Printable HTML / PDF Invoice"
                    >
                      <Printer size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteInvoice(inv.id)}
                      className="m-icon-btn hover:!text-[var(--red)]"
                      title="Delete invoice"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: P&L & TAX ESTIMATOR */}
      {subTab === "tax_pnl" && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="h-[36px] p-1 rounded-[10px] bg-[var(--bg-card)] border border-[var(--border-subtle)] inline-flex items-center">
              <button
                type="button"
                onClick={() => setPnlScope("month")}
                className={`h-full px-3 rounded-[7px] text-xs font-semibold cursor-pointer transition-colors ${
                  pnlScope === "month"
                    ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                {MONTHS_SHORT[activeMonth.month - 1]} {year}
              </button>
              <button
                type="button"
                onClick={() => setPnlScope("year")}
                className={`h-full px-3 rounded-[7px] text-xs font-semibold cursor-pointer transition-colors ${
                  pnlScope === "year"
                    ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Full Year {year}
              </button>
            </div>

            <button
              type="button"
              onClick={() => onExportTaxCsv(year)}
              className="m-btn-primary !h-[36px] !text-xs"
            >
              <Download size={14} />
              <span>Export {year} Accountant CSV</span>
            </button>
          </div>

          <div className="grid grid-cols-4 gap-3.5 items-stretch">
            <div className="m-card p-4 min-h-[108px] flex flex-col justify-between">
              <span className="text-xs text-[var(--text-secondary)]">{scopeLabel} Credits</span>
              <span className="text-xl font-bold">
                {formatMoney(pnl.revenue, state.currency, state.privacy_mode)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">Gross inflows</span>
            </div>
            <div className="m-card p-4 min-h-[108px] flex flex-col justify-between">
              <span className="text-xs text-[var(--text-secondary)]">{scopeLabel} Debits</span>
              <span className="text-xl font-bold">
                {formatMoney(pnl.expenses, state.currency, state.privacy_mode)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                Deductible: {formatMoney(pnl.deductible, state.currency, state.privacy_mode)}
              </span>
            </div>
            <div className="m-card p-4 min-h-[108px] flex flex-col justify-between">
              <span className="text-xs text-[var(--text-secondary)]">Net Profit &amp; Margin</span>
              <span
                className={`text-xl font-bold ${
                  pnl.netProfit < 0 ? "text-[var(--red)]" : "text-[var(--text-primary)]"
                }`}
              >
                {formatMoney(pnl.netProfit, state.currency, state.privacy_mode)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                {pnl.marginPct.toFixed(1)}% margin
              </span>
            </div>
            <div className="m-card p-4 min-h-[108px] flex flex-col justify-between">
              <span className="text-xs text-[var(--text-secondary)]">
                Est. Tax ({localTaxRate}%)
              </span>
              <span className="text-xl font-bold">
                {formatMoney(pnl.estTax, state.currency, state.privacy_mode)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                Post-tax: {formatMoney(pnl.postTax, state.currency, state.privacy_mode)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5 items-stretch">
            <div className="m-card p-5 space-y-4 min-h-[240px]">
              <h3 className="text-[15px] font-bold">Estimated Tax Rate</h3>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">Effective Tax Rate</span>
                  <span className="font-bold text-[var(--text-primary)]">{localTaxRate}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50}
                  value={localTaxRate}
                  onChange={(e) => setLocalTaxRate(Number(e.target.value))}
                  onMouseUp={() => onSetTaxRate(localTaxRate)}
                  onTouchEnd={() => onSetTaxRate(localTaxRate)}
                  onKeyUp={() => onSetTaxRate(localTaxRate)}
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
              </div>
              <div className="m-elevated p-3.5 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    Taxable Base (Credits − Deductibles)
                  </span>
                  <span className="font-semibold">
                    {formatMoney(pnl.taxableIncome, state.currency, state.privacy_mode)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    Reimbursable / Client-Billable Spend
                  </span>
                  <span className="font-semibold">
                    {formatMoney(pnl.reimbursable, state.currency, state.privacy_mode)}
                  </span>
                </div>
              </div>
            </div>

            <div className="m-card p-5 flex flex-col min-h-[240px] max-h-[280px]">
              <h3 className="text-[15px] font-bold mb-3 shrink-0">
                By Project / Client / Cost Center ({scopeLabel})
              </h3>
              <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
                {pnl.projects.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    No transactions in {scopeLabel}. Tag transactions with a Project or Client name to track P&amp;L per engagement.
                  </p>
                ) : (
                  pnl.projects.map(([proj, data]) => (
                    <div
                      key={proj}
                      className="m-elevated px-3.5 py-2.5 flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold truncate">{proj}</span>
                      <div className="flex items-center gap-4 shrink-0">
                        <span className="text-[var(--text-secondary)]">
                          Cr +{formatMoney(data.income, state.currency, state.privacy_mode)}
                        </span>
                        <span className="font-bold">
                          Dr -{formatMoney(data.spent, state.currency, state.privacy_mode)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ACCOUNTS & UNIVERSAL CALCULATORS */}
      {subTab === "accounts_calc" && (
        <div className="space-y-4">
          <div className="m-card p-5 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Wallet size={17} />
                <h3 className="text-[15.5px] font-bold">Accounts &amp; Wallets</h3>
              </div>
              <span className="text-sm font-bold">
                Total Net Balance: {formatMoney(totalNetWorth, state.currency, state.privacy_mode)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3 items-stretch">
              {accountBalances.map((acc) => (
                <div
                  key={acc.id}
                  className="m-elevated p-4 flex flex-col justify-between min-h-[108px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-bold truncate">{acc.name}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                        {acc.account_type}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAccId(acc.id);
                          setAccName(acc.name);
                          setAccType(acc.account_type);
                          setAccBal((acc.opening_balance / 100).toFixed(2));
                        }}
                        title="Edit wallet"
                        className="m-icon-btn !w-6 !h-6"
                      >
                        <Pencil size={12.5} />
                      </button>
                      {acc.id !== "acc_main" && (
                        <button
                          type="button"
                          onClick={() => onDeleteAccount(acc.id)}
                          title="Delete wallet"
                          className="m-icon-btn !w-6 !h-6 hover:!text-[var(--red)]"
                        >
                          <Trash2 size={12.5} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="text-xl font-bold mt-2">
                    {formatMoney(acc.liveBalance, state.currency, state.privacy_mode)}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Opening: {formatMoney(acc.opening_balance, state.currency, state.privacy_mode)}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleSaveAccount} className="flex items-center gap-2.5 flex-wrap pt-1">
              <input
                type="text"
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                placeholder="Account name (Business Card, Petty Cash, Savings...)"
                className="m-input flex-1 min-w-[200px]"
              />
              <select
                value={accType}
                onChange={(e) => setAccType(e.target.value as AccountType)}
                className="m-input w-[135px]"
              >
                {(["Bank", "Card", "Cash", "Savings", "Business", "Investment"] as AccountType[]).map(
                  (t) => (
                    <option key={t} value={t} className="bg-[#111216] text-white">
                      {t}
                    </option>
                  )
                )}
              </select>
              <input
                type="text"
                value={accBal}
                onChange={(e) => setAccBal(e.target.value)}
                placeholder="Opening balance"
                className="m-input w-[135px]"
              />
              {editingAccId && (
                <button type="button" onClick={resetAccForm} className="m-btn-secondary">
                  Cancel
                </button>
              )}
              <button type="submit" className="m-btn-primary shrink-0">
                {editingAccId ? <Check size={15} /> : <Plus size={15} />}
                <span>{editingAccId ? "Save Wallet" : "Add Wallet"}</span>
              </button>
            </form>
          </div>

          {/* 3 Equal-Height Symmetrical Cross-Industry Calculators */}
          <div className="grid grid-cols-3 gap-3.5 items-stretch">
            <div className="m-card p-5 flex flex-col justify-between min-h-[290px]">
              <div className="space-y-2.5">
                <h3 className="text-[14.5px] font-bold">Expense &amp; Bill Splitter</h3>
                <input
                  type="text"
                  value={splitDesc}
                  onChange={(e) => setSplitDesc(e.target.value)}
                  placeholder="Label (e.g. Team Dinner)"
                  className="m-input w-full !h-[34px]"
                />
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">Total</label>
                    <input
                      type="text"
                      value={splitTotal}
                      onChange={(e) => setSplitTotal(e.target.value)}
                      className="m-input w-full !h-[34px]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">People</label>
                    <input
                      type="number"
                      min={1}
                      value={splitPeople}
                      onChange={(e) => setSplitPeople(e.target.value)}
                      className="m-input w-full !h-[34px]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">Tax/Tip %</label>
                    <input
                      type="number"
                      min={0}
                      value={splitTip}
                      onChange={(e) => setSplitTip(e.target.value)}
                      className="m-input w-full !h-[34px]"
                    />
                  </div>
                </div>
                <div className="m-elevated p-3">
                  <div className="text-[11px] text-[var(--text-muted)]">Each Share</div>
                  <div className="text-xl font-bold">
                    {formatMoney(perPersonCents, state.currency, state.privacy_mode)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  if (perPersonCents <= 0) {
                    onError("Enter a positive bill total to log your share.");
                    return;
                  }
                  const catId =
                    state.categories.find((c) => c.name !== "Income")?.id ??
                    state.categories[0]?.id ??
                    "";
                  await onLogQuickExpense({
                    id: crypto.randomUUID(),
                    title: `${splitDesc.trim() || "Split Share"} (1/${splitNum})`,
                    category_id: catId,
                    amount: -perPersonCents,
                    date: todayIntDate(),
                    notes: `Split of ${formatMoney(splitWithTipCents, state.currency, false)}`,
                    linked_item_id: null,
                    tax_deductible: false,
                    account_id: state.accounts[0]?.id ?? "acc_main",
                    project: "",
                    reimbursable: false,
                  });
                  setSplitLogged(true);
                  setTimeout(() => setSplitLogged(false), 1600);
                }}
                className="m-btn-secondary w-full mt-3"
              >
                {splitLogged ? <Check size={14} /> : <Plus size={14} />}
                <span>{splitLogged ? "Logged to Debits" : "Log My Share"}</span>
              </button>
            </div>

            <div className="m-card p-5 flex flex-col justify-between min-h-[290px]">
              <div className="space-y-3">
                <h3 className="text-[14.5px] font-bold">Margin &amp; Markup Calculator</h3>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                      Unit Cost
                    </label>
                    <input
                      type="text"
                      value={marginCost}
                      onChange={(e) => setMarginCost(e.target.value)}
                      className="m-input w-full !h-[34px]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                      Selling Price
                    </label>
                    <input
                      type="text"
                      value={marginPrice}
                      onChange={(e) => setMarginPrice(e.target.value)}
                      className="m-input w-full !h-[34px]"
                    />
                  </div>
                </div>
                <div className="m-elevated p-3 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Unit Profit</span>
                    <span className="font-bold">
                      {formatMoney(unitProfitCents, state.currency, state.privacy_mode)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Gross Margin</span>
                    <span className="font-bold">{grossMarginPct.toFixed(1)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Markup</span>
                    <span className="font-bold">{markupPct.toFixed(1)}%</span>
                  </div>
                </div>
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-3">
                Ideal for retail, e-commerce, restaurants &amp; agency pricing.
              </div>
            </div>

            <div className="m-card p-5 flex flex-col justify-between min-h-[290px]">
              <div className="space-y-3">
                <h3 className="text-[14.5px] font-bold">Cash Runway Estimator</h3>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                      Cash Reserve
                    </label>
                    <input
                      type="text"
                      value={runwayCash}
                      onChange={(e) => setRunwayCash(e.target.value)}
                      className="m-input w-full !h-[34px]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                      Monthly Burn
                    </label>
                    <input
                      type="text"
                      value={runwayBurn}
                      onChange={(e) => setRunwayBurn(e.target.value)}
                      className="m-input w-full !h-[34px]"
                    />
                  </div>
                </div>
                <div className="m-elevated p-3">
                  <div className="text-[11px] text-[var(--text-muted)]">Estimated Runway</div>
                  <div className="text-xl font-bold">
                    {runwayMonths > 0 ? `${runwayMonths.toFixed(1)} months` : "—"}
                  </div>
                </div>
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-3">
                For startups, freelancers, seasonal businesses &amp; emergency funds.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
