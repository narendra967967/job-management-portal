import "server-only";

// ATS reports on the server: what a plan allows, starting a check, running it in
// the background, and reading the results. Everything is scoped to one user.

import { and, count, desc, eq, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { atsReports, atsReportUses } from "@/db/schema";
import { getAtsPlanLimit } from "@/lib/entitlements";
import { runAtsReport } from "./engine";
import { atsUsedUpText, type AtsUsage } from "./limits";
import type { AtsReport, AtsReportSummary, AtsResultData, AtsTargetKind } from "./model";

/** A check that's been running this long was cut off (a restart), so it's given back. */
const STUCK_MINUTES = 5;

type Exec = Pick<typeof db, "execute">;

async function countUses(exec: Exec, userId: string, plan: Awaited<ReturnType<typeof getAtsPlanLimit>>): Promise<number> {
  const within =
    plan.period === "total"
      ? // A free plan counts once ever; a paid one within the term it was used in.
        plan.isFree
        ? sql`true`
        : sql`plan_ends_at is not distinct from ${plan.planEndsAt ? plan.planEndsAt.toISOString() : null}::timestamptz`
      : sql`used_at >= date_trunc(${sql.raw(`'${plan.period}'`)}, now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'`;
  const r = await exec.execute(sql`select count(*)::int as n from ats_report_uses where user_id = ${userId} and ${within}`);
  return Number((r as unknown as { rows: { n: number }[] }).rows[0]?.n ?? 0);
}

export async function getAtsUsage(userId: string): Promise<AtsUsage> {
  const plan = await getAtsPlanLimit(userId);
  const used = plan.limit === null ? 0 : await countUses(db, userId, plan);
  return { limit: plan.limit, period: plan.period, used, left: plan.limit === null ? null : Math.max(0, plan.limit - used) };
}

export interface NewAtsReport {
  origin: "app" | "public";
  resumeId: string | null;
  resumeLabel: string;
  resumeText: string;
  kind: AtsTargetKind;
  role: string;
  company: string;
  leadId: string | null;
  jobText: string;
}

/** Counts the check against the plan and stores it as running. One lock per user, so two clicks can't share the last one. */
export async function reserveAtsReport(userId: string, v: NewAtsReport): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const plan = await getAtsPlanLimit(userId);
  if (plan.limit === 0) return { ok: false, error: atsUsedUpText(plan) };
  await clearStuck(userId);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${userId}:ats`}, 0))`);
    const [busy] = await tx
      .select({ id: atsReports.id })
      .from(atsReports)
      .where(and(eq(atsReports.userId, userId), eq(atsReports.status, "running")))
      .limit(1);
    if (busy) return { ok: false as const, error: "A check is already running. Wait for it to finish, then start the next one." };
    if (plan.limit !== null && (await countUses(tx, userId, plan)) >= plan.limit) return { ok: false as const, error: atsUsedUpText(plan) };
    const [row] = await tx
      .insert(atsReports)
      .values({ userId, ...v, status: "running", startedAt: new Date() })
      .returning({ id: atsReports.id });
    await tx.insert(atsReportUses).values({ userId, reportId: row.id, planEndsAt: plan.planEndsAt });
    return { ok: true as const, id: row.id };
  });
}

/** Runs a reserved check. Never throws: a failure gives the check back and marks the report. */
export async function runReservedAtsReport(userId: string, id: string): Promise<void> {
  const mine = and(eq(atsReports.id, id), eq(atsReports.userId, userId));
  try {
    const [r] = await db.select().from(atsReports).where(and(mine, eq(atsReports.status, "running")));
    if (!r) return;
    const { score, result } = await runAtsReport(userId, r);
    // Still running: it may have been deleted or given up on meanwhile.
    await db.update(atsReports).set({ status: "ready", score, result }).where(and(mine, eq(atsReports.status, "running")));
  } catch (e) {
    console.error("[ats] report failed:", e instanceof Error ? e.message : e);
    await fail(userId, [id]).catch(() => {});
  }
}

async function fail(userId: string, ids: string[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(atsReports).set({ status: "failed" }).where(and(eq(atsReports.userId, userId), inArray(atsReports.id, ids), eq(atsReports.status, "running")));
    await tx.delete(atsReportUses).where(and(eq(atsReportUses.userId, userId), inArray(atsReportUses.reportId, ids)));
  });
}

async function clearStuck(userId: string): Promise<void> {
  const stuck = await db
    .select({ id: atsReports.id })
    .from(atsReports)
    .where(and(eq(atsReports.userId, userId), eq(atsReports.status, "running"), lt(atsReports.startedAt, new Date(Date.now() - STUCK_MINUTES * 60_000))));
  if (stuck.length) await fail(userId, stuck.map((s) => s.id));
}

type Row = typeof atsReports.$inferSelect;

