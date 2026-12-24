import "server-only";

import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lt, ne, sql } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/lib/db";
import { aiInterviewEvents, aiInterviewMessages, aiInterviews, interviewEvaluations, user } from "@/db/schema";
import { moduleAiChat, MODULE_AI_NOT_CONFIGURED, type ChatTurn, type ModuleAiResult } from "@/lib/ai";
import { estimateCostPaise } from "@/lib/ai-usage";
import { sendTemplateEmail } from "@/lib/email-templates";
import { greetingName } from "@/lib/email-templates-model";
import { absoluteUrl } from "@/lib/site-url";
import { careerBriefFor } from "@/lib/career-data";
import { getModuleSettings } from "./config";
import { closePracticeTasks, sendInterviewReminders } from "@/lib/lead-interview";
import { sendCreditExpiryReminders } from "./package-reminders";
import { MAX_EVALUATION_TRIES, industryShown, overallScore, plannedQuestions, type JobBrief, type MessageKind, type PlannedQuestion } from "./model";
import {
  applyReviewSafely,
  briefBlock,
  briefFingerprint,
  briefSchema,
  briefSystem,
  briefUser,
  CLOSING,
  closeSeconds,
  earlierBlock,
  evaluationSchema,
  evaluationSystem,
  evaluationUser,
  followUpLimit,
  INTERVIEW_CALLS,
  isRoomy,
  materialBlock,
  NO_COMPANY,
  NO_TOPICS,
  parseJsonObject,
  planMaxTokens,
  planProblems,
  planSchema,
  planSystem,
  repairSchema,
  repairSystem,
  repairUser,
  reviewSchema,
  reviewSystem,
  reviewUser,
  toBrief,
  settleTurn,
  toPlan,
  toWriting,
  transcriptText,
  turnNote,
  turnSchema,
  turnSystem,
  withRepairs,
  type PromptValues,
  type Stage,
  type TurnAction,
  type TurnReply,
  type TurnState,
} from "./prompts";

// The AI interviewer (spec D10, D13, D49). Everything that decides time, order
// and money happens here on the server; the browser only shows it.
//
// The clock counts connected time only (D13e): the interview screen sends a
// heartbeat every 15 seconds, and each one adds the time since the last, up to
// BEAT_CAP_SEC. No heartbeat for DISCONNECT_SEC means the candidate dropped: the
// clock stops there. Time away is one allowance for the whole interview (D13f,
// the settings' resume window): every drop spends from it, and when it runs out
// the interview closes with the answers so far.
//
// The conversation has three stages, read from the last thing the interviewer
// said: the welcome (a greeting and one easy question), the planned questions
// with their follow-ups, and the close ("do you have any questions for me?").
// The planned number is the most it asks: they're in order of importance, so a
// slower candidate misses only the last ones, and once a quicker one has had
// them all it finishes early (owner, December 12, 2026).

const BEAT_CAP_SEC = 25;
export const DISCONNECT_SEC = 45;
/**
 * No heartbeat for this long (the screen beats every 15 seconds) and the
 * candidate is shown as away: the bookings list and the prep page count down
 * their time away from the last heartbeat, before the server marks the drop at
 * DISCONNECT_SEC. Coming back after this long counts the gap as time away.
 */
export const AWAY_SHOWN_SEC = 20;



type Row = typeof aiInterviews.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = Tx | typeof db;

export type Phase = "live" | "wrapup" | "ended";
export interface LiveState {
  status: Row["status"];
  phase: Phase;
  activeSeconds: number;
  /** Time away the candidate has left for the rest of the interview (D13f). */
  awayLeftSeconds: number;
  /** The interviewer's closing words, on the heartbeat that ended the interview. */
  goodbye?: string;
}
export interface NewMessage {
  id: string;
  from: "ai" | "you";
  text: string;
  questionNo?: number;
  at: number;
  kind: MessageKind;
}

/* ---------------- small helpers ---------------- */

/**
 * Run slow work (writing the report) after the response is sent, so a heartbeat
 * or an answer never waits on it. Outside a request (scripts), it just runs.
 */
function later(work: () => Promise<unknown>) {
  const run = () => work().catch((err) => console.error("[mock-interviews]", err instanceof Error ? err.message : err));
  try {
    after(run);
  } catch {
    void run();
  }
}

function phaseOf(i: Pick<Row, "status" | "wrapUpStartedAt">): Phase {
  if (i.status !== "in_progress" && i.status !== "interrupted") return "ended";
  return i.wrapUpStartedAt ? "wrapup" : "live";
}

function stateOf(i: Row): LiveState {
  return { status: i.status, phase: phaseOf(i), activeSeconds: i.activeSeconds, awayLeftSeconds: awayLeftSeconds(i, Date.now()) };
}

async function logEvent(x: Exec, interviewId: string, kind: string, detail: string, clockSeconds: number) {
  await x.insert(aiInterviewEvents).values({ interviewId, kind, detail: detail.slice(0, 500), clockSeconds });
}

async function lockOwn(tx: Tx, userId: string, id: string): Promise<Row | undefined> {
  const [i] = await tx
    .select()
    .from(aiInterviews)
    .where(and(eq(aiInterviews.id, id), eq(aiInterviews.userId, userId)))
    .for("update");
  return i;
}

async function nextSeq(x: Exec, interviewId: string): Promise<number> {
  const [r] = await x
    .select({ n: sql<number>`coalesce(max(${aiInterviewMessages.seq}), 0)::int` })
    .from(aiInterviewMessages)
    .where(eq(aiInterviewMessages.interviewId, interviewId));
  return (r?.n ?? 0) + 1;
}

/** Answers there's something to score in: not the reply to the greeting or to "any questions for me?". */
async function answersOf(x: Exec, interviewId: string): Promise<number> {
  const [r] = await x
    .select({ n: count() })
    .from(aiInterviewMessages)
    .where(
      and(
        eq(aiInterviewMessages.interviewId, interviewId),
        eq(aiInterviewMessages.sender, "candidate"),
        sql`not exists (select 1 from ai_interview_messages p where p.interview_id = ${interviewId}
          and p.seq = ${aiInterviewMessages.seq} - 1 and p.kind in ('welcome', 'close'))`,
      ),
    );
  return r?.n ?? 0;
}

/**
 * A second look at the plan before the candidate sees it: every question against
 * the kind, topics, role, industry and difficulty they chose, with the ones that
 * don't fit replaced. If it can't be done, the plan stands as written.
 */
