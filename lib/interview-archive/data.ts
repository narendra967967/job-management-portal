import "server-only";

// Interview archive (docs/interview-archive/spec.md), the user's side: clear the
// finished interviews from their own screens as one group, and bring a group
// back. An interview is archived while its archive_id is set; nothing else about
// it changes. Every query is scoped to the user the caller passes in.

import { and, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiInterviews, interviewArchives, interviewEvaluations, user } from "@/db/schema";
import { candidateAiOpen } from "@/lib/mock-interviews/config";
import { settleInterview } from "@/lib/mock-interviews/engine";
import { MAX_EVALUATION_TRIES, type Difficulty } from "@/lib/mock-interviews/model";
import { ARCHIVE_NAME_MAX, type ArchiveCounts, type ArchivedInterview, type ArchiveScreen, type ArchiveSummary } from "./model";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const hasReport = sql`exists (select 1 from interview_evaluations v where v.ai_interview_id = ${aiInterviews.id} and v.status = 'submitted')`;
/** Every try at the report failed, so it isn't coming (the same rule the interview job uses). */
const reportGivenUp = sql`(select count(*) from ai_interview_events e where e.interview_id = ${aiInterviews.id} and e.kind = 'evaluation_failed') >= ${MAX_EVALUATION_TRIES}`;
const past = sql`${aiInterviews.validUntil} <= now()`;

/** Over, with nothing more to come (V5). A booking past its date counts before the job has marked it. */
const finished = sql`(
  (${aiInterviews.status} in ('completed', 'stopped') and (${hasReport} or ${reportGivenUp}))
  or ${aiInterviews.status} in ('failed', 'expired')
  or (${aiInterviews.status} = 'ready' and ${past})
)`;

const onScreen = (userId: string) => and(eq(aiInterviews.userId, userId), isNull(aiInterviews.archiveId));

/** Close interviews whose time away ran out, so only ones really under way count as running. */
async function settle(userId: string): Promise<void> {
  const running = await db
    .select({ id: aiInterviews.id })
    .from(aiInterviews)
    .where(and(onScreen(userId), inArray(aiInterviews.status, ["in_progress", "interrupted"])));
  for (const r of running) await settleInterview(r.id);
}

/** What archiving would take now, and what it would leave. */
export async function archiveCounts(userId: string): Promise<ArchiveCounts> {
  await settle(userId);
  const n = (where: SQL) => sql<number>`count(*) filter (where ${where})::int`;
  const [r] = await db
    .select({
      ready: n(finished),
      booked: n(sql`${aiInterviews.status} = 'ready' and not ${past}`),
      running: n(sql`${aiInterviews.status} in ('in_progress', 'interrupted')`),
      waiting: n(sql`${aiInterviews.status} in ('completed', 'stopped') and not ${finished}`),
    })
    .from(aiInterviews)
    .where(onScreen(userId));
  return r ?? { ready: 0, booked: 0, running: 0, waiting: 0 };
}

const toSummary = (r: { id: string; name: string; archivedAt: Date; count: number }): ArchiveSummary => ({ ...r, archivedAt: r.archivedAt.toISOString() });
const countIn = sql<number>`cardinality(${interviewArchives.interviewIds})`;

/** Archive everything finished as one group. */
export async function archiveInterviews(userId: string, rawName: string): Promise<{ ok: true; archive: ArchiveSummary } | { ok: false; error: string }> {
  const name = rawName.replace(/\s+/g, " ").trim();
  if (name.length > ARCHIVE_NAME_MAX) return { ok: false, error: `Keep the name under ${ARCHIVE_NAME_MAX} characters.` };
  await settle(userId);
  return db.transaction(async (tx) => {
    // One at a time for each user, so a double click can't make two archives.
    await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("update");
    const rows = await tx.select({ id: aiInterviews.id }).from(aiInterviews).where(and(onScreen(userId), finished)).for("update");
    if (!rows.length) return { ok: false, error: "You have no finished interviews to archive." } as const;
    const ids = rows.map((r) => r.id);
    const [a] = await tx
      .insert(interviewArchives)
      .values({ userId, name, interviewIds: ids })
      .returning({ id: interviewArchives.id, name: interviewArchives.name, archivedAt: interviewArchives.archivedAt, count: countIn });
    await tx.update(aiInterviews).set({ archiveId: a.id, ...sameUpdatedAt }).where(inArray(aiInterviews.id, ids));
    return { ok: true, archive: toSummary(a) } as const;
  });
}

/** Archiving isn't work on the interview, so its own updated time stays. */
const sameUpdatedAt = { updatedAt: sql`${aiInterviews.updatedAt}` };

