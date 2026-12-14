import "server-only";

// Public read side of the /pricing page. Only active plans the admin has marked
// "Show on pricing page" are listed, and only public fields leave the server
// (no subscriber counts or internal flags). Card bullets are worded from the
// limits and switches (lib/plan-highlights.ts), not the admin Features text.

import { cache } from "react";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { plans, user } from "@/db/schema";
import { ACCENT_KEYS, type AccentKey, type Currency } from "@/lib/admin/plans-model";
import { aiActionsEstimate, DEFAULT_TOKENS_PER_ACTION } from "@/lib/central-ai-model";
import { getAiRates } from "@/lib/ai-rates";
import { atsPeriodOf, type AtsPeriod } from "@/lib/ats-reports/limits";

export interface PublicPlan {
  id: string;
  name: string;
  /** Plain text (the admin description is rich HTML; tags are dropped). */
  summary: string;
  accent: AccentKey;
  isFree: boolean;
  /** Free plan only: days of access (0 = never expires). */
  freeDurationDays: number;
  /** 0 = that interval isn't offered. */
  monthlyPrice: number;
  yearlyPrice: number;
  currency: Currency;
  popular: boolean;
  /** null = unlimited. */
  limitActiveLeads: number | null;
  limitResumes: number | null;
  /** Per-user AI tokens a day and a month (free plan: in total); null = unlimited. */
  aiTokensDaily: number | null;
  aiTokensMonthly: number | null;
  /** About how many AI actions the monthly limit (free plan: the total) allows, for buyers (central AI D20); null = unlimited. */
  aiActions: number | null;
  allowAiDrafts: boolean;
  allowAiEmailReading: boolean;
  allowNotes: boolean;
  allowSalaryInsight: boolean;
  /** ATS reports: null = unlimited, 0 = not included. */
  atsReportsLimit: number | null;
  atsReportsPeriod: AtsPeriod;
  allowCustomPrompts: boolean;
  prioritySupport: boolean;
  /** AI mock interviews included: once ever on the Free plan; on a paid plan, for each monthly term. */
  aiInterviewsIncluded: number;
  /** On a paid plan, for a yearly term. */
  aiInterviewsIncludedYearly: number;
}

function toText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** Public fields of a plan row (also used for the in-app plan picker). */
export function toPublicPlan(r: typeof plans.$inferSelect, tokensPerAction = DEFAULT_TOKENS_PER_ACTION): PublicPlan {
  return {
    id: r.id,
    name: r.name,
    summary: toText(r.description),
    accent: ((ACCENT_KEYS as string[]).includes(r.accent) ? r.accent : "indigo") as AccentKey,
    isFree: r.isFree,
    freeDurationDays: r.freeDurationDays,
    monthlyPrice: r.monthlyPrice,
    yearlyPrice: r.yearlyPrice,
    currency: (r.currency === "USD" ? "USD" : "INR") as Currency,
    popular: r.popular,
    limitActiveLeads: r.limitActiveLeads,
    limitResumes: r.limitResumes,
    aiTokensDaily: r.aiTokensDaily,
    aiTokensMonthly: r.aiTokensMonthly,
    aiActions: r.aiTokensMonthly === null ? null : aiActionsEstimate(r.aiTokensMonthly, tokensPerAction),
    allowAiDrafts: r.allowAiDrafts,
    allowAiEmailReading: r.allowAiEmailReading,
    allowNotes: r.allowNotes,
    allowSalaryInsight: r.allowSalaryInsight,
    atsReportsLimit: r.atsReportsLimit,
    atsReportsPeriod: atsPeriodOf(r.atsReportsPeriod),
    allowCustomPrompts: r.allowCustomPrompts,
    prioritySupport: r.prioritySupport,
    aiInterviewsIncluded: r.aiInterviewsIncluded,
    aiInterviewsIncludedYearly: r.aiInterviewsIncludedYearly,
  };
}

/** Plans for the public pricing page: free first, then by monthly price. Build-safe. */
export const getPricingPlans = cache(async (): Promise<PublicPlan[]> => {
  try {
    const rows = await db
      .select()
      .from(plans)
      .where(and(eq(plans.status, "active"), eq(plans.showOnPricing, true)))
      .orderBy(desc(plans.isFree), asc(plans.monthlyPrice), asc(plans.yearlyPrice));
    const { tokensPerAction } = await getAiRates();
    return rows.map((r) => toPublicPlan(r, tokensPerAction));
  } catch {
    // DB unavailable (e.g. `next build`).
    return [];
  }
});

/** The signed-in user's plan id, to mark "Your plan" on the page. */
export async function getUserPlanId(userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const [u] = await db.select({ planId: user.planId }).from(user).where(eq(user.id, userId));
  return u?.planId ?? null;
}
