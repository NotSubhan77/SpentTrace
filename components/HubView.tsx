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
  Scale,
  Undo2,
  Pencil,
  Building2,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Users,
  CheckCircle2,
} from "lucide-react";
import { GlassSelect } from "./GlassSelect";
import {
  Account,
  AccountType,
  AppStatePayload,
  Cents,
  Expense,
  Invoice,
  InvoiceLineItem,
  InvoiceStatus,
  IouRecord,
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

type HubTab = "invoices" | "tax_pnl" | "accounts_calc" | "people_ious";

interface HubViewProps {
  state: AppStatePayload;
  activeMonth: MonthKey;
  onUpsertInvoice: (inv: Invoice) => Promise<void>;
  onDeleteInvoice: (id: string) => Promise<void>;
  onMarkInvoicePaid: (id: string) => Promise<void>;
  onUnmarkInvoicePaid: (id: string) => Promise<void>;
  onExportInvoiceHtml: (id: string) => Promise<void>;
  onSetPref: (key: string, value: string) => Promise<void>;
  onSetTaxRate: (pct: number) => Promise<void>;
  onExportTaxCsv: (year: number) => Promise<void>;
  onUpsertAccount: (acc: Account) => Promise<void>;
  onDeleteAccount: (id: string) => Promise<void>;
  onTransferAccounts: (
    fromId: string,
    toId: string,
    amount: number,
    note: string
  ) => Promise<void>;
  onLogQuickExpense: (exp: Expense) => Promise<void>;
  onUpsertIou: (iou: IouRecord) => Promise<void>;
  onDeleteIou: (id: string) => Promise<void>;
  onSettleIou: (id: string, payCents?: Cents) => Promise<void>;
  onExportPdf: (scope: "month" | "year") => Promise<void>;
  onError: (msg: string) => void;
}

interface DraftLine {
  id: string;
  description: string;
  qty: string;
  unitPrice: string;
}

function emptyLine(): DraftLine {
  return { id: crypto.randomUUID(), description: "", qty: "1", unitPrice: "" };
}

export const HubView = React.memo(function HubView({
  state,
  activeMonth,
  onUpsertInvoice,
  onDeleteInvoice,
  onMarkInvoicePaid,
  onUnmarkInvoicePaid,
  onExportInvoiceHtml,
  onSetPref,
  onSetTaxRate,
  onExportTaxCsv,
  onUpsertAccount,
  onDeleteAccount,
  onTransferAccounts,
  onLogQuickExpense,
  onUpsertIou,
  onDeleteIou,
  onSettleIou,
  onExportPdf,
  onError,
}: HubViewProps) {
  const [subTab, setSubTab] = useState<HubTab>("invoices");

  // Feature #7: People & Split Expenses (IOUs) form state
  const [iouDirection, setIouDirection] = useState<"lent" | "borrowed">("lent");
  const [iouPeople, setIouPeople] = useState("");
  const [iouAmount, setIouAmount] = useState("");
  const [iouSplitEqual, setIouSplitEqual] = useState(true);
  const [iouIncludeMe, setIouIncludeMe] = useState(true);
  const [iouNote, setIouNote] = useState("");
  const [iouPartialInputs, setIouPartialInputs] = useState<Record<string, string>>({});

  // Business / Sender profile for Pro Invoices (saved to DB preferences)
  const [showBizProfile, setShowBizProfile] = useState(false);
  const [bizName, setBizName] = useState(state.business_profile?.name || "");
  const [bizEmail, setBizEmail] = useState(state.business_profile?.email || "");
  const [bizTaxId, setBizTaxId] = useState(state.business_profile?.tax_id || "");
  const [bizAddr, setBizAddr] = useState(state.business_profile?.address || "");
  const [bizSaved, setBizSaved] = useState(false);

  useEffect(() => {
    setBizName(state.business_profile?.name || "");
    setBizEmail(state.business_profile?.email || "");
    setBizTaxId(state.business_profile?.tax_id || "");
    setBizAddr(state.business_profile?.address || "");
  }, [state.business_profile]);

  // Pro Multi-Line Invoice Builder state
  const [editingInvId, setEditingInvId] = useState<string | null>(null);
  const [invNumInput, setInvNumInput] = useState("");
  const [invClient, setInvClient] = useState("");
  const [invClientEmail, setInvClientEmail] = useState("");
  const [invClientAddr, setInvClientAddr] = useState("");
  const [invProject, setInvProject] = useState("");
  const [invIssue, setInvIssue] = useState(() => formatIntDateIso(todayIntDate()));
  const [invDue, setInvDue] = useState("");
  const [invStatus, setInvStatus] = useState<InvoiceStatus>("Paid");
  const [invPayMethod, setInvPayMethod] = useState("UPI");
  const [invLines, setInvLines] = useState<DraftLine[]>([emptyLine()]);
  const initialDefaultGst = (() => {
    if (state.business_profile?.default_gst_pct !== undefined && Number.isFinite(Number(state.business_profile.default_gst_pct))) {
      return String(state.business_profile.default_gst_pct);
    }
    // If user previously typed a pure number like "5" into the GST field, respect it!
    const rawTax = (state.business_profile?.tax_id || "").trim();
    if (/^\d+(\.\d+)?$/.test(rawTax) && Number(rawTax) <= 100) return rawTax;
    return "18";
  })();
  const [bizGstPct, setBizGstPct] = useState(initialDefaultGst);
  const [invTaxPct, setInvTaxPct] = useState(initialDefaultGst);
  const [invDiscPct, setInvDiscPct] = useState("0");
  const [invTerms, setInvTerms] = useState("");
  const [invNotes, setInvNotes] = useState("");
  const [invFilter, setInvFilter] = useState<"All" | InvoiceStatus>("All");

  // P&L period toggle (Month | Quarter | Year) + smooth local tax slider
  const [pnlScope, setPnlScope] = useState<"year" | "quarter" | "month">("year");
  const [localTaxRate, setLocalTaxRate] = useState<number>(state.tax_rate_pct);
  useEffect(() => {
    setLocalTaxRate(state.tax_rate_pct);
  }, [state.tax_rate_pct]);

  // Accounts & Wallet Transfer state
  const [editingAccId, setEditingAccId] = useState<string | null>(null);
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState<AccountType>("Bank");
  const [accBal, setAccBal] = useState("0.00");

  const [txFrom, setTxFrom] = useState(state.accounts[0]?.id || "acc_main");
  const [txTo, setTxTo] = useState(state.accounts[1]?.id || state.accounts[0]?.id || "acc_main");
  const [txAmt, setTxAmt] = useState("");
  const [txNote, setTxNote] = useState("");

  // 4 Pro Cross-Industry Calculators
  const [splitDesc, setSplitDesc] = useState("Team Lunch");
  const [splitTotal, setSplitTotal] = useState("1200.00");
  const [splitPeople, setSplitPeople] = useState("3");
  const [splitTip, setSplitTip] = useState("10");
  const [splitLogged, setSplitLogged] = useState(false);

  const [marginCost, setMarginCost] = useState("450.00");
  const [marginPrice, setMarginPrice] = useState("890.00");

  const [runwayCash, setRunwayCash] = useState("250000");
  const [runwayBurn, setRunwayBurn] = useState("32000");

  const [loanPrincipal, setLoanPrincipal] = useState("500000");
  const [loanRate, setLoanRate] = useState("9.5");
  const [loanMonths, setLoanMonths] = useState("36");

  const year = activeMonth.year;
  const quarterIdx = Math.floor((activeMonth.month - 1) / 3);
  const qStartMonth = quarterIdx * 3 + 1;
  const qEndMonth = qStartMonth + 2;

  const pStart =
    pnlScope === "year"
      ? year * 10000 + 101
      : pnlScope === "quarter"
      ? year * 10000 + qStartMonth * 100 + 1
      : monthStartDate(activeMonth);
  const pEnd =
    pnlScope === "year"
      ? year * 10000 + 1231
      : pnlScope === "quarter"
      ? monthEndDate({ year, month: qEndMonth })
      : monthEndDate(activeMonth);
  const scopeLabel =
    pnlScope === "year"
      ? `${year}`
      : pnlScope === "quarter"
      ? `Q${quarterIdx + 1} ${year}`
      : `${MONTHS_SHORT[activeMonth.month - 1]} ${year}`;

  // Live invoice builder totals
  const draftTotals = useMemo(() => {
    const parsedItems: InvoiceLineItem[] = [];
    let subtotal = 0;
    for (const line of invLines) {
      const qty = Math.max(0, Number(line.qty) || 0);
      const unit = Math.max(0, parseMoneyInput(line.unitPrice) ?? 0);
      if (line.description.trim() || unit > 0) {
        parsedItems.push({
          description: line.description.trim() || "Line Item",
          qty: qty || 1,
          unit_price: unit,
        });
        subtotal += Math.round((qty || 1) * unit);
      }
    }
    const discPct = Math.max(0, Math.min(100, Number(invDiscPct) || 0));
    const taxPct = Math.max(0, Math.min(100, Number(invTaxPct) || 0));
    const discCents = Math.round(subtotal * (discPct / 100));
    const afterDisc = Math.max(0, subtotal - discCents);
    const taxCents = Math.round(afterDisc * (taxPct / 100));
    const grandTotal = afterDisc + taxCents;
    return { parsedItems, subtotal, discPct, discCents, taxPct, taxCents, grandTotal };
  }, [invLines, invDiscPct, invTaxPct]);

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

  // Live Account Balances
  const accountBalances = useMemo(() => {
    return state.accounts.map((acc) => {
      const delta = state.expenses
        .filter((e) => (e.account_id || "acc_main") === acc.id)
        .reduce((a, e) => a + e.amount, 0);
      return { ...acc, liveBalance: acc.opening_balance + delta };
    });
  }, [state.accounts, state.expenses]);

  const totalNetWorth = accountBalances.reduce((a, x) => a + x.liveBalance, 0);

  const resetInvoiceForm = () => {
    setEditingInvId(null);
    setInvNumInput("");
    setInvClient("");
    setInvClientEmail("");
    setInvClientAddr("");
    setInvProject("");
    setInvIssue(formatIntDateIso(todayIntDate()));
    setInvDue("");
    setInvStatus("Paid");
    setInvPayMethod("UPI");
    setInvLines([emptyLine()]);
    setInvTaxPct(bizGstPct || "18");
    setInvDiscPct("0");
    setInvTerms("");
    setInvNotes("");
  };

  const loadInvoiceForEdit = (inv: Invoice) => {
    setEditingInvId(inv.id);
    setInvNumInput(inv.invoice_number);
    setInvClient(inv.client_name);
    setInvClientEmail(inv.client_email || "");
    setInvClientAddr(inv.client_address || "");
    setInvProject(inv.project || "");
    setInvIssue(formatIntDateIso(inv.issue_date || inv.due_date || todayIntDate()));
    setInvDue(inv.status === "Paid" || !inv.due_date ? "" : formatIntDateIso(inv.due_date));
    setInvStatus(inv.status);
    setInvTaxPct(String(inv.tax_pct ?? 0));
    setInvDiscPct(String(inv.discount_pct ?? 0));
    setInvTerms(inv.payment_terms || "");
    setInvNotes(inv.notes || "");
    if (inv.items && inv.items.length > 0) {
      setInvLines(
        inv.items.map((it) => ({
          id: crypto.randomUUID(),
          description: it.description,
          qty: String(it.qty),
          unitPrice: (it.unit_price / 100).toFixed(2),
        }))
      );
    } else {
      setInvLines([
        {
          id: crypto.randomUUID(),
          description: inv.project || "Item / Service",
          qty: "1",
          unitPrice: (inv.amount / 100).toFixed(2),
        },
      ]);
    }
  };

  const handleSaveInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = invClient.trim();
    const issue = parseIsoDate(invIssue) || todayIntDate();
    const isPaidNow = invStatus === "Paid";
    const parsedDue = !isPaidNow && invDue.trim() ? parseIsoDate(invDue.trim()) : 0;
    if (!client) {
      onError("Enter a client, customer, or patient name for the invoice.");
      return;
    }
    if (draftTotals.grandTotal <= 0) {
      onError("Add at least one line item with a positive unit rate.");
      return;
    }
    if (!isPaidNow && invDue.trim() && !parsedDue) {
      onError("Use YYYY-MM-DD format for Due Date (or leave it blank).");
      return;
    }

    const existing = editingInvId
      ? state.invoices.find((i) => i.id === editingInvId)
      : null;
    const invNum =
      invNumInput.trim() ||
      existing?.invoice_number ||
      `INV-${year}-${String(state.invoices.length + 1).padStart(3, "0")}`;

    const effectiveTerms =
      invTerms.trim() ||
      (isPaidNow ? `Paid via ${invPayMethod}` : "Payment due via Bank Transfer / UPI.");

    await onUpsertInvoice({
      id: existing?.id ?? crypto.randomUUID(),
      invoice_number: invNum,
      client_name: client,
      client_email: invClientEmail.trim(),
      client_address: invClientAddr.trim(),
      project: invProject.trim(),
      amount: draftTotals.grandTotal,
      issue_date: issue,
      due_date: isPaidNow ? 0 : parsedDue || 0,
      status: invStatus,
      notes: invNotes.trim(),
      linked_expense_id: existing?.linked_expense_id ?? null,
      items: draftTotals.parsedItems,
      tax_pct: draftTotals.taxPct,
      discount_pct: draftTotals.discPct,
      payment_terms: effectiveTerms,
    });
    resetInvoiceForm();
  };

  const handleSaveBizProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedGst = String(Math.max(0, Math.min(100, Number(bizGstPct) || 0)));
    await onSetPref("business_name", bizName.trim());
    await onSetPref("business_email", bizEmail.trim());
    await onSetPref("business_tax_id", bizTaxId.trim());
    await onSetPref("business_address", bizAddr.trim());
    await onSetPref("business_gst_pct", cleanedGst);
    setBizGstPct(cleanedGst);
    if (!editingInvId) {
      setInvTaxPct(cleanedGst);
    }
    setBizSaved(true);
    setTimeout(() => setBizSaved(false), 1800);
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

  // Safe calculator math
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

  const loanP = Math.max(0, (parseMoneyInput(loanPrincipal) ?? 0) / 100);
  const loanN = Math.max(1, Math.floor(Number(loanMonths) || 1));
  const loanR = Math.max(0, Number(loanRate) || 0) / 12 / 100;
  const emiVal =
    loanP > 0
      ? loanR === 0
        ? loanP / loanN
        : (loanP * loanR * Math.pow(1 + loanR, loanN)) / (Math.pow(1 + loanR, loanN) - 1)
      : 0;
  const totalPayableVal = emiVal * loanN;
  const totalInterestVal = Math.max(0, totalPayableVal - loanP);

  const totalInvoiced = state.invoices.reduce((a, i) => a + i.amount, 0);
  const totalCollected = state.invoices
    .filter((i) => i.status === "Paid")
    .reduce((a, i) => a + i.amount, 0);
  const totalOutstanding = totalInvoiced - totalCollected;

  const filteredInvoices =
    invFilter === "All"
      ? state.invoices
      : state.invoices.filter((i) => i.status === invFilter);

  return (
    <div className="space-y-4 pb-24 md:pb-10">
      {/* Sub-tab Segmented Bar (Single Horizontal Scroll Row — ZERO overlap on mobile!) + Executive PDF Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="w-full sm:w-auto max-w-full overflow-x-auto no-scrollbar p-1 rounded-[14px] glass-pill flex items-center gap-1 flex-nowrap">
          {(
            [
              ["invoices", "Invoices", FileText],
              ["tax_pnl", "P&L & Tax", Scale],
              ["accounts_calc", "Wallets", Calculator],
              ["people_ious", "People & IOUs", Users],
            ] as [HubTab, string, React.ComponentType<{ size?: number }>][]
          ).map(([id, label, Icon]) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`h-[34px] px-3 sm:px-3.5 rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)] shadow-sm"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon size={13.5} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onExportPdf("month")}
            className="m-btn-secondary !h-[34px] !text-xs whitespace-nowrap"
            title="Export Branded Monthly Executive PDF Report"
          >
            <Download size={13} />
            <span>{MONTHS_SHORT[activeMonth.month - 1]} PDF</span>
          </button>
          <button
            type="button"
            onClick={() => onExportPdf("year")}
            className="m-btn-secondary !h-[34px] !text-xs whitespace-nowrap"
            title="Export Full-Year Executive PDF Report"
          >
            <FileText size={13} />
            <span>{activeMonth.year} PDF</span>
          </button>
        </div>
      </div>

      {/* TAB 1: PRO MULTI-SECTOR INVOICE GENERATOR */}
      {subTab === "invoices" && (
        <div className="space-y-3.5">
          {/* KPI Summary (2+1 compact grid on mobile, 3-col on desktop) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5 items-stretch">
            <div className="m-card p-3.5 sm:p-5 min-h-[96px] sm:h-[112px] flex flex-col justify-between">
              <span className="text-[11.5px] sm:text-xs font-medium text-[var(--text-secondary)]">
                Total Invoiced
              </span>
              <span className="text-[19px] sm:text-2xl font-bold truncate">
                {formatMoney(totalInvoiced, state.currency, state.privacy_mode)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                {state.invoices.length} invoice(s)
              </span>
            </div>
            <div className="m-card p-3.5 sm:p-5 min-h-[96px] sm:h-[112px] flex flex-col justify-between">
              <span className="text-[11.5px] sm:text-xs font-medium text-[var(--text-secondary)]">
                Collected (Paid)
              </span>
              <span className="text-[19px] sm:text-2xl font-bold truncate">
                {formatMoney(totalCollected, state.currency, state.privacy_mode)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)] truncate">
                Auto-synced to Credits
              </span>
            </div>
            <div className="col-span-2 sm:col-span-1 m-card p-3.5 sm:p-5 min-h-[96px] sm:h-[112px] flex flex-col justify-between">
              <span className="text-[11.5px] sm:text-xs font-medium text-[var(--text-secondary)]">
                Outstanding Receivables
              </span>
              <span className="text-[19px] sm:text-2xl font-bold truncate">
                {formatMoney(totalOutstanding, state.currency, state.privacy_mode)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">Awaiting settlement</span>
            </div>
          </div>

          {/* Collapsible Business / Sender Profile */}
          <div className="m-card p-4">
            <button
              type="button"
              onClick={() => setShowBizProfile((v) => !v)}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Building2 size={16} className="text-[var(--text-primary)]" />
                <div>
                  <div className="text-[13.5px] font-bold">
                    Your Business / Sender Profile{" "}
                    {bizName ? (
                      <span className="text-xs font-medium text-[var(--text-muted)]">
                        • {bizName}
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-[var(--text-muted)]">
                        • Click to configure header for printed PDFs
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <span className="text-[var(--text-muted)]">
                {showBizProfile ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </span>
            </button>

            {showBizProfile && (
              <form
                onSubmit={handleSaveBizProfile}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-3.5 mt-3 border-t border-[var(--border-subtle)] items-end"
              >
                <div>
                  <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                    Business / Store Name
                  </label>
                  <input
                    type="text"
                    value={bizName}
                    onChange={(e) => setBizName(e.target.value)}
                    placeholder="Company / Your Name..."
                    className="m-input w-full"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                    Email or Phone
                  </label>
                  <input
                    type="text"
                    value={bizEmail}
                    onChange={(e) => setBizEmail(e.target.value)}
                    placeholder="Email or Phone..."
                    className="m-input w-full"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                    Default GST / Tax %
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={bizGstPct}
                    onChange={(e) => {
                      setBizGstPct(e.target.value);
                      if (!editingInvId) setInvTaxPct(e.target.value);
                    }}
                    placeholder="e.g. 5 or 18"
                    className="m-input w-full font-mono-code"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                    GSTIN / Tax ID (opt)
                  </label>
                  <input
                    type="text"
                    value={bizTaxId}
                    onChange={(e) => setBizTaxId(e.target.value)}
                    placeholder="22AAAAA0000A1Z5"
                    className="m-input w-full"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <div className="flex-1 min-w-0">
                    <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                      City / Address
                    </label>
                    <input
                      type="text"
                      value={bizAddr}
                      onChange={(e) => setBizAddr(e.target.value)}
                      placeholder="City / Address..."
                      className="m-input w-full"
                    />
                  </div>
                  <button type="submit" className="m-btn-primary shrink-0">
                    <Check size={14} />
                    <span>{bizSaved ? "Saved" : "Save"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Full Pro Multi-Line Invoice & Receipt Builder */}
          <form onSubmit={handleSaveInvoice} className="m-card p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-[15.5px] font-bold">
                  {editingInvId ? "Edit Invoice" : "Create Invoice / Paid Receipt"}
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Itemized tax invoice or paid receipt with GST, discount &amp; direct PDF download
                </p>
              </div>
              {editingInvId && (
                <button type="button" onClick={resetInvoiceForm} className="m-btn-secondary !h-[32px] !text-xs">
                  Cancel Edit
                </button>
              )}
            </div>

            {/* Client & Meta Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                  Customer / Client *
                </label>
                <input
                  type="text"
                  value={invClient}
                  onChange={(e) => setInvClient(e.target.value)}
                  placeholder="Customer, client, or patient..."
                  className="m-input w-full"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                  Email / Phone
                </label>
                <input
                  type="text"
                  value={invClientEmail}
                  onChange={(e) => setInvClientEmail(e.target.value)}
                  placeholder="Optional contact..."
                  className="m-input w-full"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                  Order / Project Ref
                </label>
                <input
                  type="text"
                  value={invProject}
                  onChange={(e) => setInvProject(e.target.value)}
                  placeholder="Order ID or project..."
                  className="m-input w-full"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                  Invoice #
                </label>
                <input
                  type="text"
                  value={invNumInput}
                  onChange={(e) => setInvNumInput(e.target.value)}
                  placeholder={`Auto (INV-${year}-...)`}
                  className="m-input w-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                  Billing Address
                </label>
                <input
                  type="text"
                  value={invClientAddr}
                  onChange={(e) => setInvClientAddr(e.target.value)}
                  placeholder="Optional address..."
                  className="m-input w-full"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                  Invoice Date
                </label>
                <input
                  type="text"
                  value={invIssue}
                  onChange={(e) => setInvIssue(e.target.value)}
                  placeholder="YYYY-MM-DD"
                  className="m-input w-full"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                  Status
                </label>
                <GlassSelect
                  value={invStatus}
                  onChange={(val) => setInvStatus(val as InvoiceStatus)}
                  className="w-full"
                  options={[
                    { value: "Paid", label: "Paid (Receipt)", dotColor: "#2DD4BF" },
                    { value: "Sent", label: "Sent (Unpaid)", dotColor: "#A78BFA" },
                    { value: "Draft", label: "Draft", dotColor: "#94A3B8" },
                    { value: "Overdue", label: "Overdue", dotColor: "#FB7185" },
                  ]}
                />
              </div>
              <div>
                {invStatus === "Paid" ? (
                  <>
                    <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                      Payment Method
                    </label>
                    <GlassSelect
                      value={invPayMethod}
                      onChange={setInvPayMethod}
                      className="w-full"
                      options={[
                        { value: "UPI", label: "UPI" },
                        { value: "Card", label: "Debit / Credit Card" },
                        { value: "Cash", label: "Cash" },
                        { value: "Bank Transfer", label: "Bank Transfer" },
                        { value: "Online / Wallet", label: "Online / Wallet" },
                      ]}
                    />
                  </>
                ) : (
                  <>
                    <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                      Due Date <span className="opacity-65">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      value={invDue}
                      onChange={(e) => setInvDue(e.target.value)}
                      placeholder="Optional (YYYY-MM-DD)"
                      className="m-input w-full"
                    />
                  </>
                )}
              </div>
            </div>

            {/* Dynamic Line Items Table */}
            <div className="m-elevated p-3 sm:p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Line Items
                </span>
                <button
                  type="button"
                  onClick={() => setInvLines((prev) => [...prev, emptyLine()])}
                  className="m-btn-secondary !h-[30px] !px-2.5 !text-xs"
                >
                  <Plus size={13} />
                  <span>Add Item</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {invLines.map((line, idx) => {
                  const qty = Math.max(0, Number(line.qty) || 0);
                  const unit = Math.max(0, parseMoneyInput(line.unitPrice) ?? 0);
                  const rowTotal = Math.round((qty || 1) * unit);
                  return (
                    <div
                      key={line.id}
                      className="grid grid-cols-[64px_1fr_auto_auto] md:grid-cols-[1fr_76px_130px_110px_34px] gap-2 items-center"
                    >
                      <input
                        type="text"
                        value={line.description}
                        onChange={(e) =>
                          setInvLines((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, description: e.target.value } : x
                            )
                          )
                        }
                        placeholder="Item, dish, service, product..."
                        className="m-input !h-[36px] col-span-4 md:col-span-1 w-full"
                      />
                      <input
                        type="number"
                        min={1}
                        step="any"
                        value={line.qty}
                        onChange={(e) =>
                          setInvLines((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, qty: e.target.value } : x))
                          )
                        }
                        placeholder="Qty"
                        className="m-input !h-[36px] !px-2 text-center w-full"
                      />
                      <input
                        type="text"
                        value={line.unitPrice}
                        onChange={(e) =>
                          setInvLines((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, unitPrice: e.target.value } : x
                            )
                          )
                        }
                        placeholder="Rate"
                        className="m-input !h-[36px] w-full"
                      />
                      <div className="text-right text-xs font-bold text-[var(--text-primary)] px-1 whitespace-nowrap">
                        {formatMoney(rowTotal, state.currency, state.privacy_mode)}
                      </div>
                      <button
                        type="button"
                        disabled={invLines.length === 1}
                        onClick={() =>
                          setInvLines((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="m-icon-btn !w-[34px] !h-[34px] hover:!text-[var(--red)] disabled:opacity-30 shrink-0"
                        title="Remove row"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom Summary: Tax/GST, Discount, Terms, & Live Grand Total */}
            <div className="grid grid-cols-1 md:grid-cols-[1.35fr_1fr] gap-4 items-start">
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                      Tax / GST %
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={invTaxPct}
                      onChange={(e) => setInvTaxPct(e.target.value)}
                      className="m-input w-full !h-[36px]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-[var(--text-muted)] block mb-1">
                      Discount %
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={invDiscPct}
                      onChange={(e) => setInvDiscPct(e.target.value)}
                      className="m-input w-full !h-[36px]"
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={invTerms}
                  onChange={(e) => setInvTerms(e.target.value)}
                  placeholder={
                    invStatus === "Paid"
                      ? `Payment note (default: Paid via ${invPayMethod})`
                      : "Payment terms, UPI ID, or Bank details (optional)..."
                  }
                  className="m-input w-full !h-[36px]"
                />
                <input
                  type="text"
                  value={invNotes}
                  onChange={(e) => setInvNotes(e.target.value)}
                  placeholder="Optional invoice notes..."
                  className="m-input w-full !h-[36px]"
                />
              </div>

              <div className="m-elevated p-4 space-y-2 text-xs">
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Subtotal</span>
                  <span>{formatMoney(draftTotals.subtotal, state.currency, state.privacy_mode)}</span>
                </div>
                {draftTotals.discCents > 0 && (
                  <div className="flex justify-between text-[var(--text-secondary)]">
                    <span>Discount ({draftTotals.discPct}%)</span>
                    <span>
                      -{formatMoney(draftTotals.discCents, state.currency, state.privacy_mode)}
                    </span>
                  </div>
                )}
                {draftTotals.taxCents > 0 && (
                  <div className="flex justify-between text-[var(--text-secondary)]">
                    <span>Tax / GST ({draftTotals.taxPct}%)</span>
                    <span>
                      +{formatMoney(draftTotals.taxCents, state.currency, state.privacy_mode)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-2 border-t border-[var(--border-subtle)] text-[16px] font-bold text-[var(--text-primary)]">
                  <span>{invStatus === "Paid" ? "Total Paid" : "Grand Total"}</span>
                  <span>
                    {formatMoney(draftTotals.grandTotal, state.currency, state.privacy_mode)}
                  </span>
                </div>
                <button type="submit" className="m-btn-primary w-full mt-2">
                  {editingInvId ? <Check size={15} /> : <Plus size={15} />}
                  <span>
                    {editingInvId
                      ? "Update Invoice"
                      : invStatus === "Paid"
                      ? "Save Paid Receipt"
                      : "Save Invoice"}
                  </span>
                </button>
              </div>
            </div>
          </form>

          {/* Saved Invoices Filter & List */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5">
              {(["All", "Paid", "Sent", "Draft", "Overdue"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setInvFilter(st)}
                  className={`h-[31px] px-3.5 rounded-full sm:rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    invFilter === st
                      ? "bg-[var(--accent-btn)] border-[var(--border-strong)] text-[var(--accent-btn-fg)]"
                      : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {filteredInvoices.length === 0 ? (
              <div className="m-card p-8 text-center text-sm text-[var(--text-muted)]">
                No invoices match this filter. Create one above and download a clean PDF invoice in 1 click.
              </div>
            ) : (
              filteredInvoices.map((inv) => {
                const paid = inv.status === "Paid";
                const showDue = !paid && Number(inv.due_date || 0) > 0;
                return (
                  <div
                    key={inv.id}
                    className="m-card p-3.5 sm:px-4 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[var(--border-strong)] transition-colors"
                  >
                    {/* Top / Left Info Row (Zero overlap on narrow mobile screens!) */}
                    <div className="flex items-start justify-between gap-3 min-w-0 flex-1">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <span
                          className={`mt-0.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border shrink-0 ${
                            paid
                              ? "bg-[var(--green-soft)] border-[var(--green)]/35 text-[var(--green)]"
                              : inv.status === "Overdue"
                              ? "bg-[var(--red-soft)] border-[var(--red)]/40 text-[var(--red)]"
                              : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {inv.status}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                            {inv.invoice_number} — {inv.client_name}
                          </div>
                          <div className="text-[11.5px] text-[var(--text-muted)] truncate mt-0.5">
                            {[
                              inv.project,
                              inv.items && inv.items.length > 0
                                ? `${inv.items.length} item(s)`
                                : "",
                              inv.tax_pct ? `GST ${inv.tax_pct}%` : "",
                              inv.issue_date ? formatIntDatePretty(inv.issue_date) : "",
                              showDue ? `Due ${formatIntDatePretty(inv.due_date)}` : "",
                            ]
                              .filter(Boolean)
                              .join("  •  ")}
                          </div>
                        </div>
                      </div>

                      <span className="text-[15px] font-bold text-[var(--text-primary)] shrink-0 sm:hidden">
                        {formatMoney(inv.amount, state.currency, state.privacy_mode)}
                      </span>
                    </div>

                    {/* Right / Bottom Action Bar */}
                    <div className="flex items-center justify-between sm:justify-end gap-1.5 pt-2 sm:pt-0 border-t border-[var(--border-subtle)] sm:border-t-0 shrink-0">
                      <span className="hidden sm:inline text-[15px] font-bold mr-2">
                        {formatMoney(inv.amount, state.currency, state.privacy_mode)}
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap flex-1 sm:flex-none justify-end">
                        {!paid ? (
                          <button
                            type="button"
                            onClick={() => onMarkInvoicePaid(inv.id)}
                            className="m-btn-primary !h-[33px] !px-3 !text-xs flex-1 sm:flex-none"
                            title="Mark paid & auto-log Credit transaction"
                          >
                            <Check size={13.5} />
                            <span>Mark Paid</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onUnmarkInvoicePaid(inv.id)}
                            title="Revert to Sent & remove linked Credit"
                            className="m-icon-btn !w-[33px] !h-[33px]"
                          >
                            <Undo2 size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onExportInvoiceHtml(inv.id)}
                          title="Download Invoice PDF"
                          className="m-btn-secondary !h-[33px] !px-3 !text-xs flex-1 sm:flex-none"
                        >
                          <Download size={13.5} />
                          <span>PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => loadInvoiceForEdit(inv)}
                          title="Edit invoice"
                          className="m-icon-btn !w-[33px] !h-[33px]"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteInvoice(inv.id)}
                          title="Delete invoice"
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
      )}

      {/* TAB 2: ENHANCED P&L & TAX REPORT (Month | Quarter | Year) */}
      {subTab === "tax_pnl" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="h-[36px] p-1 rounded-[11px] bg-[var(--bg-input)] border border-[var(--border-subtle)] inline-flex items-center">
              {(
                [
                  ["month", `${MONTHS_SHORT[activeMonth.month - 1]} ${year}`],
                  ["quarter", `Q${quarterIdx + 1} ${year}`],
                  ["year", `Full Year ${year}`],
                ] as const
              ).map(([sc, lbl]) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setPnlScope(sc)}
                  className={`h-full px-3 rounded-[7px] text-xs font-semibold cursor-pointer transition-colors ${
                    pnlScope === sc
                      ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onExportTaxCsv(year)}
              className="m-btn-secondary"
            >
              <Download size={14} />
              <span>Export {year} Tax CSV</span>
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 items-stretch">
            <div className="m-card p-4 h-[112px] flex flex-col justify-between">
              <span className="text-xs text-[var(--text-secondary)]">
                Gross Revenue ({scopeLabel})
              </span>
              <span className="text-xl font-bold">
                {formatMoney(pnl.revenue, state.currency, state.privacy_mode)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">Total Credits</span>
            </div>
            <div className="m-card p-4 h-[112px] flex flex-col justify-between">
              <span className="text-xs text-[var(--text-secondary)]">
                Total Expenses ({scopeLabel})
              </span>
              <span className="text-xl font-bold">
                {formatMoney(pnl.expenses, state.currency, state.privacy_mode)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                Deductible: {formatMoney(pnl.deductible, state.currency, state.privacy_mode)}
              </span>
            </div>
            <div className="m-card p-4 h-[112px] flex flex-col justify-between">
              <span className="text-xs text-[var(--text-secondary)]">Net Profit</span>
              <span
                className={`text-xl font-bold ${
                  pnl.netProfit < 0 ? "text-[var(--red)]" : "text-[var(--text-primary)]"
                }`}
              >
                {formatMoney(pnl.netProfit, state.currency, state.privacy_mode)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                Margin: {pnl.marginPct.toFixed(1)}%
              </span>
            </div>
            <div className="m-card p-4 h-[112px] flex flex-col justify-between">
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

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
            <div className="m-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-[15px] font-bold">Tax Reserve Estimator</h3>
                <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                  {localTaxRate}%
                </span>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Effective Tax / GST Rate</span>
                  <span>0% – 50%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50}
                  step={1}
                  value={localTaxRate}
                  onChange={(e) => setLocalTaxRate(Number(e.target.value))}
                  onMouseUp={() => onSetTaxRate(localTaxRate)}
                  onTouchEnd={() => onSetTaxRate(localTaxRate)}
                  onKeyUp={() => onSetTaxRate(localTaxRate)}
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
              </div>
              <div className="space-y-2 text-xs pt-2 border-t border-[var(--border-subtle)]">
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Taxable Income</span>
                  <span className="font-semibold">
                    {formatMoney(pnl.taxableIncome, state.currency, state.privacy_mode)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Write-Offs (Deductible)</span>
                  <span className="font-semibold">
                    {formatMoney(pnl.deductible, state.currency, state.privacy_mode)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Reimbursable / Billable</span>
                  <span className="font-semibold">
                    {formatMoney(pnl.reimbursable, state.currency, state.privacy_mode)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[var(--border-subtle)] text-[13.5px]">
                  <span className="font-bold">Recommended Tax Set-Aside</span>
                  <span className="font-bold">
                    {formatMoney(pnl.estTax, state.currency, state.privacy_mode)}
                  </span>
                </div>
              </div>
            </div>

            <div className="m-card p-5 flex flex-col max-h-[300px]">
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

      {/* TAB 3: ACCOUNTS, WALLET TRANSFERS & 4 PRO CALCULATORS */}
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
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

            <form onSubmit={handleSaveAccount} className="grid grid-cols-2 sm:flex items-center gap-2.5 flex-wrap pt-1">
              <input
                type="text"
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                placeholder="Account name (Business Card, Petty Cash...)"
                className="m-input col-span-2 sm:flex-1 sm:min-w-[200px]"
              />
              <GlassSelect
                value={accType}
                onChange={(val) => setAccType(val as AccountType)}
                className="w-full sm:w-[140px]"
                options={(
                  ["Bank", "Card", "Cash", "Savings", "Business", "Investment"] as AccountType[]
                ).map((t) => ({ value: t, label: t }))}
              />
              <input
                type="text"
                value={accBal}
                onChange={(e) => setAccBal(e.target.value)}
                placeholder="Opening balance"
                className="m-input w-full sm:w-[135px]"
              />
              {editingAccId && (
                <button type="button" onClick={resetAccForm} className="m-btn-secondary col-span-2 sm:col-span-1">
                  Cancel
                </button>
              )}
              <button type="submit" className="m-btn-primary col-span-2 sm:col-span-1 shrink-0">
                {editingAccId ? <Check size={15} /> : <Plus size={15} />}
                <span>{editingAccId ? "Save Wallet" : "Add Wallet"}</span>
              </button>
            </form>

            {/* Wallet-to-Wallet Transfer Bar (when 2+ accounts exist) */}
            {state.accounts.length >= 2 && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const amt = parseMoneyInput(txAmt);
                  if (!amt || amt <= 0) {
                    onError("Enter a positive transfer amount.");
                    return;
                  }
                  if (txFrom === txTo) {
                    onError("Select two different wallets for transfer.");
                    return;
                  }
                  await onTransferAccounts(txFrom, txTo, amt, txNote.trim());
                  setTxAmt("");
                  setTxNote("");
                }}
                className="m-elevated p-3 grid grid-cols-2 sm:flex items-center gap-2 flex-wrap"
              >
                <span className="col-span-2 sm:col-span-1 text-xs font-bold text-[var(--text-secondary)] inline-flex items-center gap-1.5 pr-1">
                  <ArrowLeftRight size={14} />
                  <span>Transfer</span>
                </span>
                <GlassSelect
                  value={txFrom}
                  onChange={setTxFrom}
                  className="!h-[34px] w-full sm:w-[155px] !text-xs"
                  options={state.accounts.map((a) => ({
                    value: a.id,
                    label: `From: ${a.name}`,
                  }))}
                />
                <GlassSelect
                  value={txTo}
                  onChange={setTxTo}
                  className="!h-[34px] w-full sm:w-[155px] !text-xs"
                  options={state.accounts.map((a) => ({
                    value: a.id,
                    label: `To: ${a.name}`,
                  }))}
                />
                <input
                  type="text"
                  value={txAmt}
                  onChange={(e) => setTxAmt(e.target.value)}
                  placeholder="Amount"
                  className="m-input !h-[34px] w-full sm:w-[110px]"
                />
                <input
                  type="text"
                  value={txNote}
                  onChange={(e) => setTxNote(e.target.value)}
                  placeholder="Note (opt)"
                  className="m-input !h-[34px] w-full sm:flex-1 sm:min-w-[120px]"
                />
                <button type="submit" className="m-btn-secondary !h-[34px] !text-xs col-span-2 sm:col-span-1">
                  <Check size={13} />
                  <span>Transfer</span>
                </button>
              </form>
            )}
          </div>

          {/* 4 Symmetric Cross-Industry Calculators (2x2 Grid) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
            <div className="m-card p-5 flex flex-col justify-between min-h-[268px]">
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
                <div className="m-elevated p-3 flex items-center justify-between">
                  <span className="text-xs text-[var(--text-muted)]">Each Share</span>
                  <span className="text-lg font-bold">
                    {formatMoney(perPersonCents, state.currency, state.privacy_mode)}
                  </span>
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

            <div className="m-card p-5 flex flex-col justify-between min-h-[268px]">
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
                For retail, e-commerce, restaurants &amp; agency pricing.
              </div>
            </div>

            <div className="m-card p-5 flex flex-col justify-between min-h-[250px]">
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
                <div className="m-elevated p-3 flex items-center justify-between">
                  <span className="text-xs text-[var(--text-muted)]">Estimated Runway</span>
                  <span className="text-lg font-bold">
                    {runwayMonths > 0 ? `${runwayMonths.toFixed(1)} months` : "—"}
                  </span>
                </div>
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-3">
                For startups, freelancers &amp; personal emergency funds.
              </div>
            </div>

            <div className="m-card p-5 flex flex-col justify-between min-h-[250px]">
              <div className="space-y-3">
                <h3 className="text-[14.5px] font-bold">Loan / EMI Calculator</h3>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                      Principal
                    </label>
                    <input
                      type="text"
                      value={loanPrincipal}
                      onChange={(e) => setLoanPrincipal(e.target.value)}
                      className="m-input w-full !h-[34px]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                      Rate % / yr
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.1"
                      value={loanRate}
                      onChange={(e) => setLoanRate(e.target.value)}
                      className="m-input w-full !h-[34px]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                      Months
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={loanMonths}
                      onChange={(e) => setLoanMonths(e.target.value)}
                      className="m-input w-full !h-[34px]"
                    />
                  </div>
                </div>
                <div className="m-elevated p-3 space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Monthly EMI</span>
                    <span className="font-bold text-[14px]">
                      {formatMoney(Math.round(emiVal * 100), state.currency, state.privacy_mode)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">Total Interest</span>
                    <span className="font-semibold">
                      {formatMoney(
                        Math.round(totalInterestVal * 100),
                        state.currency,
                        state.privacy_mode
                      )}
                    </span>
                  </div>
                </div>
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-3">
                Plan equipment financing, business loans &amp; personal EMIs.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PEOPLE & SPLIT EXPENSES (IOUs) */}
      {subTab === "people_ious" && (() => {
        const ious = state.ious || [];
        const openIous = ious.filter((i) => !i.settled);
        const settledIous = ious.filter((i) => i.settled);
        const owedToYou = openIous
          .filter((i) => i.direction === "lent")
          .reduce((a, i) => a + Math.max(0, i.amount - i.paid_amount), 0);
        const youOwe = openIous
          .filter((i) => i.direction === "borrowed")
          .reduce((a, i) => a + Math.max(0, i.amount - i.paid_amount), 0);
        const netIou = owedToYou - youOwe;

        const parsedNames = iouPeople
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const previewTotalCents = parseMoneyInput(iouAmount) ?? 0;
        const shouldSplit = parsedNames.length > 1 && iouSplitEqual;
        const previewDivisor = shouldSplit
          ? parsedNames.length + (iouDirection === "lent" && iouIncludeMe ? 1 : 0)
          : 1;
        const previewPerPerson =
          previewTotalCents > 0 ? Math.max(1, Math.round(previewTotalCents / previewDivisor)) : 0;

        const handleAddIou = async (e: React.FormEvent) => {
          e.preventDefault();
          if (parsedNames.length === 0 || previewTotalCents <= 0) {
            onError("Enter person name(s) and a valid positive amount.");
            return;
          }
          for (const person of parsedNames) {
            await onUpsertIou({
              id: crypto.randomUUID(),
              person,
              direction: iouDirection,
              amount: previewPerPerson,
              paid_amount: 0,
              note: iouNote.trim(),
              date: todayIntDate(),
              due_date: null,
              settled: false,
              settled_expense_id: null,
            });
          }
          setIouPeople("");
          setIouAmount("");
          setIouNote("");
        };

        return (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-stretch">
              <div className="m-card p-5 h-[112px] flex flex-col justify-between">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Owed to You (Lent)
                </span>
                <span className="text-2xl font-bold text-[var(--green)]">
                  {formatMoney(owedToYou, state.currency, state.privacy_mode)}
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {openIous.filter((i) => i.direction === "lent").length} open record(s)
                </span>
              </div>
              <div className="m-card p-5 h-[112px] flex flex-col justify-between">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  You Owe (Borrowed)
                </span>
                <span className="text-2xl font-bold text-[var(--red)]">
                  {formatMoney(youOwe, state.currency, state.privacy_mode)}
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {openIous.filter((i) => i.direction === "borrowed").length} open record(s)
                </span>
              </div>
              <div className="m-card p-5 h-[112px] flex flex-col justify-between">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Net People Balance
                </span>
                <span
                  className={`text-2xl font-bold ${
                    netIou >= 0 ? "text-[var(--green)]" : "text-[var(--red)]"
                  }`}
                >
                  {netIou > 0 ? "+" : ""}
                  {formatMoney(netIou, state.currency, state.privacy_mode)}
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  Settling auto-logs to Transactions
                </span>
              </div>
            </div>

            <form onSubmit={handleAddIou} className="m-card p-5 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h3 className="text-[15px] font-bold text-[var(--text-primary)]">
                    Record IOU or Split a Bill
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Tip: Separate names with commas (e.g. &quot;Rahul, Priya&quot;) to split a bill equally in one click
                  </p>
                </div>
                <div className="h-[34px] p-1 rounded-[10px] bg-[var(--bg-input)] border border-[var(--border-subtle)] inline-flex items-center">
                  <button
                    type="button"
                    onClick={() => setIouDirection("lent")}
                    className={`h-full px-3 rounded-[7px] text-xs font-semibold cursor-pointer ${
                      iouDirection === "lent"
                        ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    They Owe Me
                  </button>
                  <button
                    type="button"
                    onClick={() => setIouDirection("borrowed")}
                    className={`h-full px-3 rounded-[7px] text-xs font-semibold cursor-pointer ${
                      iouDirection === "borrowed"
                        ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    I Owe Them
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                <input
                  type="text"
                  value={iouPeople}
                  onChange={(e) => setIouPeople(e.target.value)}
                  placeholder="Person name(s), comma-separated..."
                  className="m-input flex-1 min-w-[200px]"
                />
                <input
                  type="text"
                  value={iouAmount}
                  onChange={(e) => setIouAmount(e.target.value)}
                  placeholder="Total amount..."
                  className="m-input w-[130px]"
                />
                <input
                  type="text"
                  value={iouNote}
                  onChange={(e) => setIouNote(e.target.value)}
                  placeholder="Reason (e.g. Dinner, Trip, Client Reimb.)"
                  className="m-input flex-1 min-w-[180px]"
                />
                <button type="submit" className="m-btn-primary shrink-0">
                  <Plus size={14} />
                  <span>Add IOU</span>
                </button>
              </div>

              {parsedNames.length > 1 && (
                <div className="flex items-center gap-5 text-xs text-[var(--text-secondary)] flex-wrap">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={iouSplitEqual}
                      onChange={(e) => setIouSplitEqual(e.target.checked)}
                    />
                    <span>Split total amount equally</span>
                  </label>
                  {iouSplitEqual && iouDirection === "lent" && (
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={iouIncludeMe}
                        onChange={(e) => setIouIncludeMe(e.target.checked)}
                      />
                      <span>Include my own share in split</span>
                    </label>
                  )}
                </div>
              )}

              {parsedNames.length > 0 && previewPerPerson > 0 && (
                <div className="px-3 py-2 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] tabular-nums">
                  {parsedNames.length === 1 ? (
                    <>
                      <strong className="text-[var(--text-primary)]">{parsedNames[0]}</strong>{" "}
                      {iouDirection === "lent" ? "will owe you" : "is owed"}{" "}
                      <strong className="text-[var(--accent)]">
                        {formatMoney(previewPerPerson, state.currency, state.privacy_mode)}
                      </strong>
                    </>
                  ) : shouldSplit ? (
                    <>
                      Splitting{" "}
                      <strong className="text-[var(--text-primary)]">
                        {formatMoney(previewTotalCents, state.currency, state.privacy_mode)}
                      </strong>{" "}
                      across {previewDivisor} people{iouDirection === "lent" && iouIncludeMe ? " (incl. you)" : ""} ={" "}
                      <strong className="text-[var(--accent)]">
                        {formatMoney(previewPerPerson, state.currency, state.privacy_mode)}
                      </strong>{" "}
                      each ({parsedNames.length} records)
                    </>
                  ) : (
                    <>
                      Recording{" "}
                      <strong className="text-[var(--accent)]">
                        {formatMoney(previewPerPerson, state.currency, state.privacy_mode)}
                      </strong>{" "}
                      each for {parsedNames.length} people
                    </>
                  )}
                </div>
              )}
            </form>

            <div className="m-card p-5 space-y-3">
              <h3 className="text-[15px] font-bold text-[var(--text-primary)]">
                Open Balances ({openIous.length})
              </h3>
              {openIous.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                  All settled! No open IOUs right now.
                </p>
              ) : (
                <div className="space-y-2">
                  {openIous.map((iou) => {
                    const rem = Math.max(0, iou.amount - iou.paid_amount);
                    const pct = iou.amount > 0 ? Math.round((iou.paid_amount / iou.amount) * 100) : 0;
                    const partStr = iouPartialInputs[iou.id] ?? "";
                    return (
                      <div
                        key={iou.id}
                        className="m-elevated px-4 py-3 flex items-center justify-between gap-3 flex-wrap"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[13.5px] text-[var(--text-primary)]">
                              {iou.person}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                iou.direction === "lent"
                                  ? "bg-[var(--green-soft)] text-[var(--green)]"
                                  : "bg-[var(--red-soft)] text-[var(--red)]"
                              }`}
                            >
                              {iou.direction === "lent" ? "Owes you" : "You owe"}
                            </span>
                            <span className="text-[11px] text-[var(--text-muted)]">
                              {formatIntDatePretty(iou.date)}
                            </span>
                          </div>
                          {iou.note && (
                            <div className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                              {iou.note}
                            </div>
                          )}
                          {iou.paid_amount > 0 && (
                            <div className="text-[11px] text-[var(--accent)] mt-0.5">
                              Paid {formatMoney(iou.paid_amount, state.currency, state.privacy_mode)} of{" "}
                              {formatMoney(iou.amount, state.currency, state.privacy_mode)} ({pct}%)
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[14px] font-bold mr-1 ${
                              iou.direction === "lent" ? "text-[var(--green)]" : "text-[var(--red)]"
                            }`}
                          >
                            {formatMoney(rem, state.currency, state.privacy_mode)}
                          </span>
                          <input
                            type="text"
                            value={partStr}
                            onChange={(e) =>
                              setIouPartialInputs((p) => ({ ...p, [iou.id]: e.target.value }))
                            }
                            placeholder="Partial..."
                            className="m-input !h-[32px] !text-xs w-[84px]"
                          />
                          {partStr.trim() ? (
                            <button
                              type="button"
                              onClick={async () => {
                                const c = parseMoneyInput(partStr);
                                if (c && c > 0) {
                                  await onSettleIou(iou.id, c);
                                  setIouPartialInputs((p) => ({ ...p, [iou.id]: "" }));
                                }
                              }}
                              className="m-btn-secondary !h-[32px] !px-2.5 !text-xs"
                            >
                              Pay Part
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSettleIou(iou.id)}
                              className="m-btn-primary !h-[32px] !px-3 !text-xs"
                            >
                              <Check size={13} />
                              <span>Settle Up</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteIou(iou.id)}
                            className="m-icon-btn !w-8 !h-8 hover:!text-[var(--red)]"
                            title="Delete IOU"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {settledIous.length > 0 && (
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Settled History ({settledIous.length})
                  </div>
                  {settledIous.slice(0, 8).map((iou) => (
                    <div
                      key={iou.id}
                      className="px-3 py-2 rounded-lg bg-[var(--bg-elevated)]/60 flex items-center justify-between text-xs text-[var(--text-muted)]"
                    >
                      <span className="flex items-center gap-2">
                        <CheckCircle2 size={13} className="text-[var(--green)]" />
                        <strong className="text-[var(--text-secondary)]">{iou.person}</strong>
                        {iou.note && <span>&bull; {iou.note}</span>}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">
                          {formatMoney(iou.amount, state.currency, state.privacy_mode)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteIou(iou.id)}
                          className="hover:text-[var(--red)] cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
});
