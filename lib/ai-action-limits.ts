import "server-only";

// Counting and enforcing the AI button limits (lib/ai-action-limits-model.ts).
// A try is reserved before the AI call, under a lock so parallel clicks can't
// slip past, and given back if the call fails: only tries that work count.
// Days start at midnight IST, weeks on Monday at midnight IST.

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiActionUses, aiSettings } from "@/db/schema";
import { getAiPlanLimits } from "@/lib/entitlements";
import {
  AI_ACTIONS,
  actionLimitMessage,
  normalizeActionLimits,
  type ActionLimits,
  type AiAction,
} from "@/lib/ai-action-limits-model";

export async function getActionLimits(): Promise<ActionLimits> {
  const [row] = await db.select({ limits: aiSettings.actionLimits }).from(aiSettings).where(eq(aiSettings.id, "app"));
  return normalizeActionLimits(row?.limits ?? null);
}

export async function saveActionLimits(limits: ActionLimits): Promise<void> {
  await db
    .insert(aiSettings)
    .values({ id: "app", actionLimits: limits })
    .onConflictDoUpdate({ target: aiSettings.id, set: { actionLimits: limits } });
}

/** The user's limit for a button, or undefined when they aren't limited (admins, no plan). */
async function limitFor(userId: string, action: AiAction): Promise<number | null | undefined> {
  const plan = await getAiPlanLimits(userId);
  if (plan.exempt) return undefined;
  return (await getActionLimits())[plan.isFree ? "free" : "paid"][action];
}

/** The job a per-job count belongs to; other actions count across everything. */
const jobKey = (action: AiAction, leadId?: string | null) => (AI_ACTIONS[action].perJob ? (leadId ?? null) : null);

const since = (action: AiAction) =>
  sql`date_trunc(${sql.raw(`'${AI_ACTIONS[action].period}'`)}, now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'`;

type Exec = Pick<typeof db, "execute">;

async function used(exec: Exec, userId: string, action: AiAction, lead: string | null): Promise<number> {
  const r = await exec.execute(sql`
    select count(*)::int as n from ai_action_uses
    where user_id = ${userId} and action = ${action}
      and ${lead ? sql`lead_id = ${lead}` : sql`lead_id is null`}
      and used_at >= ${since(action)}`);
  return Number((r as unknown as { rows: { n: number }[] }).rows[0]?.n ?? 0);
}

/** Tries left for the button (on this job), or null when there's no limit. */
export async function aiTriesLeft(userId: string, action: AiAction, leadId?: string | null): Promise<{ left: number; limit: number } | null> {
  const limit = await limitFor(userId, action);
  if (limit === undefined || limit === null) return null;
  return { limit, left: Math.max(0, limit - (await used(db, userId, action, jobKey(action, leadId)))) };
}

/**
 * Run an AI button's work within its limit. Refused with a plain message when
 * used up; a try whose result isn't ok (or that throws) is given back.
 */
export async function withAiActionLimit<T extends { ok: boolean }>(
  userId: string,
  action: AiAction,
  leadId: string | null,
  run: () => Promise<T>,
): Promise<T | { ok: false; error: string }> {
  const limit = await limitFor(userId, action);
  if (limit === undefined) return run();
  const lead = jobKey(action, leadId);

  const reserved = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${userId}:${action}:${lead ?? ""}`}, 0))`);
    if (limit !== null && (await used(tx, userId, action, lead)) >= limit) return null;
    const [row] = await tx.insert(aiActionUses).values({ userId, action, leadId: lead }).returning({ id: aiActionUses.id });
    return row.id;
  });
  if (!reserved) return { ok: false, error: actionLimitMessage(action, limit as number) };

  const giveBack = () => db.delete(aiActionUses).where(and(eq(aiActionUses.id, reserved), eq(aiActionUses.userId, userId)));
  try {
    const result = await run();
    if (!result.ok) await giveBack();
    return result;
  } catch (err) {
    await giveBack();
    throw err;
  }
}
