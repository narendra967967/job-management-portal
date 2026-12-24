import "server-only";

import { and, asc, count, desc, eq, inArray, isNotNull, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiInterviewMessages, aiInterviews, couponRedemptions, interviewCredits, interviewEvaluations, interviewPackagePurchases, jobLeadDetails, jobLeads, paymentOrders, plans, resumes, user } from "@/db/schema";
import { careerCompletionFor } from "@/lib/career-data";
import { aiPaymentAvailable } from "@/lib/payments/ai-interview-orders";
import { AWAY_SHOWN_SEC, awayLeftSeconds, settleInterview, type Phase } from "./engine";
import type {
  AllowanceState,
  BookingRow,
  BookingStatus,
  ChatMessage,
  Difficulty,
  InterviewSettingsSnapshot,
  InterviewStatus,
  InterviewSummary,
  MetricScores,
  MetricWeights,
  ShownQuestion,
  ReportWriting,
} from "./model";
import { companyFromLabel, includedInterviews, industryShown, jobFitOf, realAnswers, type JobFit } from "./model";
import { candidateAiOpen } from "./config";
import { NO_PRACTICE, type LeadPracticeRun, type PracticeState, type WorkspacePractice } from "@/lib/lead-practice";

// What the candidate's Mock interviews screens read. Every query is scoped to
// the signed-in user (callers pass getCurrentUserId()). Interviews they archived
// (docs/interview-archive/spec.md) are left out, except from the allowance
// counts: archiving never gives an interview back.

type InterviewRow = typeof aiInterviews.$inferSelect;
type EvaluationRow = typeof interviewEvaluations.$inferSelect;

/* ---------------- allowance (D5) ---------------- */

/**
 * What the candidate has left before paying. A paid plan grants its allowance
 * each period (the plan's expiry marks the period; a renewal or upgrade moves
 * it, so the count starts fresh). The Free plan's allowance is once ever.
 */
export async function getAllowance(userId: string): Promise<AllowanceState> {
  const [row] = await db
    .select({
      planExpiresAt: user.planExpiresAt,
      planPeriod: user.planPeriod,
      planName: plans.name,
      isFree: plans.isFree,
      monthly: plans.aiInterviewsIncluded,
      yearly: plans.aiInterviewsIncludedYearly,
    })
    .from(user)
    .leftJoin(plans, sql`${plans.id}::text = ${user.planId}`)
    .where(eq(user.id, userId));
  const u = row ? { ...row, included: includedInterviews(row, row.planPeriod) } : undefined;
  if (!u || !u.included) return { kind: "none" };

  if (u.isFree) {
    const [{ n }] = await db
      .select({ n: count() })
      .from(aiInterviews)
      .where(and(eq(aiInterviews.userId, userId), eq(aiInterviews.coverage, "free")));
    return { kind: "free", left: Math.max(0, u.included - n) };
  }

  // An expired paid plan has no allowance (limited mode).
  if (!u.planExpiresAt || u.planExpiresAt.getTime() <= Date.now()) return { kind: "none" };
  const [{ n }] = await db
    .select({ n: count() })
    .from(aiInterviews)
    .where(and(eq(aiInterviews.userId, userId), eq(aiInterviews.coverage, "plan"), eq(aiInterviews.allowancePeriodEnds, u.planExpiresAt)));
  return {
    kind: "plan",
    planName: u.planName ?? "",
    included: u.included,
    used: n,
    periodEnds: u.planExpiresAt.toISOString(),
    period: u.planPeriod === "yearly" ? "yearly" : "monthly",
  };
}

/* ---------------- bookings ---------------- */

/** Bring the user's running interviews up to date (dropped connections, closed windows) before showing them. */
async function settleUser(userId: string): Promise<void> {
  const running = await db
    .select({ id: aiInterviews.id })
    .from(aiInterviews)
    .where(and(eq(aiInterviews.userId, userId), inArray(aiInterviews.status, ["in_progress", "interrupted"])));
  for (const r of running) await settleInterview(r.id);
}


/** Ended with nothing to score: ended before answering, or dropped and never resumed. */
function endedWithoutAnswers(i: Pick<InterviewRow, "status" | "endReason">): boolean {
  return i.status === "failed" && (!!i.endReason?.endsWith("_no_answers") || i.endReason === "abandoned");
}