/** The user's archives that are still archived, newest first. */
export async function listArchives(userId: string): Promise<ArchiveSummary[]> {
  const rows = await db
    .select({ id: interviewArchives.id, name: interviewArchives.name, archivedAt: interviewArchives.archivedAt, count: countIn })
    .from(interviewArchives)
    .where(and(eq(interviewArchives.userId, userId), isNull(interviewArchives.restoredAt)))
    .orderBy(desc(interviewArchives.archivedAt));
  return rows.map(toSummary);
}

export async function archiveScreen(userId: string): Promise<ArchiveScreen> {
  const [counts, archives, open] = await Promise.all([archiveCounts(userId), listArchives(userId), candidateAiOpen().catch(() => false)]);
  return { shown: open || archives.length > 0 || Object.values(counts).some((n) => n > 0), counts, archives };
}

/** How many of the user's interviews are archived, for the link on Interview history. */
export async function archivedTotal(userId: string): Promise<number> {
  return db.$count(aiInterviews, and(eq(aiInterviews.userId, userId), isNotNull(aiInterviews.archiveId)));
}

/** What's in an archive, newest first. With `userId`, only that user's own and only while it's archived. */
export async function archiveContents(id: string, userId?: string): Promise<ArchivedInterview[] | null> {
  const [a] = await db
    .select({ userId: interviewArchives.userId, ids: interviewArchives.interviewIds })
    .from(interviewArchives)
    .where(userId ? and(eq(interviewArchives.id, id), eq(interviewArchives.userId, userId), isNull(interviewArchives.restoredAt)) : eq(interviewArchives.id, id));
  if (!a) return null;
  const at = sql<string>`coalesce(${aiInterviews.startedAt}, ${aiInterviews.createdAt})`;
  const rows = await db
    .select({
      id: aiInterviews.id,
      role: aiInterviews.role,
      category: aiInterviews.category,
      difficulty: aiInterviews.difficulty,
      durationMin: aiInterviews.durationMin,
      at,
      taken: sql<boolean>`${aiInterviews.startedAt} is not null`,
      overall: interviewEvaluations.overall,
    })
    .from(aiInterviews)
    .leftJoin(interviewEvaluations, and(eq(interviewEvaluations.aiInterviewId, aiInterviews.id), eq(interviewEvaluations.status, "submitted")))
    .where(and(inArray(aiInterviews.id, a.ids), eq(aiInterviews.userId, a.userId)))
    .orderBy(desc(at));
  return rows.map(({ at, difficulty, ...r }) => ({ ...r, difficulty: difficulty as Difficulty, date: new Date(at).toISOString() }));
}

/** Put an archive's interviews back on the user's screens. The caller has locked and checked the archive. */
export async function unarchive(tx: Tx, archive: { id: string; userId: string }): Promise<number> {
  const back = await tx
    .update(aiInterviews)
    .set({ archiveId: null, ...sameUpdatedAt })
    .where(and(eq(aiInterviews.archiveId, archive.id), eq(aiInterviews.userId, archive.userId)))
    .returning({ id: aiInterviews.id });
  return back.length;
}

/** The user brings their own archives back. Ones that aren't theirs, or already are back, are left alone. */
export async function restoreArchives(userId: string, ids: string[]): Promise<{ archives: number; interviews: number }> {
  if (!ids.length) return { archives: 0, interviews: 0 };
  return db.transaction(async (tx) => {
    const mine = await tx
      .update(interviewArchives)
      .set({ restoredAt: new Date(), restoredBy: "user" })
      .where(and(inArray(interviewArchives.id, ids), eq(interviewArchives.userId, userId), isNull(interviewArchives.restoredAt)))
      .returning({ id: interviewArchives.id, userId: interviewArchives.userId });
    let interviews = 0;
    for (const a of mine) interviews += await unarchive(tx, a);
    return { archives: mine.length, interviews };
  });
}

/**
 * The archive one of the user's interviews is in now, for a link to it (V8).
 * Only one with a page to come back to: its report, or for "session" any that started.
 */
export async function archiveOf(userId: string, interviewId: string, page: "report" | "session" = "report"): Promise<ArchiveSummary | null> {
  if (!/^[0-9a-f-]{36}$/i.test(interviewId)) return null;
  const [r] = await db
    .select({ id: interviewArchives.id, name: interviewArchives.name, archivedAt: interviewArchives.archivedAt, count: countIn })
    .from(aiInterviews)
    .innerJoin(interviewArchives, eq(interviewArchives.id, aiInterviews.archiveId))
    .where(and(eq(aiInterviews.id, interviewId), eq(aiInterviews.userId, userId), page === "report" ? inArray(aiInterviews.status, ["completed", "stopped"]) : isNotNull(aiInterviews.startedAt)));
  return r ? toSummary(r) : null;
}