async function reviewPlan(i: Row, values: PromptValues, material: string, plan: PlannedQuestion[], brief: JobBrief | null): Promise<PlannedQuestion[]> {
  const problems = planProblems(plan, brief, i.category, i.topics);
  try {
    const r = await moduleAiChat(reviewSystem(values, plan.length, i.topics, brief), [{ role: "user", content: reviewUser(material, plan, problems) }], planMaxTokens(plan.length), {
      json: true,
      ...INTERVIEW_CALLS.review,
      feature: "interview_plan",
      userId: i.userId, interviewId: i.id,
    });
    await addUsage(db, i.id, r);
    const review = reviewSchema.parse(parseJsonObject(r.text));
    // Each replacement is kept only if it doesn't add a problem against the brief (JF-3).
    const { plan: checked, replaced, skipped } = applyReviewSafely(plan, review, brief, i.category, i.topics);
    const left = planProblems(checked, brief, i.category, i.topics).length;
    await logEvent(
      db,
      i.id,
      "plan_check",
      `${replaced ? `Plan checked against the choices; ${replaced} of ${plan.length} questions replaced` : "Plan checked against the choices; all questions fit"}${skipped ? `; ${skipped} replacements not used, they added a problem` : ""}${brief ? `; job brief problems ${problems.length} before, ${left} after` : ""}`,
      0,
    );
    return checked;
  } catch (err) {
    await logEvent(db, i.id, "plan_check", `Plan couldn't be checked: ${aiErrorText(err)}; used as written`, 0);
    return plan;
  }
}

/** What they were asked in their last three practice interviews for the same role, archived ones included. */
async function earlierQuestions(i: Row): Promise<string[]> {
  const rows = await db
    .select({ plan: aiInterviews.questionPlan, asked: aiInterviews.questionsAsked })
    .from(aiInterviews)
    .where(
      and(
        eq(aiInterviews.userId, i.userId),
        ne(aiInterviews.id, i.id),
        isNotNull(aiInterviews.questionPlan),
        sql`lower(trim(${aiInterviews.role})) = lower(trim(${i.role}))`,
      ),
    )
    .orderBy(desc(aiInterviews.createdAt))
    .limit(3);
  return rows.flatMap((r) => (r.plan ?? []).slice(0, r.asked).map((q) => q.question));
}

/** Add an AI call's tokens and cost to the interview. The cost comes from
 *  Settings → AI model prices for the model the call ran on, the same price AI
 *  usage logs it at; a model with no price adds nothing (Module settings warns). */
async function addUsage(x: Exec, interviewId: string, r: Pick<ModuleAiResult, "tokensIn" | "tokensCached" | "tokensOut" | "provider" | "model">) {
  const cost = (await estimateCostPaise(r)) ?? 0;
  await x
    .update(aiInterviews)
    .set({
      tokensIn: sql`${aiInterviews.tokensIn} + ${r.tokensIn}`,
      tokensOut: sql`${aiInterviews.tokensOut} + ${r.tokensOut}`,
      aiCostPaise: sql`${aiInterviews.aiCostPaise} + ${cost}`,
      aiProvider: r.provider,
      aiModel: r.model,
    })
    .where(eq(aiInterviews.id, interviewId));
}

function promptValues(i: Row, plan: PlannedQuestion[] | null): PromptValues {
  return {
    role: i.role,
    industry: industryShown(i.industry, i.industryOther),
    category: i.category,
    difficulty: i.difficulty,
    question_count: plan?.length || plannedQuestions(i.durationMin, i.settings.minutesPerQuestion),
    topics: i.topics.join(", ") || NO_TOPICS,
    resume: i.resumeText,
    job_description: i.jobDescription,
    career_profile: "",
    company: i.company?.trim() || NO_COMPANY,
  };
}

/** Prompt values plus the candidate's career profile (for the plan and the report). */
async function promptValuesWithProfile(i: Row, plan: PlannedQuestion[] | null): Promise<PromptValues> {
  return { ...promptValues(i, plan), career_profile: await careerBriefFor(i.userId) };
}

const aiErrorText = (err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  return msg === MODULE_AI_NOT_CONFIGURED ? "The module has no AI key" : msg.replace(/sk-[A-Za-z0-9_-]+/g, "sk-…").slice(0, 200);
};

/* ---------------- disconnects and closing ---------------- */

/**
 * Bring one interview up to date: a dropped connection becomes "interrupted"
 * (the clock stopped at the last heartbeat), and an interruption past the
 * resume window closes the interview with the answers so far (D13).
 */
export async function settleInterview(id: string): Promise<void> {
  let evaluateAfter = false;
  await db.transaction(async (tx) => {
    const [i] = await tx.select().from(aiInterviews).where(eq(aiInterviews.id, id)).for("update");
    if (!i) return;
    const now = Date.now();
    // Still preparing its questions (no plan yet): the screen isn't sending signals, so it
    // isn't disconnected, and a second tab waiting for the plan must keep waiting (JF-9).
    const preparing = !i.questionPlan?.length;
    if (preparing && (await noQuestionsBackToReady(tx, i, now))) return;
    if (i.status === "in_progress" && !preparing && i.lastActiveAt && now - i.lastActiveAt.getTime() > DISCONNECT_SEC * 1000) {
      await tx.update(aiInterviews).set({ status: "interrupted", interruptedAt: i.lastActiveAt }).where(eq(aiInterviews.id, id));
      await logEvent(tx, id, "disconnect", "Connection lost; clock paused", i.activeSeconds);
      i.status = "interrupted";
      i.interruptedAt = i.lastActiveAt;
    }
    if (i.status === "interrupted" && i.interruptedAt && !preparing) {
      const deadline = i.interruptedAt.getTime() + Math.max(0, awayAllowance(i) - i.awaySeconds) * 1000;
      if (now > deadline) evaluateAfter = (await closeAwayUsedUp(tx, i, new Date(deadline))).evaluate;
    }
  });
  if (evaluateAfter) later(() => evaluateInterview(id));
}

/**
 * A booking whose questions were never written (the start writing them stopped, so no sign
 * of life for PLAN_ALIVE_SEC) goes back to ready, instead of closing as "time away used up"
 * with nothing asked: a paid or package booking isn't spent (JF-10).
 */
async function noQuestionsBackToReady(tx: Tx, i: Row, now: number): Promise<boolean> {
  if (i.status !== "in_progress" && i.status !== "interrupted") return false;
  const alive = i.lastActiveAt ?? i.startedAt;
  if (alive && now - alive.getTime() <= PLAN_ALIVE_SEC * 1000) return false;
  await tx
    .update(aiInterviews)
    .set({ status: "ready", startedAt: null, lastActiveAt: null, interruptedAt: null, activeSeconds: 0, awaySeconds: 0 })
    .where(and(eq(aiInterviews.id, i.id), isNull(aiInterviews.questionPlan)));
  await logEvent(tx, i.id, "error", "No questions were written; the booking is ready to start again", 0);
  return true;
}