function summary(r: Row): AtsReportSummary {
  const res = r.result as AtsResultData | null;
  return {
    id: r.id,
    date: r.createdAt.toISOString(),
    status: r.status === "ready" ? "ready" : r.status === "failed" ? "failed" : "running",
    isNew: r.status === "ready" && !r.seenAt,
    resumeLabel: r.resumeLabel,
    resumeId: r.resumeId ?? undefined,
    kind: r.kind as AtsTargetKind,
    role: r.role,
    company: r.company || undefined,
    leadId: r.leadId ?? undefined,
    score: r.score ?? 0,
    found: res?.keywords.filter((k) => k.found).length ?? 0,
    missing: res?.keywords.filter((k) => !k.found).length ?? 0,
  };
}

export async function listAtsReports(userId: string): Promise<AtsReportSummary[]> {
  await clearStuck(userId);
  const rows = await db.select().from(atsReports).where(eq(atsReports.userId, userId)).orderBy(desc(atsReports.createdAt)).limit(500);
  return rows.map(summary);
}

/** A ready report, marked as opened, with the last one for the same job to compare with. */
export async function openAtsReport(userId: string, id: string): Promise<AtsReport | null> {
  const [r] = await db.select().from(atsReports).where(and(eq(atsReports.id, id), eq(atsReports.userId, userId), eq(atsReports.status, "ready")));
  if (!r) return null;
  if (!r.seenAt) await db.update(atsReports).set({ seenAt: new Date() }).where(eq(atsReports.id, r.id));
  const [before] = await db
    .select()
    .from(atsReports)
    .where(
      and(
        eq(atsReports.userId, userId),
        eq(atsReports.status, "ready"),
        ne(atsReports.id, r.id),
        lt(atsReports.createdAt, r.createdAt),
        sql`lower(${atsReports.role}) = lower(${r.role})`,
        sql`lower(${atsReports.company}) = lower(${r.company})`,
      ),
    )
    .orderBy(desc(atsReports.createdAt))
    .limit(1);
  const last = before?.result as AtsResultData | undefined;
  return {
    ...summary(r),
    ...(r.result as AtsResultData),
    previous: before && last ? { score: before.score ?? 0, parts: Object.fromEntries(last.parts.map((p) => [p.key, p.score])) } : null,
  };
}

/** What a past report was checked against, to start the next one from. */
export async function atsReportJob(userId: string, id: string): Promise<{ kind: AtsTargetKind; role: string; company: string; jobText: string; leadId: string | null; resumeId: string | null } | null> {
  const [r] = await db.select().from(atsReports).where(and(eq(atsReports.id, id), eq(atsReports.userId, userId)));
  return r ? { kind: r.kind as AtsTargetKind, role: r.role, company: r.company, jobText: r.jobText, leadId: r.leadId, resumeId: r.resumeId } : null;
}

export async function deleteAtsReports(userId: string, ids: string[]): Promise<number> {
  const rows = await db.delete(atsReports).where(and(eq(atsReports.userId, userId), inArray(atsReports.id, ids))).returning({ id: atsReports.id });
  return rows.length;
}

/** For the menu: ready reports nobody has opened, and whether a check is under way. */
export async function atsMenuState(userId: string): Promise<{ unseen: number; working: boolean }> {
  const [[u], [w]] = await Promise.all([
    db.select({ n: count() }).from(atsReports).where(and(eq(atsReports.userId, userId), eq(atsReports.status, "ready"), isNull(atsReports.seenAt))),
    db.select({ n: count() }).from(atsReports).where(and(eq(atsReports.userId, userId), inArray(atsReports.status, ["running", "waiting"]))),
  ]);
  return { unseen: Number(u?.n ?? 0), working: Number(w?.n ?? 0) > 0 };
}

export async function atsReportStatus(userId: string, id: string): Promise<"running" | "ready" | "failed" | null> {
  await clearStuck(userId);
  const [r] = await db.select({ status: atsReports.status }).from(atsReports).where(and(eq(atsReports.id, id), eq(atsReports.userId, userId)));
  return r ? (r.status === "ready" || r.status === "failed" ? r.status : "running") : null;
}

/** The newest ready report of each resume, for Settings → Resumes. */
export async function latestScoreByResume(userId: string): Promise<Record<string, { id: string; score: number; role: string }>> {
  const rows = await db
    .selectDistinctOn([atsReports.resumeId], { id: atsReports.id, resumeId: atsReports.resumeId, score: atsReports.score, role: atsReports.role })
    .from(atsReports)
    .where(and(eq(atsReports.userId, userId), eq(atsReports.status, "ready"), sql`${atsReports.resumeId} is not null`))
    .orderBy(atsReports.resumeId, desc(atsReports.createdAt));
  return Object.fromEntries(rows.map((r) => [r.resumeId!, { id: r.id, score: r.score ?? 0, role: r.role }]));
}