function bookingStatus(i: InterviewRow, now: number): BookingStatus {
  switch (i.status) {
    case "ready":
      // The expiry job (R1.5) marks these; until it runs, show the truth.
      return i.validUntil.getTime() <= now ? "expired" : "ready";
    case "stopped":
      return "completed";
    case "failed":
      return endedWithoutAnswers(i) ? "no_answers" : "failed";
    case "pending_payment":
      return "ready"; // never listed (filtered out); here for completeness
    default:
      return i.status;
  }
}

/**
 * In progress, but no heartbeat for AWAY_SHOWN_SEC: the candidate isn't on the
 * interview screen, so show it as paused from the last heartbeat, which is
 * where the server will date the drop once it marks it (DISCONNECT_SEC).
 */
function shownAway(i: InterviewRow, now: number): boolean {
  return i.status === "in_progress" && !!i.lastActiveAt && now - i.lastActiveAt.getTime() > AWAY_SHOWN_SEC * 1000;
}

function toBooking(
  i: InterviewRow,
  reportId: string | undefined,
  now: number,
  order?: { id: string; total: number; couponCode: string | null },
  packageName?: string,
  freeCode?: string,
): BookingRow {
  const away = shownAway(i, now);
  const status = away ? "interrupted" : bookingStatus(i, now);
  const awayLeft = awayLeftSeconds(away ? { ...i, status: "interrupted", interruptedAt: i.lastActiveAt } : i, now);
  return {
    id: i.id,
    role: i.role,
    category: i.category,
    industry: industryShown(i.industry, i.industryOther),
    difficulty: i.difficulty as Difficulty,
    durationMin: i.durationMin,
    topics: i.topics,
    bookedAt: i.createdAt.toISOString(),
    validUntil: i.validUntil.toISOString(),
    payment:
      i.coverage === "paid"
        ? {
            kind: "paid",
            full: i.priceFullPaise,
            // With a discount code, what was really paid is the order's total.
            final: order?.couponCode ? order.total : i.pricePaise,
            percent: i.discountPercent,
            ...(order ? { orderId: order.id } : {}),
            ...(order?.couponCode ? { couponCode: order.couponCode } : {}),
          }
        : i.coverage === "plan"
          ? { kind: "plan", planName: i.planName ?? "" }
          : i.coverage === "credit"
            ? { kind: "credit" }
            : i.coverage === "pack"
              ? { kind: "pack", packageName: packageName ?? "AI interview package" }
              : i.coverage === "coupon"
                ? { kind: "coupon", code: freeCode ?? "" }
                : { kind: "free" },
    status,
    ...(status === "interrupted" ? { resumeSecondsLeft: awayLeft, resumeBy: new Date(now + awayLeft * 1000).toISOString() } : {}),
    // Also while in progress, so the prep page shows what's really left, not the full allowance.
    ...(status === "interrupted" || status === "in_progress" ? { resumeMinutesLeft: Math.ceil(awayLeft / 60) } : {}),
    ...(reportId ? { reportId } : {}),
  };
}

/** Submitted AI reports for these interviews, by interview id. */
async function reportsFor(ids: string[]): Promise<Map<string, EvaluationRow>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select()
    .from(interviewEvaluations)
    .where(and(inArray(interviewEvaluations.aiInterviewId, ids), eq(interviewEvaluations.status, "submitted")));
  return new Map(rows.map((r) => [r.aiInterviewId!, r]));
}