/** The whole interview's time away, in seconds (D13f). */
const awayAllowance = (i: Pick<Row, "settings">) => i.settings.resumeWindowMinutes * 60;

/** Seconds of time away the candidate still has, counting a drop that's still going on. */
export function awayLeftSeconds(i: Pick<Row, "settings" | "awaySeconds" | "status" | "interruptedAt">, now: number): number {
  const away = i.status === "interrupted" && i.interruptedAt ? (now - i.interruptedAt.getTime()) / 1000 : 0;
  return Math.max(0, Math.floor(awayAllowance(i) - i.awaySeconds - away));
}

const minutes = (sec: number) => `${Math.max(0, Math.round(sec / 60))} min`;

const AWAY_CLOSING =
  "You were away longer than this interview allows, so we've stopped here. Your report on the answers you gave is being prepared.";
const AWAY_CLOSING_EMPTY =
  "You were away longer than this interview allows, so we've stopped here. As no questions were answered, there's nothing to score this time.";

/** Close an interview whose time away ran out (D13f). `evaluate`: there are answers to score. */
async function closeAwayUsedUp(tx: Tx, i: Row, endedAt: Date): Promise<{ evaluate: boolean; text: string }> {
  const answers = await answersOf(tx, i.id);
  const text = answers > 0 ? AWAY_CLOSING : AWAY_CLOSING_EMPTY;
  await tx.insert(aiInterviewMessages).values({
    interviewId: i.id,
    seq: await nextSeq(tx, i.id),
    sender: "ai",
    kind: "closing",
    text,
    clockSeconds: i.activeSeconds,
  });
  const status = answers > 0 ? "stopped" : "failed";
  await tx
    .update(aiInterviews)
    .set({ status, awaySeconds: awayAllowance(i), endedAt, endReason: answers > 0 ? "not_resumed" : "abandoned" })
    .where(eq(aiInterviews.id, i.id));
  await logEvent(
    tx,
    i.id,
    "end",
    answers > 0
      ? `Time away used up (${i.settings.resumeWindowMinutes} min in total); closed with the answers so far`
      : `Time away used up (${i.settings.resumeWindowMinutes} min in total), with no answers`,
    i.activeSeconds,
  );
  i.status = status;
  i.awaySeconds = awayAllowance(i);
  return { evaluate: answers > 0, text };
}

/* ---------------- start, resume ---------------- */

const PLAN_FAILED = "We couldn't prepare your questions just now. Your booking is safe; try again in a minute.";
/** The start writing the plan shows it's alive this often (last_active_at). */
const PLAN_BEAT_MS = 10_000;
/** No sign of life for this long: that start stopped, and the next start takes over (JF-10). */
const PLAN_ALIVE_SEC = 30;
/** A waiting tab answers within this, under nginx's 60-second limit (JF-10). */
const PLAN_WAIT_SEC = 45;
const STILL_PREPARING = "Your questions are still being prepared. Try again in a moment.";

/**
 * Wait while another start writes the plan (JF-2): "ready" once it's saved, "failed" when
 * that start gave up (the booking went back to ready) or it finished, "stuck" when that
 * start has shown no sign of life for PLAN_ALIVE_SEC, "still" at `until` (JF-10).
 */
async function waitForPlan(id: string, until: number): Promise<"ready" | "failed" | "stuck" | "still"> {
  for (;;) {
    const [r] = await db.select({ status: aiInterviews.status, plan: aiInterviews.questionPlan, alive: aiInterviews.lastActiveAt }).from(aiInterviews).where(eq(aiInterviews.id, id));
    if (!r) return "failed";
    if (r.plan?.length) return "ready";
    // Only a booking put back to ready (the start gave up) or a finished one means failed;
    // "interrupted" with no plan is still being prepared (JF-9).
    if (r.status !== "in_progress" && r.status !== "interrupted") return "failed";
    if (!r.alive || Date.now() - r.alive.getTime() > PLAN_ALIVE_SEC * 1000) return "stuck";
    if (Date.now() >= until) return "still";
    await new Promise((res) => setTimeout(res, 1000));
  }
}

const BRIEF_MAX_TOKENS = 2500;

/**
 * Read the job description, and how the resume fits it, before any question is
 * written (JD-first questions). Made once per interview and kept; null if the AI
 * couldn't do it, and the plan is then written as before.
 */
export async function ensureBrief(id: string): Promise<JobBrief | null> {
  const [i] = await db.select().from(aiInterviews).where(eq(aiInterviews.id, id));
  if (!i) return null;
  const fp = briefFingerprintOf(i);
  if (briefFits(i.jobBrief, fp)) return i.jobBrief;
  const values = promptValues(i, null);
  try {
    const r = await moduleAiChat(briefSystem(), [{ role: "user", content: briefUser(values) }], BRIEF_MAX_TOKENS, {
      json: true,
      ...INTERVIEW_CALLS.brief,
      feature: "interview_brief",
      userId: i.userId,
      interviewId: i.id,
    });
    await addUsage(db, i.id, r);
    const brief = toBrief(briefSchema.parse(parseJsonObject(r.text)), values);
    // Saved only if the booking still has the inputs it was made from (an edit meanwhile
    // brings its own brief), and only once when two calls run together (JF-1).
    const outcome = await db.transaction(async (tx) => {
      const [now] = await tx.select().from(aiInterviews).where(eq(aiInterviews.id, id)).for("update");
      if (!now) return "gone" as const;
      if (briefFingerprintOf(now) !== fp) return "stale" as const;
      if (briefFits(now.jobBrief, fp)) return now.jobBrief;
      await tx.update(aiInterviews).set({ jobBrief: brief }).where(eq(aiInterviews.id, id));
      return brief;
    });
    if (outcome === "gone") return null;
    if (outcome === "stale") {
      await logBrief(id, "Job brief dropped: the booking was edited while it was being written", i.activeSeconds);
      return null;
    }
    if (outcome === brief)
      await logBrief(
        id,
        `Job brief: ${brief.requirements.length} requirements${brief.fitScore === null ? (brief.fromJd ? ", no resume to score" : ", no job description") : `, resume fit ${brief.fitScore}`}`,
        i.activeSeconds,
      );
    return outcome;
  } catch (err) {
    await logBrief(id, `Job brief couldn't be made: ${aiErrorText(err)}; questions planned without it`, i.activeSeconds);
    return null;
  }
}

