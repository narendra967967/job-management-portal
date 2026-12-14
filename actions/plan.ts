"use server";

// User-side plan details for Settings → Plan. Returns the current plan (with its
// colour accent, price, limits, features, and expiry) plus whether an upgrade
// exists. "Higher value" is compared on the monthly price (the default basis;
// a per-user billing interval isn't tracked yet).

import { atsPeriodOf, type AtsPeriod } from "@/lib/ats-reports/limits";
import { and, asc, eq, gt } from "drizzle-orm";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/current-user";
import { plans, resumes, user } from "@/db/schema";
import { activeLeadCount } from "@/lib/entitlements";
import { getAiAllowance } from "@/lib/ai-allowance";
import { aiUsedPercent } from "@/lib/central-ai-model";
import { getAiRates } from "@/lib/ai-rates";
import { toPublicPlan } from "@/lib/pricing";
import { publicAiInterviewsOpen } from "@/lib/mock-interviews/config";
import type { CurrentPlanInfo, OfferPlan, TaxSettings } from "@/lib/billing-model";
import { getBillingProfile } from "@/lib/billing-data";
import { currentPlanInfo, onlinePaymentAvailable, taxOf } from "@/lib/payments/orders";

export interface MyPlanDetails {
  name: string;
  accent: string;
  isFree: boolean;
  monthlyPrice: number;
  yearlyPrice: number;
  currency: string;
  limitResumes: number | null;
  allowCustomPrompts: boolean;
  allowNotes: boolean;
  allowSalaryInsight: boolean;
  atsReportsLimit: number | null;
  atsReportsPeriod: AtsPeriod;
  limitActiveLeads: number | null;
  allowAiDrafts: boolean;
  allowAiEmailReading: boolean;
  prioritySupport: boolean;
  /** What the user has used against the limits right now. */
  usage: { activeLeads: number; resumes: number };
  /** AI used as shares of the plan's limits, never raw tokens (central AI D14); null = unlimited. */
  ai: { today: number | null; month: number | null; isFree: boolean };
  features: string[];
  freeDurationDays: number;
  /** ISO string, or null when the plan never expires. */
  expiresAt: string | null;
  /** An active plan with a higher monthly price exists. */
  upgradeAvailable: boolean;
}

export async function getMyPlanAction(): Promise<MyPlanDetails | null> {
  const u = await getSessionUser();
  if (!u) return null;

  const [row] = await db
    .select({ planId: user.planId, planExpiresAt: user.planExpiresAt })
    .from(user)
    .where(eq(user.id, u.id));
  if (!row?.planId) return null;

  const [pl] = await db.select().from(plans).where(eq(plans.id, row.planId));
  if (!pl) return null;

  // Any active plan priced higher (monthly basis) means an upgrade is available.
  const higher = await db
    .select({ id: plans.id })
    .from(plans)
    .where(and(eq(plans.status, "active"), gt(plans.monthlyPrice, pl.monthlyPrice)))
    .limit(1);

  return {
    name: pl.name,
    accent: pl.accent,
    isFree: pl.isFree,
    monthlyPrice: pl.monthlyPrice,
    yearlyPrice: pl.yearlyPrice,
    currency: pl.currency,
    limitResumes: pl.limitResumes,
    allowCustomPrompts: pl.allowCustomPrompts,
    allowNotes: pl.allowNotes,
    allowSalaryInsight: pl.allowSalaryInsight,
    atsReportsLimit: pl.atsReportsLimit,
    atsReportsPeriod: atsPeriodOf(pl.atsReportsPeriod),
    limitActiveLeads: pl.limitActiveLeads,
    allowAiDrafts: pl.allowAiDrafts,
    allowAiEmailReading: pl.allowAiEmailReading,
    prioritySupport: pl.prioritySupport,
    usage: {
      activeLeads: await activeLeadCount(u.id),
      resumes: (await db.select({ id: resumes.id }).from(resumes).where(eq(resumes.userId, u.id))).length,
    },
    ai: await getAiAllowance(u.id).then((a) => ({
      today: aiUsedPercent(a.today.used, a.today.limit),
      month: aiUsedPercent(a.month.used, a.month.limit),
      isFree: a.isFree,
    })),
    features: pl.features,
    freeDurationDays: pl.freeDurationDays,
    expiresAt: row.planExpiresAt ? row.planExpiresAt.toISOString() : null,
    upgradeAvailable: higher.length > 0,
  };
}

export interface PlanOptions {
  current: CurrentPlanInfo;
  /** The current plan has passed its expiry (limited mode). */
  expired: boolean;
  /** Plans the user can buy: active, paid, listed on the pricing page —
   *  plus their own paid plan for renewal even when it isn't listed. Cheapest first. */
  offers: OfferPlan[];
  tax: TaxSettings;
  /** A gateway is on AND Billing is complete: "Pay" runs checkout. Otherwise
   *  the user requests the plan through support. */
  online: boolean;
  /** AI mock interviews are open, so the cards show each plan's included interviews. */
  aiInterviews: boolean;
}

/** What the plan picker (Settings → Plan, Upgrade Plan) needs. Never offers a
 *  free plan: the free trial is once only and only an admin extends it. */
export async function getPlanOptionsAction(): Promise<PlanOptions | null> {
  const u = await getSessionUser();
  if (!u) return null;

  const [current, billing, online, aiInterviews] = await Promise.all([
    currentPlanInfo(u.id),
    getBillingProfile(),
    onlinePaymentAvailable(),
    publicAiInterviewsOpen(),
  ]);
  const [cur] = current.planId ? await db.select().from(plans).where(eq(plans.id, current.planId)) : [];

  const listed = await db
    .select()
    .from(plans)
    .where(and(eq(plans.status, "active"), eq(plans.isFree, false), eq(plans.showOnPricing, true)))
    .orderBy(asc(plans.monthlyPrice), asc(plans.yearlyPrice));
  const { tokensPerAction } = await getAiRates();
  const offers = listed.map((r) => toPublicPlan(r, tokensPerAction)).filter((p) => p.monthlyPrice > 0 || p.yearlyPrice > 0);
  if (cur && !cur.isFree && cur.status === "active" && !offers.some((o) => o.id === cur.id)) {
    offers.push(toPublicPlan(cur, tokensPerAction));
    offers.sort((a, b) => a.monthlyPrice - b.monthlyPrice || a.yearlyPrice - b.yearlyPrice);
  }

  return {
    current,
    expired: !!current.expiresAt && new Date(current.expiresAt).getTime() < Date.now(),
    offers,
    tax: taxOf(billing),
    online,
    aiInterviews,
  };
}
