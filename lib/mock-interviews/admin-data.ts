import "server-only";

import { and, asc, desc, eq, gte, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/lib/db";
import { aiInterviewEvents, aiInterviewMessages, aiInterviews, aiUsageLog, interviewCredits, interviewEvaluations, paymentOrders, user } from "@/db/schema";
import { aiFeatureLabel } from "@/lib/ai-usage-model";
import { MAX_EVALUATION_TRIES, jobFitOf } from "./model";
import type { AdminSession, AdminSessionDetail, AdminSessionStatus, VoiceUse } from "./admin-model";
import type { Difficulty } from "./model";
import { interviewerVoice, VOICE_GST_PERCENT, voiceProviderName } from "./voices";

/** Newest started AI interviews for admin (the screen filters by date). */
const MAX_ROWS = 2000;
const VOICE_FEATURES = ["interview_voice", "interview_voice_sample"];

const STATUS: Record<string, AdminSessionStatus> = {
  completed: "completed",
  stopped: "stopped",
  failed: "failed",
  in_progress: "in_progress",
  interrupted: "in_progress",
};

const gstOn = (paise: number) => (paise * VOICE_GST_PERCENT) / 100;

async function sessions(where: SQL | undefined, limit: number): Promise<AdminSession[]> {
  const replacement = alias(aiInterviews, "replacement");
  // Words and characters, counted in the database so the text itself isn't read for a list.
  const said = db
    .select({
      interviewId: aiInterviewMessages.interviewId,
      aiChars: sql<number>`coalesce(sum(length(${aiInterviewMessages.text})) filter (where ${aiInterviewMessages.sender} = 'ai'), 0)::int`.as("ai_chars"),
      aiWords: sql<number>`coalesce(sum(array_length(regexp_split_to_array(btrim(${aiInterviewMessages.text}), '\\s+'), 1)) filter (where ${aiInterviewMessages.sender} = 'ai'), 0)::int`.as("ai_words"),
      chars: sql<number>`coalesce(sum(length(${aiInterviewMessages.text})) filter (where ${aiInterviewMessages.sender} <> 'ai'), 0)::int`.as("their_chars"),
      words: sql<number>`coalesce(sum(array_length(regexp_split_to_array(btrim(${aiInterviewMessages.text}), '\\s+'), 1)) filter (where ${aiInterviewMessages.sender} <> 'ai'), 0)::int`.as("their_words"),
      spoken: sql<boolean>`bool_or(${aiInterviewMessages.spoken})`.as("any_spoken"),
    })
    .from(aiInterviewMessages)
    .groupBy(aiInterviewMessages.interviewId)
    .as("said");
  const list = await db
    .select({
      i: aiInterviews,
      name: user.name,
      email: user.email,
      creditNote: replacement.creditNote,
      // What was really paid (after any discount code), from the paid order.
      paidTotal: paymentOrders.totalAmount,
      paidBase: paymentOrders.baseAmount,
      creditValue: interviewCredits.valuePaise,
      score: interviewEvaluations.overall,
      aiChars: said.aiChars,
      aiWords: said.aiWords,
      chars: said.chars,
      words: said.words,
      spoken: said.spoken,
      // The same rule as the dashboard's "Reports that failed".
      reportFailed: sql<boolean>`${aiInterviews.status} in ('completed', 'stopped')
        and not exists (select 1 from interview_evaluations v where v.ai_interview_id = ${aiInterviews.id} and v.status = 'submitted')
        and (select count(*) from ai_interview_events e where e.interview_id = ${aiInterviews.id} and e.kind = 'evaluation_failed') >= ${MAX_EVALUATION_TRIES}`,
    })
    .from(aiInterviews)
    .innerJoin(user, eq(user.id, aiInterviews.userId))
    .leftJoin(replacement, eq(replacement.creditedFromId, aiInterviews.id))
    .leftJoin(paymentOrders, and(eq(paymentOrders.aiInterviewId, aiInterviews.id), eq(paymentOrders.status, "paid")))
    .leftJoin(interviewCredits, eq(interviewCredits.id, aiInterviews.creditId))
    .leftJoin(interviewEvaluations, and(eq(interviewEvaluations.aiInterviewId, aiInterviews.id), eq(interviewEvaluations.status, "submitted")))
    .leftJoin(said, eq(said.interviewId, aiInterviews.id))
    .where(and(isNotNull(aiInterviews.startedAt), where))
    .orderBy(desc(aiInterviews.startedAt))
    .limit(limit);

  return list.flatMap((r): AdminSession[] => {
    const { i } = r;
    const status = STATUS[i.status];
    if (!status || !i.startedAt) return [];
    const payment: AdminSession["payment"] =
      i.coverage === "paid"
        ? { kind: "paid", paise: r.paidTotal ?? i.pricePaise }
        : i.coverage === "plan" || i.coverage === "credit" || i.coverage === "pack" || i.coverage === "coupon"
          ? { kind: i.coverage }
          : { kind: "free" };
    return [
      {
        id: i.id,
        startedAt: i.startedAt.toISOString(),
        user: { name: r.name, email: r.email },
        role: i.role,
        category: i.category,
        difficulty: i.difficulty as Difficulty,
        durationMin: i.durationMin,
        status,
        questions: i.questionsAsked,
        usedSeconds: i.activeSeconds,
        score: r.score,
        said: { interviewer: { words: r.aiWords ?? 0, chars: r.aiChars ?? 0 }, candidate: { words: r.words ?? 0, chars: r.chars ?? 0 } },
        spoken: !!r.spoken,
        tokensIn: i.tokensIn,
        tokensOut: i.tokensOut,
        aiPaise: Math.max(0, i.aiCostPaise - i.voiceCostPaise),
        voice: { chars: i.voiceChars, paise: i.voiceCostPaise, gstPaise: gstOn(i.voiceCostPaise), missed: i.voiceMissed },
        payment,
        incomePaise: payment.kind === "paid" ? (r.paidBase ?? i.pricePaise) : payment.kind === "pack" ? (r.creditValue ?? 0) : payment.kind === "plan" ? null : 0,
        ...(r.creditNote ? { credited: { note: r.creditNote } } : {}),
        paused: i.status === "interrupted",
        problem: i.status === "failed" && !(i.endReason ?? "").endsWith("_no_answers") && i.endReason !== "abandoned",
        reportFailed: !!r.reportFailed,
        ...(i.archiveId ? { archived: true } : {}),
      },
    ];
  });
}

/** "Anisha (Murf)", or null for a typed interview or one before voices were kept. */
function voiceLabel(id: string | null): string | null {
  const v = interviewerVoice(id);
  return v ? `${v.name} (${voiceProviderName(v.provider)})` : null;
}

export async function loadAdminSessions(): Promise<{ rows: AdminSession[]; capped: boolean }> {
  const rows = await sessions(undefined, MAX_ROWS + 1);
  return { rows: rows.slice(0, MAX_ROWS), capped: rows.length > MAX_ROWS };
}

/** Voice use in half hours, which fit the day's edges in every time zone, from the last 400 days. */
export async function loadVoiceUse(): Promise<VoiceUse[]> {
  const at = sql<string>`date_bin('30 minutes', ${aiUsageLog.createdAt}, timestamptz '2026-01-01')`;
  const rows = await db
    .select({
      at,
      feature: aiUsageLog.feature,
      provider: aiUsageLog.provider,
      calls: sql<number>`count(*)::int`,
      failed: sql<number>`count(*) filter (where not ${aiUsageLog.ok})::int`,
      chars: sql<number>`sum(${aiUsageLog.chars})::int`,
      paise: sql<number>`coalesce(sum(${aiUsageLog.costPaise}), 0)::float8`,
    })
    .from(aiUsageLog)
    .where(and(inArray(aiUsageLog.feature, VOICE_FEATURES), gte(aiUsageLog.createdAt, new Date(Date.now() - 400 * 86_400_000))))
    .groupBy(at, aiUsageLog.feature, aiUsageLog.provider);
  return rows.map(({ feature, at, ...r }) => ({ ...r, at: new Date(at).toISOString(), sample: feature === "interview_voice_sample" }));
}

/**
 * One interview for admin, in full. The conversation, report, resume and job
 * description come only once it's over, and each look at them is noted in the
 * interview's event log (once an hour for each admin).
 */
export async function loadAdminSession(adminId: string, id: string): Promise<AdminSessionDetail | null> {
  const [session] = await sessions(eq(aiInterviews.id, id), 1);
  if (!session) return null;
  const over = session.status !== "in_progress";
  if (over) await noteView(adminId, id, session.usedSeconds);
  const [[i], steps, messages, [report], events] = await Promise.all([
    db.select().from(aiInterviews).where(eq(aiInterviews.id, id)),
    db
      .select({
        feature: aiUsageLog.feature,
        // Each voice company apart. The AI's steps stay one line whichever key made them.
        provider: sql<string | null>`case when ${inArray(aiUsageLog.feature, VOICE_FEATURES)} then ${aiUsageLog.provider}::text end`.as("voice_by"),
        calls: sql<number>`count(*)::int`,
        failed: sql<number>`count(*) filter (where not ${aiUsageLog.ok})::int`,
        tokensIn: sql<number>`sum(${aiUsageLog.tokensIn})::int`,
        tokensOut: sql<number>`sum(${aiUsageLog.tokensOut})::int`,
        chars: sql<number>`sum(${aiUsageLog.chars})::int`,
        paise: sql<number>`coalesce(sum(${aiUsageLog.costPaise}), 0)::float8`,
      })
      .from(aiUsageLog)
      .where(eq(aiUsageLog.interviewId, id))
      .groupBy(aiUsageLog.feature, sql`voice_by`)
      .orderBy(sql`min(${aiUsageLog.createdAt})`),
    over ? db.select().from(aiInterviewMessages).where(eq(aiInterviewMessages.interviewId, id)).orderBy(asc(aiInterviewMessages.seq)) : [],
    over ? db.select().from(interviewEvaluations).where(and(eq(interviewEvaluations.aiInterviewId, id), eq(interviewEvaluations.status, "submitted"))) : [],
    db.select().from(aiInterviewEvents).where(eq(aiInterviewEvents.interviewId, id)).orderBy(asc(aiInterviewEvents.createdAt)).limit(500),
  ]);
  return {
    session,
    over,
    fit: jobFitOf(i.jobBrief),
    industry: i.industryOther || i.industry,
    company: i.company,
    topics: i.topics,
    resumeLabel: i.resumeLabel,
    leadLabel: i.leadLabel,
    endReason: i.endReason,
    endedAt: i.endedAt?.toISOString() ?? null,
    awaySeconds: i.awaySeconds,
    model: i.aiModel,
    planName: i.planName,
    voice: voiceLabel(i.voiceId),
    steps: steps.map(({ provider, ...s }) => ({ ...s, voiceBy: provider && voiceProviderName(provider), label: provider ? `${aiFeatureLabel(s.feature)}, ${voiceProviderName(provider)}` : aiFeatureLabel(s.feature) })),
    messages: messages.map((m) => ({ id: m.id, from: m.sender === "ai" ? "interviewer" : "candidate", kind: m.kind, questionNo: m.questionNo, text: m.text, spoken: m.spoken, clockSeconds: m.clockSeconds })),
    resumeText: over ? i.resumeText : "",
    jobDescription: over ? i.jobDescription : "",
    report:
      report && report.writing
        ? {
            scores: { communication: report.communication ?? 0, technical: report.technical ?? 0, confidence: report.confidence ?? 0, problemSolving: report.problemSolving ?? 0, relevance: report.relevance ?? 0 },
            overall: report.overall ?? 0,
            writing: report.writing,
            submittedAt: report.submittedAt?.toISOString() ?? null,
          }
        : null,
    events: events.map((e) => ({ kind: e.kind, text: e.detail, clockSeconds: e.clockSeconds })),
  };
}

async function noteView(adminId: string, interviewId: string, clockSeconds: number) {
  const [a] = await db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, adminId));
  const detail = `Opened by admin ${a?.name || ""} (${a?.email ?? adminId})`;
  await db.execute(sql`
    insert into ai_interview_events (interview_id, kind, detail, clock_seconds)
    select ${interviewId}, 'admin_view', ${detail}, ${clockSeconds}
    where not exists (select 1 from ai_interview_events where interview_id = ${interviewId} and kind = 'admin_view' and detail = ${detail} and created_at > now() - interval '1 hour')`);
}