/** What the brief is made from, as a fingerprint (the same values the brief's prompt reads). */
export function briefFingerprintOf(i: Pick<Row, "role" | "industry" | "industryOther" | "company" | "difficulty" | "jobDescription" | "resumeText">): string {
  return briefFingerprint({
    role: i.role,
    industry: industryShown(i.industry, i.industryOther),
    company: i.company?.trim() || NO_COMPANY,
    difficulty: i.difficulty,
    job_description: i.jobDescription,
    resume: i.resumeText,
  });
}

/** A brief made for these inputs (one from before fingerprints counts as made for them). */
const briefFits = (b: JobBrief | null, fp: string): b is JobBrief => !!b && (!b.inputs || b.inputs === fp);

/** The brief's event, only while the interview exists: a booking deleted mid-brief leaves nothing behind. */
async function logBrief(id: string, detail: string, clockSeconds: number) {
  await db.execute(sql`insert into ai_interview_events (interview_id, kind, detail, clock_seconds)
    select ${id}, 'brief', ${detail.slice(0, 500)}, ${clockSeconds} where exists (select 1 from ai_interviews where id = ${id})`);
}

/** Make the brief after the response is sent (right after booking), so the start isn't slower. */
export function prepareBriefLater(id: string): void {
  later(() => ensureBrief(id));
}