/** Every booking but unpaid ones, newest first. */
export async function listBookings(userId: string): Promise<BookingRow[]> {
  await settleUser(userId);
  const list = await db
    .select()
    .from(aiInterviews)
    .where(and(eq(aiInterviews.userId, userId), isNull(aiInterviews.archiveId), ne(aiInterviews.status, "pending_payment")))
    .orderBy(desc(aiInterviews.createdAt));
  const reports = await reportsFor(list.map((i) => i.id));
  // Each paid booking's order, so its invoice can be downloaded or emailed.
  const paidIds = list.filter((i) => i.coverage === "paid").map((i) => i.id);
  const orders = paidIds.length
    ? await db
        .select({ interviewId: paymentOrders.aiInterviewId, id: paymentOrders.id, total: paymentOrders.totalAmount, couponCode: paymentOrders.couponCode })
        .from(paymentOrders)
        .where(and(inArray(paymentOrders.aiInterviewId, paidIds), eq(paymentOrders.userId, userId), eq(paymentOrders.status, "paid")))
    : [];
  const orderOf = new Map(orders.map((o) => [o.interviewId!, o]));
  // Bookings made free with a discount code: which code.
  const codeIds = list.filter((i) => i.coverage === "coupon").map((i) => i.id);
  const codes = codeIds.length
    ? await db
        .select({ interviewId: couponRedemptions.aiInterviewId, code: couponRedemptions.code })
        .from(couponRedemptions)
        .where(inArray(couponRedemptions.aiInterviewId, codeIds))
    : [];
  const codeOf = new Map(codes.map((c) => [c.interviewId!, c.code]));
  // Each package booking's package name, from the purchase its credit came from.
  const creditIds = list.flatMap((i) => (i.coverage === "pack" && i.creditId ? [i.creditId] : []));
  const packs = creditIds.length
    ? await db
        .select({ creditId: interviewCredits.id, name: interviewPackagePurchases.packageName })
        .from(interviewCredits)
        .innerJoin(interviewPackagePurchases, eq(interviewCredits.purchaseId, interviewPackagePurchases.id))
        .where(inArray(interviewCredits.id, creditIds))
    : [];
  const packOf = new Map(packs.map((r) => [r.creditId, r.name]));
  const now = Date.now();
  return list.map((i) => toBooking(i, reports.has(i.id) ? i.id : undefined, now, orderOf.get(i.id), i.creditId ? packOf.get(i.creditId) : undefined, codeOf.get(i.id)));
}

async function ownInterview(userId: string, id: string): Promise<InterviewRow | undefined> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
  const [i] = await db
    .select()
    .from(aiInterviews)
    .where(and(eq(aiInterviews.id, id), eq(aiInterviews.userId, userId), isNull(aiInterviews.archiveId)));
  return i;
}

async function messagesOf(interviewId: string): Promise<ChatMessage[]> {
  const rows = await db
    .select()
    .from(aiInterviewMessages)
    .where(eq(aiInterviewMessages.interviewId, interviewId))
    .orderBy(asc(aiInterviewMessages.seq));
  return rows.map((m) => ({
    id: m.id,
    from: m.sender === "ai" ? "ai" : "you",
    text: m.text,
    ...(m.questionNo ? { questionNo: m.questionNo } : {}),
    at: m.clockSeconds,
    kind: m.kind as ChatMessage["kind"],
  }));
}

export interface BriefingData {
  booking: BookingRow;
  settings: InterviewSettingsSnapshot;
  /** Resuming: answers given, the question reached and the last thing asked. */
  answered: number;
  atQuestion: number;
  lastQuestion: string;
  /** Seconds on the clock so far (it counts connected time only). */
  activeSeconds: number;
  /** What the booking uses, in words, for the Your setup card. */
  setup: { resume: string; jobDescription: string };
}

async function resumeSetup(userId: string, i: InterviewRow): Promise<string> {
  if (i.resumeSource === "paste") return "Pasted text";
  if (i.resumeSource === "upload") return `${i.resumeLabel} (uploaded)`;
  // Saved: its name today. The label copied at booking is for a resume deleted since.
  const [r] = i.resumeId
    ? await db
        .select({ label: resumes.label })
        .from(resumes)
        .where(and(eq(resumes.id, i.resumeId), eq(resumes.userId, userId)))
    : [];
  return r?.label ?? `${i.resumeLabel} (deleted since)`;
}

async function jobDescriptionSetup(userId: string, i: InterviewRow): Promise<string> {
  if (i.jobDescriptionSource === "none") return "General preparation";
  if (i.jobDescriptionSource === "paste") return "Pasted job description";
  // A booking for one lead can use another lead's job description, and only the
  // first lead is stored. So the lead whose text was copied comes first, then
  // the booking's own lead (its text may have been edited since).
  const hasText = sql<boolean>`strpos(coalesce(${jobLeadDetails.jdText}, ''), ${i.jobDescription}) > 0`;
  const [l] = i.leadId
    ? await db
        .select({ title: jobLeads.title, company: jobLeads.company })
        .from(jobLeads)
        .leftJoin(jobLeadDetails, and(eq(jobLeadDetails.leadId, jobLeads.id), eq(jobLeadDetails.userId, userId)))
        .where(and(eq(jobLeads.userId, userId), or(eq(jobLeads.id, i.leadId), hasText)))
        .orderBy(desc(hasText), desc(eq(jobLeads.id, i.leadId)))
        .limit(1)
    : [];
  return l ? `From your lead: ${l.title} at ${l.company}` : `From your lead: ${i.leadLabel} (deleted since)`;
}

