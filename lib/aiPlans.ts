import type { AppStatePayload, AiPlanId, OwnedAiPlansMap, PaidAiPlanId } from "./types";

export interface AiPlanDefinition {
  id: AiPlanId;
  name: string;
  tagline: string;
  monthlyInr: number;
  dailyLimit: number;
  monthlyLimit: number;
  features: string[];
  highlighted?: boolean;
}

export const AI_PLANS: AiPlanDefinition[] = [
  {
    id: "free",
    name: "Free",
    tagline: "Default offline ledger & light AI",
    monthlyInr: 0,
    dailyLimit: 10,
    monthlyLimit: 100,
    features: [
      "10 AI requests per day · 100 per month",
      "Offline SQLite & Android vault",
      "Phone-first QR Wi-Fi live sync",
      "PDF receipts & CSV import/export",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    tagline: "Daily receipt scanning & full advisor",
    monthlyInr: 199,
    dailyLimit: 100,
    monthlyLimit: 1500,
    highlighted: true,
    features: [
      "100 AI requests per day · 1,500 per month",
      "Priority AI Receipt & UPI Vision OCR",
      "Unlimited AI insights & monthly verdicts",
      "Smart batch CSV auto-categorization",
    ],
  },
  {
    id: "business",
    name: "Business",
    tagline: "High-volume studio, retail & GST teams",
    monthlyInr: 499,
    dailyLimit: 500,
    monthlyLimit: 10000,
    features: [
      "500 AI requests per day · 10,000 per month",
      "Multi-collection AI workflows & tax audits",
      "High-volume receipt & invoice extraction",
      "Priority updates & verified Razorpay billing",
    ],
  },
];

export function getAiPlanDef(planId?: string | null): AiPlanDefinition {
  return AI_PLANS.find((p) => p.id === planId) || AI_PLANS[0];
}

export function todayIsoDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function currentYmStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Returns currently active (unexpired) paid plans the user has paid for this month.
 * Migrates legacy single `ai_plan` + `ai_plan_expires_at` seamlessly.
 */
export function getActivePaidPlans(
  state: Partial<AppStatePayload> | null | undefined,
  nowMs: number = Date.now()
): OwnedAiPlansMap {
  const result: OwnedAiPlansMap = {};
  const rawMap = state?.ai_owned_plans || {};
  for (const pid of ["pro", "business"] as PaidAiPlanId[]) {
    const entry = rawMap[pid];
    if (entry && entry.expiresAt) {
      const expMs = Date.parse(entry.expiresAt);
      if (Number.isFinite(expMs) && expMs > nowMs) {
        result[pid] = entry;
      }
    }
  }
  // Backwards compatibility with single ai_plan_expires_at
  const legacyPlan = state?.ai_plan;
  if ((legacyPlan === "pro" || legacyPlan === "business") && !result[legacyPlan]) {
    const expStr = state?.ai_plan_expires_at;
    const expMs = expStr ? Date.parse(expStr) : NaN;
    if (Number.isFinite(expMs) && expMs > nowMs) {
      result[legacyPlan] = {
        expiresAt: expStr!,
        paymentId: state?.razorpay_last_payment_id || "",
        activatedAt: "",
      };
    }
  }
  return result;
}

/**
 * Resolves the user's effective active plan:
 * - If user has paid plans active, they NEVER fall back to Free until expiry.
 * - If their selected plan is active, use it; otherwise pick their highest active paid plan.
 * - If no paid plans are active, use Free.
 */
export function resolveEffectivePlanId(
  state: Partial<AppStatePayload> | null | undefined
): AiPlanId {
  const activePaid = getActivePaidPlans(state);
  const selected = state?.ai_plan;
  if ((selected === "pro" || selected === "business") && activePaid[selected]) {
    return selected;
  }
  if (activePaid.business) return "business";
  if (activePaid.pro) return "pro";
  return "free";
}

export interface AiQuotaStatus {
  plan: AiPlanDefinition;
  activePaidPlans: OwnedAiPlansMap;
  hasActivePaidPlan: boolean;
  aiEnabled: boolean;
  isByok: boolean;
  dailyUsed: number;
  dailyLimit: number;
  dailyRemaining: number;
  dailyPct: number;
  monthlyUsed: number;
  monthlyLimit: number;
  monthlyRemaining: number;
  monthlyPct: number;
  dailyExceeded: boolean;
  monthlyExceeded: boolean;
  blockedReason: string | null;
}

export function getAiQuotaStatus(state: Partial<AppStatePayload> | null | undefined): AiQuotaStatus {
  const activePaidPlans = getActivePaidPlans(state);
  const hasActivePaidPlan = Boolean(activePaidPlans.pro || activePaidPlans.business);
  const effectivePlanId = resolveEffectivePlanId(state);
  const plan = getAiPlanDef(effectivePlanId);
  const aiEnabled = state?.ai_enabled !== false;
  const isByok = false; // Managed plans only
  const today = todayIsoDate();
  const ym = currentYmStr();

  const dailyUsed = state?.ai_daily_date === today ? Math.max(0, Number(state?.ai_daily_count || 0)) : 0;
  const monthlyUsed = state?.ai_monthly_ym === ym ? Math.max(0, Number(state?.ai_monthly_count || 0)) : 0;

  const dailyRemaining = Math.max(0, plan.dailyLimit - dailyUsed);
  const monthlyRemaining = Math.max(0, plan.monthlyLimit - monthlyUsed);
  const dailyPct = Math.min(100, Math.round((dailyUsed / Math.max(1, plan.dailyLimit)) * 100));
  const monthlyPct = Math.min(100, Math.round((monthlyUsed / Math.max(1, plan.monthlyLimit)) * 100));

  const dailyExceeded = dailyUsed >= plan.dailyLimit;
  const monthlyExceeded = monthlyUsed >= plan.monthlyLimit;

  let blockedReason: string | null = null;
  if (!aiEnabled) {
    blockedReason = "SpendTrace AI is turned off. Enable it in Settings → AI & Limits.";
  } else if (monthlyExceeded) {
    blockedReason = `Monthly AI limit reached (${monthlyUsed}/${plan.monthlyLimit} on ${plan.name} plan). Upgrade in Settings → Pricing.`;
  } else if (dailyExceeded) {
    blockedReason = `Daily AI limit reached (${dailyUsed}/${plan.dailyLimit} on ${plan.name} plan). Resets tomorrow or upgrade in Settings → Pricing.`;
  }

  return {
    plan,
    activePaidPlans,
    hasActivePaidPlan,
    aiEnabled,
    isByok,
    dailyUsed,
    dailyLimit: plan.dailyLimit,
    dailyRemaining,
    dailyPct,
    monthlyUsed,
    monthlyLimit: plan.monthlyLimit,
    monthlyRemaining,
    monthlyPct,
    dailyExceeded,
    monthlyExceeded,
    blockedReason,
  };
}

let razorpayLoadPromise: Promise<boolean> | null = null;

export function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if ((window as unknown as { Razorpay?: unknown }).Razorpay) {
    return Promise.resolve(true);
  }
  if (razorpayLoadPromise) return razorpayLoadPromise;
  razorpayLoadPromise = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean((window as unknown as { Razorpay?: unknown }).Razorpay));
    script.onerror = () => {
      razorpayLoadPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });
  return razorpayLoadPromise;
}