async function writePlan(i: Row, interviewer?: string): Promise<{ plan: PlannedQuestion[]; opening: string }> {
  const s = await getModuleSettings();
  const count = plannedQuestions(i.durationMin, i.settings.minutesPerQuestion);
  const values = { ...(await promptValuesWithProfile(i, null)), interviewer };
  // What the job asks comes first (JD-first questions): ready from the booking, or made now.
  const brief = await ensureBrief(i.id);
  const system = planSystem(s.prompts.questionPlan, values, count, i.topics, brief);
  const material = `${materialBlock(values)}${brief ? briefBlock(brief) : ""}${earlierBlock(await earlierQuestions(i))}`;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await moduleAiChat(system, [{ role: "user", content: material }], planMaxTokens(count), {
        json: true,
        ...INTERVIEW_CALLS.plan,
        feature: "interview_plan",
        userId: i.userId, interviewId: i.id,
      });
      await addUsage(db, i.id, r);
      const parsed = planSchema.parse(parseJsonObject(r.text));
      const plan = await reviewPlan(i, values, material, toPlan(parsed.questions, count, i.topics), brief);
      return { plan, opening: parsed.opening };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

/**
 * Open the interview: start a ready booking (writing the question plan), resume
 * an interrupted one inside its window, or rejoin one in progress. Returns an
 * error the candidate can read when it can't.
 */
export async function startInterview(userId: string, id: string, interviewer?: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await settleInterview(id);
  const now = new Date();
  const claimed = await db.transaction(async (tx) => {
    const i = await lockOwn(tx, userId, id);
    if (!i) return { error: "That interview isn't available." };
    if (i.status === "ready") {
      if (i.validUntil <= now) return { error: "This booking has expired." };
      await tx
        .update(aiInterviews)
        .set({ status: "in_progress", startedAt: now, lastActiveAt: now, activeSeconds: 0 })
        .where(eq(aiInterviews.id, id));
      await logEvent(tx, id, "start", `Started: ${i.category}, ${i.difficulty}, ${i.durationMin} min`, 0);
      return { row: { ...i, status: "in_progress" as const, startedAt: now, lastActiveAt: now }, claimed: true };
    }
    if (i.status === "interrupted") {
      const awaySec = i.interruptedAt ? Math.max(0, Math.round((now.getTime() - i.interruptedAt.getTime()) / 1000)) : 0;
      const awaySeconds = Math.min(awayAllowance(i), i.awaySeconds + awaySec);
      await tx
        .update(aiInterviews)
        .set({ status: "in_progress", interruptedAt: null, lastActiveAt: now, awaySeconds })
        .where(eq(aiInterviews.id, id));
      await logEvent(
        tx,
        id,
        "resume",
        `Resumed after ${minutes(awaySec)} away; ${minutes(awayAllowance(i) - awaySeconds)} of time away left`,
        i.activeSeconds,
      );
      return { row: { ...i, status: "in_progress" as const, lastActiveAt: now, awaySeconds, interruptedAt: null } };
    }
    if (i.status === "in_progress") {
      // Rejoining (a reload or a second tab): the clock carries on as it was.
      // After a gap the screens already showed as away, that gap is time away.
      const gap = i.lastActiveAt ? (now.getTime() - i.lastActiveAt.getTime()) / 1000 : 0;
      if (gap > AWAY_SHOWN_SEC) {
        const awaySeconds = Math.min(awayAllowance(i), i.awaySeconds + Math.round(gap));
        await tx.update(aiInterviews).set({ lastActiveAt: now, awaySeconds }).where(eq(aiInterviews.id, id));
        await logEvent(tx, id, "resume", `Came back after ${Math.round(gap)} seconds away; ${minutes(awayAllowance(i) - awaySeconds)} of time away left`, i.activeSeconds);
        return { row: { ...i, lastActiveAt: now, awaySeconds } };
      }
      return { row: i };
    }
    return { error: "This interview has finished." };
  });
  if ("error" in claimed) return { ok: false, error: claimed.error ?? "That interview isn't available." };
  const i = claimed.row;
  if (i.questionPlan?.length) return { ok: true };
  // One start writes the plan: the one that opened the booking. Another start at the same
  // moment waits for it instead of writing its own (JF-2: 8 at once made 24 AI calls).
  if (!("claimed" in claimed && claimed.claimed)) {
    const until = Date.now() + PLAN_WAIT_SEC * 1000;
    const waited = await waitForPlan(id, until);
    if (waited === "ready") return { ok: true };
    if (waited === "failed") return { ok: false, error: PLAN_FAILED };
    if (waited === "still") return { ok: false, error: STILL_PREPARING };
    // The start writing it stopped (no sign of life for 30 seconds): this one takes over.
    const [took] = await db
      .update(aiInterviews)
      .set({ status: "in_progress", lastActiveAt: new Date(), interruptedAt: null })
      .where(
        and(
          eq(aiInterviews.id, id),
          inArray(aiInterviews.status, ["in_progress", "interrupted"]),
          isNull(aiInterviews.questionPlan),
          lt(aiInterviews.lastActiveAt, new Date(Date.now() - PLAN_ALIVE_SEC * 1000)),
        ),
      )
      .returning({ id: aiInterviews.id });
    if (!took) {
      const again = await waitForPlan(id, until);
      return again === "ready" ? { ok: true } : { ok: false, error: again === "failed" ? PLAN_FAILED : STILL_PREPARING };
    }
    await logEvent(db, id, "start", "Took over writing the question plan from a start that stopped", i.activeSeconds);
  }

  // First start: the AI writes the question plan, then greets the candidate.
  // Question 1 comes after they've said hello.
  let written: Awaited<ReturnType<typeof writePlan>>;
  // A sign of life while writing, so a start that stopped is noticed in 30 seconds, not minutes.
  const beat = setInterval(() => {
    void db.update(aiInterviews).set({ lastActiveAt: new Date() }).where(and(eq(aiInterviews.id, id), isNull(aiInterviews.questionPlan))).catch(() => undefined);
  }, PLAN_BEAT_MS);
  try {
    written = await writePlan(i, interviewer);
  } catch (err) {
    clearInterval(beat);
    // Nothing has happened yet, so the booking goes back to ready.
    await db.transaction(async (tx) => {
      await tx
        .update(aiInterviews)
        .set({ status: "ready", startedAt: null, lastActiveAt: null, activeSeconds: 0 })
        .where(and(eq(aiInterviews.id, id), isNull(aiInterviews.questionPlan)));
      await logEvent(tx, id, "error", `Question plan failed: ${aiErrorText(err)}`, 0);
    });
    return { ok: false, error: PLAN_FAILED };
  }
  clearInterval(beat);
  await db.transaction(async (tx) => {
    const fresh = await lockOwn(tx, userId, id);
    if (!fresh || fresh.questionPlan?.length) return;
    await tx.update(aiInterviews).set({ questionPlan: written.plan }).where(eq(aiInterviews.id, id));
    await tx.insert(aiInterviewMessages).values({
      interviewId: id,
      seq: await nextSeq(tx, id),
      sender: "ai",
      kind: "welcome",
      text: written.opening,
      clockSeconds: fresh.activeSeconds,
    });
    await logEvent(tx, id, "welcome", "Welcomed the candidate", fresh.activeSeconds);
  });
  return { ok: true };
}

/* ---------------- the clock ---------------- */

type Ticked = { closed: false } | { closed: true; evaluate: boolean; text: string };

/**
 * Count the time since the last heartbeat. A gap past DISCONNECT_SEC (the tab
 * was there but offline) is time away instead; if that used up the allowance,
 * the interview closes. Mutates `i`.
 */
async function tick(tx: Tx, i: Row, now: Date): Promise<Ticked> {
  if (i.status !== "in_progress") return { closed: false };
  const gap = i.lastActiveAt ? (now.getTime() - i.lastActiveAt.getTime()) / 1000 : 0;
  if (gap > DISCONNECT_SEC) {
    // The clock stayed stopped meanwhile; the gap comes out of the time away.
    await logEvent(tx, i.id, "disconnect", "Connection lost; clock paused", i.activeSeconds);
    const left = awayAllowance(i) - i.awaySeconds;
    if (gap > left) return { closed: true, ...(await closeAwayUsedUp(tx, i, new Date(now.getTime() - (gap - left) * 1000))) };
    i.awaySeconds += Math.round(gap);
    await logEvent(tx, i.id, "resume", `Reconnected after ${minutes(gap)} away; ${minutes(left - gap)} of time away left`, i.activeSeconds);
  } else {
    i.activeSeconds += Math.round(Math.min(gap, BEAT_CAP_SEC));
  }
  i.lastActiveAt = now;
  const total = i.durationMin * 60;
  if (i.activeSeconds >= total && !i.wrapUpStartedAt) {
    i.wrapUpStartedAt = now;
    await logEvent(tx, i.id, "wrapup", "Time up; wrap-up started", i.activeSeconds);
  }
  await tx
    .update(aiInterviews)
    .set({ activeSeconds: i.activeSeconds, lastActiveAt: now, wrapUpStartedAt: i.wrapUpStartedAt, awaySeconds: i.awaySeconds })
    .where(eq(aiInterviews.id, i.id));
  return { closed: false };
}

const overTime = (i: Row) => i.activeSeconds >= (i.durationMin + i.settings.wrapUpMinutes) * 60;

/** End the interview now (time's up, the candidate ended it, or the AI closed it). */
async function finish(tx: Tx, i: Row, reason: string, closing: string | null): Promise<boolean> {
  const answers = await answersOf(tx, i.id);
  if (closing) {
    await tx.insert(aiInterviewMessages).values({
      interviewId: i.id,
      seq: await nextSeq(tx, i.id),
      sender: "ai",
      kind: "closing",
      // With no answers there's nothing to score, so the line mustn't promise a report.
      text: answers > 0 ? closing : "Thank you. We've stopped here. As no questions were answered, there's nothing to score this time.",
      clockSeconds: i.activeSeconds,
    });
  }
  const status = answers > 0 ? "completed" : "failed";
  await tx
    .update(aiInterviews)
    .set({ status, endedAt: new Date(), endReason: answers > 0 ? reason : `${reason}_no_answers` })
    .where(eq(aiInterviews.id, i.id));
  await logEvent(tx, i.id, "end", answers > 0 ? `Interview ended (${reason.replace(/_/g, " ")}) after ${i.questionsAsked} questions` : "Interview ended with no answers", i.activeSeconds);
  i.status = status;
  return answers > 0;
}

/** The interview screen's heartbeat, every 15 seconds while connected. */
export async function heartbeat(userId: string, id: string): Promise<LiveState | null> {
  const state = await beat(userId, id);
  // The screen is open again after the upkeep job marked the interview paused
  // (a long time offline): being back on the screen is resuming it.
  if (state?.status === "interrupted") {
    await startInterview(userId, id);
    return beat(userId, id);
  }
  return state;
}

async function beat(userId: string, id: string): Promise<LiveState | null> {
  let evaluate = false;
  let goodbye: string | undefined;
  const state = await db.transaction(async (tx) => {
    const i = await lockOwn(tx, userId, id);
    if (!i) return null;
    if (i.status === "in_progress") {
      const t = await tick(tx, i, new Date());
      if (t.closed) {
        evaluate = t.evaluate;
        goodbye = t.text;
      } else if (overTime(i)) {
        evaluate = await finish(tx, i, "time_up", CLOSING);
        goodbye = CLOSING;
      }
    }
    return stateOf(i);
  });
  if (evaluate) later(() => evaluateInterview(id));
  return state && goodbye ? { ...state, goodbye } : state;
}

/* ---------------- answers and the interviewer's turn ---------------- */

async function interviewerTurn(
  i: Row,
  plan: PlannedQuestion[],
  history: ChatTurn[],
  at: { stage: Stage; questionNo: number; followUps: number; closes: number },
): Promise<{ action: TurnAction; text: string }> {
  const s = await getModuleSettings();
  const secondsLeft = Math.max(0, i.durationMin * 60 - i.activeSeconds);
  const next = plan[at.questionNo] ?? null; // questionNo is 1-based, so this is the next one
  const state: TurnState = {
    stage: at.stage,
    durationMin: i.durationMin,
    questionNo: at.questionNo,
    totalQuestions: plan.length,
    followUpsOnQuestion: at.followUps,
    maxFollowUps: followUpLimit(secondsLeft / 60, plan.length - at.questionNo),
    nextQuestion: next?.question ?? null,
    nextFocus: next?.focus,
    nextLink: next?.link,
    wrappingUp: !!i.wrapUpStartedAt || secondsLeft === 0,
    closeDue: secondsLeft <= closeSeconds(i.durationMin),
    minutesLeft: Math.round(secondsLeft / 60),
    roomy: isRoomy(secondsLeft / 60, plan.length - at.questionNo),
    closes: at.closes,
  };
  // The system prompt and earlier turns stay identical from turn to turn, so
  // the provider can serve them from its cache; only the note on the latest
  // answer changes. The whole conversation is sent (an hour is ~60 messages):
  // trimming its start would change the prefix and lose the cache.
  const system = turnSystem(s.prompts.interviewer, promptValues(i, plan), plan);
  const turns = history.slice(-120);
  const last = turns.at(-1);
  if (last?.role === "user") turns[turns.length - 1] = { ...last, content: `${last.content}\n\n${turnNote(state)}` };

  let reply: TurnReply | null = null;
  for (let attempt = 0; attempt < 2 && !reply; attempt++) {
    try {
      const { maxTokens, ...call } = INTERVIEW_CALLS.turn;
      const r = await moduleAiChat(system, turns, maxTokens, { json: true, ...call, feature: "interview_turn", userId: i.userId, interviewId: i.id });
      await addUsage(db, i.id, r);
      reply = turnSchema.parse(parseJsonObject(r.text));
    } catch (err) {
      if (attempt === 1) await logEvent(db, i.id, "error", `Interviewer reply failed: ${aiErrorText(err)}; used the plan instead`, i.activeSeconds);
    }
  }
  // The server keeps the order and the limits, whatever the reply says.
  return settleTurn(reply, state);
}

/**
 * The candidate answers. The answer is saved first, then the interviewer
 * decides: a follow-up, the next planned question, or the end. Returns the new
 * messages for the screen.
 */
export async function submitAnswer(
  userId: string,
  id: string,
  text: string,
  spoken = false,
): Promise<{ ok: true; messages: NewMessage[]; state: LiveState } | { ok: false; error: string }> {
  const now = new Date();
  // 1. Save the answer (only when the interviewer is waiting for one).
  const saved = await db.transaction(async (tx) => {
    const i = await lockOwn(tx, userId, id);
    if (!i || i.status !== "in_progress" || !i.questionPlan?.length) return { error: "This interview isn't running." };
    const [last] = await tx
      .select()
      .from(aiInterviewMessages)
      .where(eq(aiInterviewMessages.interviewId, id))
      .orderBy(sql`${aiInterviewMessages.seq} desc`)
      .limit(1);
    if (!last || last.sender !== "ai" || last.kind === "closing") return { error: "Wait for the next question." };
    const t = await tick(tx, i, now);
    if (t.closed) return { closedAway: t, row: i };
    const [m] = await tx
      .insert(aiInterviewMessages)
      .values({ interviewId: id, seq: last.seq + 1, sender: "candidate", kind: "answer", text, spoken, clockSeconds: i.activeSeconds })
      .returning();
    const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
    await logEvent(tx, id, "answer", `Answer received (${wordCount} words, ${spoken ? "spoken" : "typed"})`, i.activeSeconds);
    return { row: i, answer: m };
  });
  if ("error" in saved) return { ok: false, error: saved.error ?? "This interview isn't running." };
  if (saved.closedAway?.closed) {
    // Away longer than the interview allows: it has closed, and the answer isn't taken.
    const closed = saved.closedAway;
    if (closed.evaluate) later(() => evaluateInterview(id));
    const r = saved.row;
    return { ok: true, messages: [{ id: "closing", from: "ai", text: closed.text, at: r.activeSeconds, kind: "closing" }], state: stateOf(r) };
  }
  const i = saved.row;
  if (!saved.answer) return { ok: false, error: "This interview isn't running." };
  const out: NewMessage[] = [{ id: saved.answer.id, from: "you", text, at: saved.answer.clockSeconds, kind: "answer" }];

  if (overTime(i)) {
    const evaluate = await db.transaction(async (tx) => {
      const fresh = await lockOwn(tx, userId, id);
      return fresh && fresh.status === "in_progress" ? finish(tx, fresh, "time_up", CLOSING) : false;
    });
    if (evaluate) later(() => evaluateInterview(id));
    const [r] = await db.select().from(aiInterviews).where(eq(aiInterviews.id, id));
    return { ok: true, messages: [...out, { id: "closing", from: "ai", text: CLOSING, at: r.activeSeconds, kind: "closing" }], state: stateOf(r) };
  }

  // 2. The interviewer's turn (outside the lock: it can take a few seconds).
  const msgs = await db.select().from(aiInterviewMessages).where(eq(aiInterviewMessages.interviewId, id)).orderBy(asc(aiInterviewMessages.seq));
  const questionNo = msgs.reduce((n, m) => Math.max(n, m.questionNo ?? 0), 0);
  const lastQuestionAt = msgs.findLastIndex((m) => m.kind === "question");
  const followUps = msgs.slice(lastQuestionAt + 1).filter((m) => m.kind === "follow_up").length;
  const lastAsked = msgs.findLast((m) => m.sender === "ai")?.kind;
  const stage: Stage = lastAsked === "welcome" || lastAsked === "close" ? lastAsked : "questions";
  const closes = msgs.filter((m) => m.kind === "close").length;
  const history: ChatTurn[] = msgs.map((m) => ({ role: m.sender === "ai" ? "assistant" : "user", content: m.text }));
  const decision = await interviewerTurn(i, i.questionPlan!, history, { stage, questionNo, followUps, closes });

  // 3. Save it, unless something moved on meanwhile.
  let evaluate = false;
  const reply = await db.transaction(async (tx) => {
    const fresh = await lockOwn(tx, userId, id);
    // Paused while the AI was writing (the candidate left the screen): still save
    // it, or they'd come back to an interview with no question waiting.
    if (!fresh || (fresh.status !== "in_progress" && fresh.status !== "interrupted")) return null;
    const seq = await nextSeq(tx, id);
    if (seq !== saved.answer.seq + 1) return null;
    if (decision.action === "end") {
      evaluate = await finish(tx, fresh, fresh.wrapUpStartedAt ? "time_up" : "finished", decision.text);
      return { id: "closing", from: "ai" as const, text: decision.text, at: fresh.activeSeconds, kind: "closing" as const, state: stateOf(fresh) };
    }
    const opens = decision.action === "next_question";
    const kind = opens ? ("question" as const) : decision.action;
    const [m] = await tx
      .insert(aiInterviewMessages)
      .values({
        interviewId: id,
        seq,
        sender: "ai",
        kind,
        questionNo: opens ? questionNo + 1 : null,
        text: decision.text,
        clockSeconds: fresh.activeSeconds,
      })
      .returning();
    if (opens) await tx.update(aiInterviews).set({ questionsAsked: questionNo + 1 }).where(eq(aiInterviews.id, id));
    const [event, detail] = opens
      ? ["question", `Question ${questionNo + 1} asked`]
      : decision.action === "close"
        ? ["close", "Asked if they had any questions"]
        : ["followup", "Follow-up asked"];
    await logEvent(tx, id, event, detail, fresh.activeSeconds);
    return {
      id: m.id,
      from: "ai" as const,
      text: m.text,
      at: m.clockSeconds,
      kind: kind as MessageKind,
      ...(opens ? { questionNo: questionNo + 1 } : {}),
      state: stateOf(fresh),
    };
  });
  if (evaluate) later(() => evaluateInterview(id));
  if (!reply) {
    const [r] = await db.select().from(aiInterviews).where(eq(aiInterviews.id, id));
    return { ok: true, messages: out, state: stateOf(r) };
  }
  const { state, ...message } = reply;
  return { ok: true, messages: [...out, message], state };
}

/**
 * The candidate left the interview screen (another page in the app, a reload
 * or a closed tab): pause now instead of waiting DISCONNECT_SEC, so the
 * bookings list and the prep page show the countdown straight away (D13f).
 * The time up to now is counted first. Coming back resumes it as usual.
 */
export async function leaveInterview(userId: string, id: string): Promise<void> {
  let evaluate = false;
  await db.transaction(async (tx) => {
    const i = await lockOwn(tx, userId, id);
    if (!i || i.status !== "in_progress") return;
    const now = new Date();
    const t = await tick(tx, i, now);
    if (t.closed) {
      evaluate = t.evaluate;
      return;
    }
    if (overTime(i)) {
      evaluate = await finish(tx, i, "time_up", CLOSING);
      return;
    }
    await tx.update(aiInterviews).set({ status: "interrupted", interruptedAt: now }).where(eq(aiInterviews.id, id));
    await logEvent(tx, id, "disconnect", "Left the interview screen; clock paused", i.activeSeconds);
  });
  if (evaluate) later(() => evaluateInterview(id));
}

/** The candidate ends the interview early (D10): what they answered is scored. */
export async function endInterview(userId: string, id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  let evaluate = false;
  const ok = await db.transaction(async (tx) => {
    const i = await lockOwn(tx, userId, id);
    if (!i || (i.status !== "in_progress" && i.status !== "interrupted")) return false;
    if (i.status === "in_progress") {
      const t = await tick(tx, i, new Date());
      if (t.closed) {
        evaluate = t.evaluate;
        return true;
      }
    }
    evaluate = await finish(tx, i, "ended_by_candidate", "Thank you. We've stopped here, and your report on the questions you answered is being prepared.");
    return true;
  });
  if (!ok) return { ok: false, error: "This interview isn't running." };
  if (evaluate) later(() => evaluateInterview(id));
  return { ok: true };
}

/* ---------------- the report ---------------- */

/**
 * Write the report (D49): one structured AI call, checked against the report
 * format and retried if the reply doesn't fit. Safe to call twice; the cron
 * job retries interviews whose report failed.
 */
export async function evaluateInterview(id: string): Promise<boolean> {
  const [i] = await db.select().from(aiInterviews).where(eq(aiInterviews.id, id));
  if (!i || (i.status !== "completed" && i.status !== "stopped")) return false;
  const [done] = await db.select({ id: interviewEvaluations.id }).from(interviewEvaluations).where(eq(interviewEvaluations.aiInterviewId, id));
  if (done) return true;

  const msgs = await db.select().from(aiInterviewMessages).where(eq(aiInterviewMessages.interviewId, id)).orderBy(asc(aiInterviewMessages.seq));
  if (!(await answersOf(db, id))) return false;
  const s = await getModuleSettings();
  const values = await promptValuesWithProfile(i, i.questionPlan);
  const transcript = transcriptText(await repairSpoken(i, values, msgs));
  const system = evaluationSystem(s.prompts.evaluation, values);
  const user = evaluationUser(values, transcript);

  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { maxTokens, ...call } = INTERVIEW_CALLS.report;
      const r = await moduleAiChat(system, [{ role: "user", content: user }], maxTokens, { json: true, ...call, feature: "interview_report", userId: i.userId, interviewId: i.id });
      await addUsage(db, id, r);
      const e = evaluationSchema.parse(parseJsonObject(r.text));
      const overall = overallScore(e.scores, i.settings.weights);
      const inserted = await db
        .insert(interviewEvaluations)
        .values({
          userId: i.userId,
          source: "ai",
          aiInterviewId: id,
          status: "submitted",
          ...e.scores,
          weights: i.settings.weights,
          overall,
          writing: toWriting(e),
          submittedAt: new Date(),
        })
        .onConflictDoNothing({ target: interviewEvaluations.aiInterviewId })
        .returning({ id: interviewEvaluations.id });
      if (inserted.length) {
        await logEvent(db, id, "evaluation", `Report written (overall ${overall})`, i.activeSeconds);
        // Practiced for its lead: the "Practice for …" to-do is done (roadmap item 6).
        if (i.leadId) await closePracticeTasks(i.userId, i.leadId).catch((err) => console.error("[mock-interviews] closing the practice to-do failed:", err));
        await sendReportEmail(i, overall).catch((err) => console.error("[mock-interviews] report email failed:", err instanceof Error ? err.message : err));
      }
      return true;
    } catch (err) {
      lastErr = err;
    }
  }
  await logEvent(db, id, "evaluation_failed", `Report couldn't be written: ${aiErrorText(lastErr)}`, i.activeSeconds);
  return false;
}