/** The briefing before starting or resuming (D13e). Only startable bookings. */
export async function getBriefing(userId: string, id: string): Promise<BriefingData | null> {
  await settleUser(userId);
  const i = await ownInterview(userId, id);
  if (!i) return null;
  const booking = toBooking(i, undefined, Date.now());
  if (!["ready", "in_progress", "interrupted"].includes(booking.status)) return null;
  const [messages, resume, jobDescription] = await Promise.all([
    booking.status === "ready" ? [] : messagesOf(i.id),
    resumeSetup(userId, i),
    jobDescriptionSetup(userId, i),
  ]);
  return {
    booking,
    settings: i.settings,
    setup: { resume, jobDescription },
    answered: realAnswers(messages).length,
    atQuestion: messages.reduce((n, m) => Math.max(n, m.questionNo ?? 0), 0),
    lastQuestion: [...messages].reverse().find((m) => m.from === "ai")?.text ?? "",
    activeSeconds: i.activeSeconds,
  };
}

export interface BookingSetup {
  id: string;
  role: string;
  industry: string;
  /** What they typed when industry is Other, or "". */
  industryOther: string;
  category: string;
  difficulty: Difficulty;
  durationMin: number;
  topics: string[];
  leadId: string | null;
  resumeSource: "saved" | "upload" | "paste";
  resumeId: string | null;
  resumeText: string;
  jobDescriptionSource: "lead" | "paste" | "none";
  jobDescription: string;
}

/** A booking that hasn't started, for the edit form (D13c). */
export async function getBookingSetup(userId: string, id: string): Promise<BookingSetup | null> {
  const i = await ownInterview(userId, id);
  if (!i || i.status !== "ready" || i.validUntil.getTime() <= Date.now()) return null;
  return {
    id: i.id,
    role: i.role,
    industry: i.industry,
    industryOther: i.industryOther ?? "",
    category: i.category,
    difficulty: i.difficulty as Difficulty,
    durationMin: i.durationMin,
    topics: i.topics,
    leadId: i.leadId,
    resumeSource: i.resumeSource as BookingSetup["resumeSource"],
    resumeId: i.resumeId,
    resumeText: i.resumeSource === "saved" ? "" : i.resumeText,
    jobDescriptionSource: i.jobDescriptionSource as BookingSetup["jobDescriptionSource"],
    jobDescription: i.jobDescriptionSource === "paste" ? i.jobDescription : "",
  };
}

/* ---------------- the interview screen ---------------- */

export interface SessionData {
  id: string;
  role: string;
  category: string;
  difficulty: Difficulty;
  durationMin: number;
  settings: InterviewSettingsSnapshot;
  /** The candidate's topics and the planned question that covers each. */
  topics: { name: string; question?: number }[];
  plan: ShownQuestion[];
  messages: ChatMessage[];
  activeSeconds: number;
  /** Time away left for the rest of the interview (D13f). */
  awayLeftSeconds: number;
  /** live, wrapup, or ended (finished, stopped or failed). */
  phase: Phase;
  status: string;
  /** Ended: whether the report exists yet. */
  reportReady: boolean;
  /** Ended with nothing to score (no answers given). */
  noAnswers: boolean;
}

/** The interview screen. A booking that hasn't started yet returns "not started" (it starts from the briefing). */
export async function getSession(userId: string, id: string): Promise<SessionData | "not_started" | null> {
  await settleUser(userId);
  const i = await ownInterview(userId, id);
  if (!i) return null;
  if (i.status === "ready" || i.status === "pending_payment" || i.status === "expired") return i.status === "ready" ? "not_started" : null;
  const phase: Phase = i.status === "in_progress" || i.status === "interrupted" ? (i.wrapUpStartedAt ? "wrapup" : "live") : "ended";
  const reportReady = phase === "ended" && (await reportsFor([i.id])).has(i.id);
  const plan = i.questionPlan ?? [];
  return {
    id: i.id,
    role: i.role,
    category: i.category,
    difficulty: i.difficulty as Difficulty,
    durationMin: i.durationMin,
    settings: i.settings,
    topics: i.topics.map((name) => ({ name, question: plan.find((q) => q.topics?.includes(name) || q.topic === name)?.no })),
    // Not the questions still to come, nor what the interviewer listens for.
    plan: plan.map(({ no, tip }) => ({ no, tip })),
    messages: await messagesOf(i.id),
    activeSeconds: i.activeSeconds,
    awayLeftSeconds: awayLeftSeconds(i, Date.now()),
    phase,
    status: i.status,
    reportReady,
    noAnswers: endedWithoutAnswers(i),
  };
}

