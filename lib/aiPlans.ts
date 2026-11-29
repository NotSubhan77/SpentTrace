import type { AppStatePayload, AiPlanId } from "./types";

export interface AiPlanDefinition {
  id: AiPlanId;
  name: string;
  tagline: string;
  monthlyInr: number;
  yearlyInr: number;
  dailyLimit: number;
  monthlyLimit: number;
  features: string[];
  highlighted?: boolean;
}

export const AI_PLANS: AiPlanDefinition[] = [
  {
    id: "free",
    name: "Free",
    tagline: "Essential offline ledger & light AI",
    monthlyInr: 0,
    yearlyInr: 0,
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
    yearlyInr: 1999,
    dailyLimit: 100,
    monthlyLimit: 1500,
    highlighted: true,
    features: [
      "100 AI requests per day · 1,500 per month",
      "Priority AI Receipt & UPI Vision OCR",
      "Unlimited AI insights & monthly conclusions",
      "Smart batch CSV auto-categorization",
    ],
  },
  {
    id: "business",
    name: "Business",
    tagline: "High-volume studio, retail & GST teams",
    monthlyInr: 499,
    yearlyInr: 4999,
    dailyLimit: 500,
    monthlyLimit: 10000,
    features: [
      "500 AI requests per day · 10,000 per month",
      "Multi-collection AI workflows & tax audits",
      "High-volume receipt & invoice extraction",
      "Priority updates & Razorpay billing receipt",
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

export interface AiQuotaStatus {
  plan: AiPlanDefinition;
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
  const plan = getAiPlanDef(state?.ai_plan);
  const aiEnabled = state?.ai_enabled !== false;
  const isByok = Boolean(state?.ai_byok_enabled && state?.gemini_api_key?.trim());
  const today = todayIsoDate();
  const ym = currentYmStr();

  const dailyUsed = state?.ai_daily_date === today ? Math.max(0, Number(state?.ai_daily_count || 0)) : 0;
  const monthlyUsed = state?.ai_monthly_ym === ym ? Math.max(0, Number(state?.ai_monthly_count || 0)) : 0;

  const dailyRemaining = Math.max(0, plan.dailyLimit - dailyUsed);
  const monthlyRemaining = Math.max(0, plan.monthlyLimit - monthlyUsed);
  const dailyPct = Math.min(100, Math.round((dailyUsed / Math.max(1, plan.dailyLimit)) * 100));
  const monthlyPct = Math.min(100, Math.round((monthlyUsed / Math.max(1, plan.monthlyLimit)) * 100));

  const dailyExceeded = !isByok && dailyUsed >= plan.dailyLimit;
  const monthlyExceeded = !isByok && monthlyUsed >= plan.monthlyLimit;

  let blockedReason: string | null = null;
  if (!aiEnabled) {
    blockedReason = "SpendTrace AI is turned off. Enable it in Settings → AI & Limits.";
  } else if (monthlyExceeded) {
    blockedReason = `Monthly AI limit reached (${monthlyUsed}/${plan.monthlyLimit} on ${plan.name} plan). Upgrade in Settings → Pricing or add your own Gemini API key.`;
  } else if (dailyExceeded) {
    blockedReason = `Daily AI limit reached (${dailyUsed}/${plan.dailyLimit} on ${plan.name} plan). Resets tomorrow or upgrade in Settings → Pricing.`;
  }

  return {
    plan,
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