/**
 * Spoken answers as they were said, not as the browser heard them, for the
 * report only: what the candidate sees and what's stored stay as they were sent.
 * If it can't be done, the report still allows for misheard words on its own.
 */
async function repairSpoken<T extends { sender: string; kind: string; questionNo: number | null; text: string; spoken: boolean }>(i: Row, values: PromptValues, msgs: T[]): Promise<T[]> {
  const letters = msgs.reduce((n, m) => n + (m.spoken ? m.text.length : 0), 0);
  if (!letters) return msgs;
  try {
    const r = await moduleAiChat(repairSystem(), [{ role: "user", content: repairUser(values, msgs) }], Math.min(16_000, 500 + Math.ceil(letters / 2)), {
      json: true,
      ...INTERVIEW_CALLS.repair,
      feature: "interview_report",
      userId: i.userId, interviewId: i.id,
    });
    await addUsage(db, i.id, r);
    const fixed = withRepairs(msgs, repairSchema.parse(parseJsonObject(r.text)));
    await logEvent(db, i.id, "spoken", `Spoken answers corrected for misheard words: ${fixed.kept}${fixed.refused ? `; ${fixed.refused} left as heard` : ""}`, i.activeSeconds);
    return fixed.msgs;
  } catch (err) {
    await logEvent(db, i.id, "spoken", `Spoken answers scored as heard: ${aiErrorText(err)}`, i.activeSeconds);
    return msgs;
  }
}