/* ---------------- history, performance and reports ---------------- */

function scoresOf(e: EvaluationRow): MetricScores {
  return {
    communication: e.communication ?? 0,
    technical: e.technical ?? 0,
    confidence: e.confidence ?? 0,
    problemSolving: e.problemSolving ?? 0,
    relevance: e.relevance ?? 0,
  };
}

function historyStatus(i: InterviewRow, report: EvaluationRow | undefined): InterviewStatus {
  if (i.status === "completed" || i.status === "stopped") return report ? "completed" : "awaiting_report";
  if (i.status === "failed") return endedWithoutAnswers(i) ? "no_answers" : "failed";
  if (i.status === "in_progress" || i.status === "interrupted") return i.status;
  return "in_progress";
}

/** Every interview that started, newest first (AI now; human ones join in Release 2). */
export async function listInterviews(userId: string): Promise<InterviewSummary[]> {
  await settleUser(userId);
  const list = await db
    .select()
    .from(aiInterviews)
    .where(and(eq(aiInterviews.userId, userId), isNull(aiInterviews.archiveId), isNotNull(aiInterviews.startedAt)))
    .orderBy(desc(aiInterviews.startedAt));
  const reports = await reportsFor(list.map((i) => i.id));
  // The leads still there, for "Open lead" and the company filter.
  const leadIds = [...new Set(list.map((i) => i.leadId).filter((id): id is string => !!id))];
  const leadRows = leadIds.length
    ? await db
        .select({ id: jobLeads.id, company: jobLeads.company })
        .from(jobLeads)
        .where(and(eq(jobLeads.userId, userId), inArray(jobLeads.id, leadIds)))
    : [];
  const companyOf = new Map(leadRows.map((l) => [l.id, l.company]));
  return list.map((i) => {
    const report = reports.get(i.id);
    const leadLive = !!i.leadId && companyOf.has(i.leadId);
    return {
      id: i.id,
      source: "ai",
      role: i.role,
      category: i.category,
      industry: industryShown(i.industry, i.industryOther),
      difficulty: i.difficulty as Difficulty,
      durationMin: i.durationMin,
      date: i.startedAt!.toISOString(),
      status: historyStatus(i, report),
      ...(report ? { scores: scoresOf(report), overall: report.overall ?? 0 } : {}),
      ...(i.leadLabel
        ? {
            lead: {
              id: leadLive ? i.leadId : null,
              label: i.leadLabel,
              company: (leadLive ? companyOf.get(i.leadId!) : (i.company ?? companyFromLabel(i.leadLabel))) ?? "",
            },
          }
        : {}),
    };
  });
}

export interface ReportData {
  /** No scores yet while the report is being written (awaiting_report). */
  interview: InterviewSummary;
  writing: ReportWriting;
  weights: MetricWeights;
  overall: number;
  messages: ChatMessage[];
  /** Every interview, for "compared with your others". */
  all: InterviewSummary[];
  /** How the resume fits the job, from the job brief read before the questions. */
  fit: JobFit | null;
}

const NO_WRITING: ReportWriting = { strengths: [], improvements: [], missed: [], betterAnswers: [], nextSteps: [] };

/** A finished interview's report, or its waiting page while the report is written. */
export async function getReport(userId: string, id: string): Promise<ReportData | null> {
  const all = await listInterviews(userId);
  const interview = all.find((i) => i.id === id);
  if (!interview || (interview.status !== "completed" && interview.status !== "awaiting_report")) return null;
  if (interview.status === "awaiting_report") {
    return { interview, writing: NO_WRITING, weights: {} as MetricWeights, overall: 0, messages: [], all, fit: null };
  }
  const [e] = await db
    .select()
    .from(interviewEvaluations)
    .where(and(eq(interviewEvaluations.aiInterviewId, id), eq(interviewEvaluations.userId, userId), eq(interviewEvaluations.status, "submitted")));
  if (!e?.writing || !e.weights || e.overall === null) return null;
  return {
    interview,
    writing: e.writing,
    weights: e.weights,
    overall: e.overall,
    messages: await messagesOf(id),
    all,
    fit: jobFitOf((await db.select({ b: aiInterviews.jobBrief }).from(aiInterviews).where(and(eq(aiInterviews.id, id), eq(aiInterviews.userId, userId))))[0]?.b),
  };
}

