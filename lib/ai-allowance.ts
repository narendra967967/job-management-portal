import "server-only";

import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiFreeUsage } from "@/db/schema";
import { getAiPlanLimits } from "@/lib/entitlements";
import { AI_LIMIT_REACHED, AI_MODEL_GROUPS, countsTowardPlan, type AiLimitKind } from "@/lib/central-ai-model";

// Each user's AI token limits (docs/central-ai/spec.md D11): tokens per day
// (from midnight IST) and per month (from the 1st, IST), or on a free plan the
// total for the whole free access. Input and output tokens count together, as
// the provider reports them. Only App AI features count; admin tools and mock
// interviews don't. A call is allowed while the user is under every limit, so
// the call that crosses one finishes (its tokens are known only afterwards).

export interface AiUse {
  used: number;
  /** null = unlimited. */
  limit: number | null;
}

export interface AiAllowance {
  /** Admins and users without a plan aren't limited. */
  exempt: boolean;
  isFree: boolean;
  today: AiUse;
  /** This month, or on a free plan the whole free access. */
  month: AiUse;
  /** The limit that's used up, if any. */
  blocked: AiLimitKind | null;
}

const COUNTED = AI_MODEL_GROUPS.filter((g) => g.key !== "admin").flatMap((g) => g.features).filter(countsTowardPlan);
const counted = sql.raw(`array[${COUNTED.map((f) => `'${f}'`).join(",")}]`);

/** Tokens a user's counted calls used since midnight IST and since the 1st (IST). */
async function usedSince(userId: string): Promise<{ today: number; month: number }> {
  const r = await db.execute(sql`
    with bounds as (
      select date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata' as day0,
             date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata' as month0
    )
    select
      coalesce(sum(l.tokens_in + l.tokens_out) filter (where l.created_at >= b.day0), 0)::float8 as today,
      coalesce(sum(l.tokens_in + l.tokens_out), 0)::float8 as month
    from bounds b
    left join ai_usage_log l
      on l.user_id = ${userId} and l.key_kind = 'admin' and l.created_at >= b.month0 and l.feature = any(${counted})`);
  const row = (r as unknown as { rows: { today: number; month: number }[] }).rows[0];
  return { today: Number(row?.today ?? 0), month: Number(row?.month ?? 0) };
}

async function freeTotal(userId: string): Promise<number> {
  const r = await db.execute(sql`select tokens from ai_free_usage where user_id = ${userId}`);
  return Number((r as unknown as { rows: { tokens: number }[] }).rows[0]?.tokens ?? 0);
}

export async function getAiAllowance(userId: string): Promise<AiAllowance> {
  const limits = await getAiPlanLimits(userId);
  if (limits.exempt) {
    return { exempt: true, isFree: false, today: { used: 0, limit: null }, month: { used: 0, limit: null }, blocked: null };
  }
  const [since, total] = await Promise.all([usedSince(userId), limits.isFree ? freeTotal(userId) : Promise.resolve(0)]);
  const today: AiUse = { used: since.today, limit: limits.daily };
  const month: AiUse = { used: limits.isFree ? total : since.month, limit: limits.monthly };
  const over = (u: AiUse) => u.limit !== null && u.used >= u.limit;
  const blocked: AiLimitKind | null = over(month) ? (limits.isFree ? "free" : "month") : over(today) ? "day" : null;
  return { exempt: false, isFree: limits.isFree, today, month, blocked };
}

/** Before a counted AI call: throws "AI_LIMIT_REACHED:<kind>" when a limit is used up. */
export async function assertAiAllowance(userId: string): Promise<{ freePlan: boolean }> {
  const a = await getAiAllowance(userId);
  if (a.blocked) throw new Error(`${AI_LIMIT_REACHED}:${a.blocked}`);
  return { freePlan: a.isFree };
}

/** After a counted call on a free plan: adds its tokens to the user's free total. */
export async function addFreeTokens(userId: string, tokens: number): Promise<void> {
  if (tokens <= 0) return;
  await db
    .insert(aiFreeUsage)
    .values({ userId, tokens })
    .onConflictDoUpdate({ target: aiFreeUsage.userId, set: { tokens: sql`${aiFreeUsage.tokens} + ${tokens}`, updatedAt: new Date() } });
}