async function sendReportEmail(i: Row, overall: number) {
  const [u] = await db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, i.userId));
  if (!u?.email) return;
  // Wording: admin Engagement → Email templates ("Interview report ready").
  await sendTemplateEmail("mock_interview_report", {
    to: u.email,
    values: { user_name: greetingName(u.name), interview_role: i.role, overall_score: String(overall) },
    buttonUrl: absoluteUrl(`/mock-interviews/report/${i.id}`),
  });
}

/* ---------------- the scheduled job ---------------- */

/**
 * Every 5 minutes (cron "interviews"): close dropped interviews past their
 * resume window, retry reports that failed, expire old bookings, send expiry
 * reminders and clear unpaid bookings. Safe to run twice.
 */
export async function runMockInterviewJob(): Promise<Record<string, number>> {
  const out = { settled: 0, reports: 0, expired: 0, reminders: 0, unpaidCleared: 0, interviewReminders: 0, creditReminders: 0 };
  const now = new Date();

  // 1. Dropped connections and closed windows.
  const stale = await db
    .select({ id: aiInterviews.id })
    .from(aiInterviews)
    .where(
      sql`(${aiInterviews.status} = 'in_progress' and ${aiInterviews.lastActiveAt} < ${new Date(now.getTime() - DISCONNECT_SEC * 1000)})
        or ${aiInterviews.status} = 'interrupted'`,
    )
    .limit(200);
  for (const s of stale) {
    await settleInterview(s.id);
    out.settled++;
  }

  // 2. Reports still missing (a failed attempt, or a restart mid-write).
  const missing = await db
    .select({ id: aiInterviews.id })
    .from(aiInterviews)
    .leftJoin(interviewEvaluations, eq(interviewEvaluations.aiInterviewId, aiInterviews.id))
    .where(
      and(
        sql`${aiInterviews.status} in ('completed', 'stopped')`,
        isNull(interviewEvaluations.id),
        lt(aiInterviews.endedAt, new Date(now.getTime() - 2 * 60_000)),
        sql`(select count(*) from ${aiInterviewEvents} e where e.interview_id = ${aiInterviews.id} and e.kind = 'evaluation_failed') < ${MAX_EVALUATION_TRIES}`,
      ),
    )
    .limit(20);
  for (const m of missing) if (await evaluateInterview(m.id)) out.reports++;

  // 3. Bookings past their date.
  const expired = await db
    .update(aiInterviews)
    .set({ status: "expired" })
    .where(and(eq(aiInterviews.status, "ready"), lt(aiInterviews.validUntil, now)))
    .returning({ id: aiInterviews.id });
  out.expired = expired.length;

  // 4. "Your booking expires soon" (Module settings → Bookings; 0 sends none).
  const s = await getModuleSettings();
  if (s.expiryReminderDays > 0) {
    const due = await db
      .select({ i: aiInterviews, name: user.name, email: user.email })
      .from(aiInterviews)
      .innerJoin(user, eq(user.id, aiInterviews.userId))
      .where(
        and(
          eq(aiInterviews.status, "ready"),
          isNull(aiInterviews.expiryReminderSentAt),
          lt(aiInterviews.validUntil, new Date(now.getTime() + s.expiryReminderDays * 86_400_000)),
        ),
      )
      .limit(100);
    for (const { i, name, email } of due) {
      // Claim it first, so two runs never send twice.
      const claimed = await db
        .update(aiInterviews)
        .set({ expiryReminderSentAt: now })
        .where(and(eq(aiInterviews.id, i.id), isNull(aiInterviews.expiryReminderSentAt)))
        .returning({ id: aiInterviews.id });
      if (!claimed.length || !email) continue;
      const days = Math.max(1, Math.ceil((i.validUntil.getTime() - now.getTime()) / 86_400_000));
      try {
        await sendTemplateEmail("mock_interview_expiring", {
          to: email,
          values: {
            user_name: greetingName(name),
            interview_role: i.role,
            expires_on: i.validUntil.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Kolkata" }),
            expires_when: days === 1 ? "tomorrow" : `in ${days} days`,
          },
          buttonUrl: absoluteUrl(`/mock-interviews/ai/prepare/${i.id}`),
        });
        out.reminders++;
      } catch (err) {
        console.error("[mock-interviews] expiry reminder failed:", err instanceof Error ? err.message : err);
      }
    }
  }

  // 5. Bookings whose payment never went through (the order keeps its record).
  const cleared = await db
    .delete(aiInterviews)
    .where(
      and(
        eq(aiInterviews.status, "pending_payment"),
        lt(aiInterviews.createdAt, new Date(now.getTime() - 24 * 3_600_000)),
        sql`not exists (select 1 from payment_orders o where o.ai_interview_id = ${aiInterviews.id} and o.status = 'paid')`,
      ),
    )
    .returning({ id: aiInterviews.id });
  out.unpaidCleared = cleared.length;

  // 6. "Your interview is less than a day away" for leads with an interview date
  // (lead ↔ interview link, item 7). Its own failure never stops the rest.
  out.interviewReminders = await sendInterviewReminders(now).catch((err) => {
    console.error("[mock-interviews] interview reminders failed:", err instanceof Error ? err.message : err);
    return 0;
  });
  // 7. "Your AI interview credits expire soon", 7 days before (packages spec P27).
  out.creditReminders = await sendCreditExpiryReminders(now).catch((err) => {
    console.error("[mock-interviews] credit expiry reminders failed:", err instanceof Error ? err.message : err);
    return 0;
  });
  return out;
}