/* ---------------- getting ready to book ---------------- */

export interface Readiness {
  /** Saved resumes, and how many have text the interviewer can read. */
  resumes: number;
  readableResumes: number;
  /** The career profile the interviewer uses to shape questions. */
  career: { percent: number; complete: boolean };
  /** Leads at the Interview stage: practice for a real one. */
  interviewLeads: { count: number; first?: { id: string; label: string } };
  /** Paying for interviews outside the allowance is possible right now. */
  paymentAvailable: boolean;
}

/** What the AI mock interviews page shows under "Get ready". */
export async function getReadiness(userId: string): Promise<Readiness> {
  const [[r], leads, career, paymentAvailable] = await Promise.all([
    db
      .select({
        total: count(),
        readable: sql<number>`count(*) filter (where length(trim(coalesce(${resumes.resumeText}, ''))) >= 300)::int`,
      })
      .from(resumes)
      .where(eq(resumes.userId, userId)),
    db
      .select({ id: jobLeads.id, title: jobLeads.title, company: jobLeads.company })
      .from(jobLeads)
      .where(and(eq(jobLeads.userId, userId), eq(jobLeads.status, "interview")))
      .orderBy(desc(jobLeads.updatedAt))
      .limit(50),
    careerCompletionFor(userId),
    aiPaymentAvailable(),
  ]);
  return {
    resumes: r?.total ?? 0,
    readableResumes: r?.readable ?? 0,
    career,
    interviewLeads: {
      count: leads.length,
      ...(leads[0] ? { first: { id: leads[0].id, label: `${leads[0].title} at ${leads[0].company}` } } : {}),
    },
    paymentAvailable,
  };
}

/* ---------------- practices by lead (lead ↔ interview link) ---------------- */

function practiceState(i: Pick<InterviewRow, "status">, report: EvaluationRow | undefined): PracticeState {
  switch (i.status) {
    case "ready":
      return "booked";
    case "in_progress":
      return "in_progress";
    case "interrupted":
      return "paused";
    case "completed":
    case "stopped":
      return report ? "completed" : "awaiting_report";
    default:
      return "ended";
  }
}

/**
 * The user's practices grouped by the lead they were booked for, for the lead
 * screens (loaded with the workspace). Empty while AI interviews are Coming
 * soon, so nothing practice-related shows on the lead side then. Unpaid and
 * expired bookings are left out.
 */
export async function leadPracticeFor(userId: string): Promise<WorkspacePractice> {
  let open = false;
  try {
    open = await candidateAiOpen();
  } catch {
    return NO_PRACTICE;
  }
  if (!open) return NO_PRACTICE;
  const rows = await db
    .select({
      id: aiInterviews.id,
      leadId: aiInterviews.leadId,
      status: aiInterviews.status,
      difficulty: aiInterviews.difficulty,
      durationMin: aiInterviews.durationMin,
      validUntil: aiInterviews.validUntil,
      startedAt: aiInterviews.startedAt,
      createdAt: aiInterviews.createdAt,
    })
    .from(aiInterviews)
    .where(
      and(
        eq(aiInterviews.userId, userId),
        isNull(aiInterviews.archiveId),
        isNotNull(aiInterviews.leadId),
        notInArray(aiInterviews.status, ["pending_payment", "expired"]),
      ),
    );
  const now = Date.now();
  const live = rows.filter((r) => r.status !== "ready" || r.validUntil.getTime() > now);
  const reports = await reportsFor(live.map((r) => r.id));
  const byLead: Record<string, LeadPracticeRun[]> = {};
  for (const r of live) {
    const report = reports.get(r.id);
    const state = practiceState(r, report);
    (byLead[r.leadId!] ??= []).push({
      id: r.id,
      state,
      difficulty: r.difficulty,
      durationMin: r.durationMin,
      date: (r.startedAt ?? r.createdAt).toISOString(),
      score: state === "completed" ? (report?.overall ?? null) : null,
      fixes: state === "completed" ? (report?.writing?.improvements ?? []).slice(0, 2).map((p) => p.headline) : [],
    });
  }
  for (const list of Object.values(byLead)) list.sort((a, b) => b.date.localeCompare(a.date));
  return { open: true, byLead };
}
