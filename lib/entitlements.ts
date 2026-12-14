import "server-only";

// Plan access, decided on the server from the user's plan. A user gets a
// feature when their plan has the switch on AND the plan hasn't expired; limits
// (leads, résumés) come from the plan, null = unlimited. AI token limits are
// read here too and enforced in lib/ai-allowance.ts.
// Admins always get Notes. Every gated action checks here — the UI only mirrors
// this (locked state + Upgrade), it never decides.

import { and, count, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { jobLeads, plans, user } from "@/db/schema";
import { OPEN_LEAD_STATUSES } from "@/lib/types";
import { atsPeriodOf, type AtsPlanLimit } from "@/lib/ats-reports/limits";

export interface FeatureAccess {
  notes: boolean;
  salaryInsight: boolean;
  atsCheck: boolean;
  customPrompts: boolean;
  aiDrafts: boolean;
  aiEmailReading: boolean;
  prioritySupport: boolean;
}

export const NO_FEATURES: FeatureAccess = {
  notes: false,
  salaryInsight: false,
  atsCheck: false,
  customPrompts: false,
  aiDrafts: false,
  aiEmailReading: false,
  prioritySupport: false,
};

export interface PlanLimits {
  /** Open (not archived) leads; null = unlimited. */
  activeLeads: number | null;
  resumes: number | null;
}

export const NO_LIMITS: PlanLimits = { activeLeads: null, resumes: null };

async function loadPlan(userId: string) {
  const [u] = await db
    .select({
      role: user.role,
      planId: user.planId,
      planExpiresAt: user.planExpiresAt,
      aiLimitsSet: user.aiLimitsSet,
      aiTokensDaily: user.aiTokensDaily,
      aiTokensMonthly: user.aiTokensMonthly,
    })
    .from(user)
    .where(eq(user.id, userId));
  if (!u) return null;
  const [pl] = u.planId ? await db.select().from(plans).where(eq(plans.id, u.planId)) : [];
  const expired = !!u.planExpiresAt && u.planExpiresAt.getTime() < Date.now();
  // The AI limits bought with the plan (copied at purchase); older rows fall back to the plan's.
  const ai = u.aiLimitsSet
    ? { daily: u.aiTokensDaily, monthly: u.aiTokensMonthly }
    : { daily: pl?.aiTokensDaily ?? null, monthly: pl?.aiTokensMonthly ?? null };
  return { isAdmin: u.role === "admin", expired, plan: pl ?? null, ai, planEndsAt: u.planExpiresAt };
}

export async function getFeatureAccess(userId: string): Promise<FeatureAccess> {
  const p = await loadPlan(userId);
  if (!p) return NO_FEATURES;
  const pl = p.expired ? null : p.plan;
  return {
    notes: p.isAdmin || !!pl?.allowNotes,
    salaryInsight: !!pl?.allowSalaryInsight,
    atsCheck: !!pl && pl.atsReportsLimit !== 0,
    customPrompts: !!pl?.allowCustomPrompts,
    aiDrafts: !!pl?.allowAiDrafts,
    aiEmailReading: !!pl?.allowAiEmailReading,
    prioritySupport: !!pl?.prioritySupport,
  };
}

/** The plan's limits. No plan (admin-provisioned edge case) = unlimited. */
export async function getPlanLimits(userId: string): Promise<PlanLimits> {
  const p = await loadPlan(userId);
  if (!p?.plan) return NO_LIMITS;
  return {
    activeLeads: p.plan.limitActiveLeads,
    resumes: p.plan.limitResumes,
  };
}

/**
 * A user's AI token limits (central AI D11): a day, and a month or, on a free
 * plan, the whole free access. Admins and users without a plan aren't
 * limited. An ended plan keeps its limits; its features are gated elsewhere.
 */
export async function getAiPlanLimits(userId: string): Promise<{ exempt: boolean; isFree: boolean; daily: number | null; monthly: number | null }> {
  const p = await loadPlan(userId);
  if (!p || p.isAdmin || !p.plan) return { exempt: true, isFree: false, daily: null, monthly: null };
  return { exempt: false, isFree: p.plan.isFree, daily: p.ai.daily, monthly: p.ai.monthly };
}

/**
 * A user's ATS report limit, read from their plan as it is now, and when their
 * plan term ends (a limit in total counts within one term). Admins and users
 * without a plan aren't limited.
 */
export async function getAtsPlanLimit(userId: string): Promise<AtsPlanLimit & { isFree: boolean; planEndsAt: Date | null }> {
  const p = await loadPlan(userId);
  if (!p || p.isAdmin || !p.plan) return { limit: null, period: "day", isFree: false, planEndsAt: null };
  return { limit: p.expired ? 0 : p.plan.atsReportsLimit, period: atsPeriodOf(p.plan.atsReportsPeriod), isFree: p.plan.isFree, planEndsAt: p.planEndsAt };
}

/** Message shown when a premium action is attempted without access. */
export const PREMIUM_REQUIRED =
  "This isn't included in your plan. Upgrade your plan to use it.";

/** Throw unless the user's plan includes `feature`. */
export async function requireFeature(
  userId: string,
  feature: keyof FeatureAccess,
): Promise<void> {
  const access = await getFeatureAccess(userId);
  if (!access[feature]) throw new Error(PREMIUM_REQUIRED);
}

/* ---------------- active leads ---------------- */

export async function activeLeadCount(userId: string): Promise<number> {
  const [r] = await db
    .select({ n: count() })
    .from(jobLeads)
    .where(and(eq(jobLeads.userId, userId), inArray(jobLeads.status, OPEN_LEAD_STATUSES)));
  return Number(r?.n ?? 0);
}

/** How many more open leads the user may add (null = no limit). */
export async function leadRoomLeft(userId: string): Promise<number | null> {
  const { activeLeads } = await getPlanLimits(userId);
  if (activeLeads == null) return null;
  return Math.max(0, activeLeads - (await activeLeadCount(userId)));
}

export const leadLimitMessage = (limit: number) =>
  `Your plan allows ${limit} active leads. Archive leads you're done with, or upgrade your plan for unlimited leads.`;
