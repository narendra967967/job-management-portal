"use server";

// Candidate Mock interviews actions: book an AI interview, edit it before it
// starts, and run the interview (docs/interview-prep/spec.md D5, D10, D11,
// D13a–e). Each one checks the session and passes only the signed-in user on;
// the booking itself lives in lib/mock-interviews/booking.ts.

import { cookies } from "next/headers";
import { LINK_CODE_COOKIE } from "@/lib/coupons/link-code";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { enabledUser } from "@/lib/current-user";
import { aiInterviews } from "@/db/schema";
import { aiInterviewsOpen, getModuleSettings } from "@/lib/mock-interviews/config";
import { bookAiInterview, material, parseForm, type BookingResult } from "@/lib/mock-interviews/booking";
import { briefFingerprintOf, endInterview, heartbeat, startInterview, submitAnswer, type LiveState } from "@/lib/mock-interviews/engine";
import { interviewerName } from "@/lib/mock-interviews/voice-service";
import { suggestTopicsForLead, type TopicSuggestion } from "@/lib/mock-interviews/topic-suggest";

/** What a form action answers when it's sent something that isn't a form. */
const NOT_A_FORM = "Something went wrong. Reload the page and try again.";

type Result = BookingResult;

/**
 * Book an AI interview (D13a): the allowance first, otherwise a paid booking
 * that waits for its payment.
 */
export async function bookAiInterviewAction(form: FormData): Promise<Result> {
  const me = await enabledUser();
  if ("error" in me) return { ok: false, error: me.error };
  // A form action sent anything but a form is refused before it's read (pentest R2-L3).
  if (!(form instanceof FormData)) return { ok: false, error: NOT_A_FORM };
  const { userId } = me;
  const r = await bookAiInterview(userId, form);
  if (r.ok && !r.checkout) revalidatePath("/mock-interviews", "layout");
  // A free interview code was used: a link's saved copy shouldn't fill in again (C17).
  if (r.ok && r.usedCode) (await cookies()).delete(LINK_CODE_COOKIE);
  return r;
}

/**
 * Edit a booking before it starts (D13c). Difficulty and length stay as booked,
 * since they set the price; everything else can change.
 */
export async function updateAiBookingAction(id: unknown, form: FormData): Promise<Result> {
  const me = await enabledUser();
  if ("error" in me) return { ok: false, error: me.error };
  // A form action sent anything but a form is refused before it's read (pentest R2-L3).
  if (!(form instanceof FormData)) return { ok: false, error: NOT_A_FORM };
  const { userId } = me;
  const bookingId = z.string().uuid().safeParse(id);
  if (!bookingId.success) return { ok: false, error: "That booking isn't available." };
  const settings = await getModuleSettings();
  if (!aiInterviewsOpen(settings)) return { ok: false, error: "AI interviews aren't open right now." };
  const parsed = parseForm(form);
  if ("error" in parsed) return { ok: false, error: parsed.error };
  const v = parsed.setup;

  const [cur] = await db
    .select({
      status: aiInterviews.status,
      validUntil: aiInterviews.validUntil,
      difficulty: aiInterviews.difficulty,
      durationMin: aiInterviews.durationMin,
      role: aiInterviews.role,
      industry: aiInterviews.industry,
      industryOther: aiInterviews.industryOther,
      company: aiInterviews.company,
      jobDescription: aiInterviews.jobDescription,
      resumeText: aiInterviews.resumeText,
    })
    .from(aiInterviews)
    .where(and(eq(aiInterviews.id, bookingId.data), eq(aiInterviews.userId, userId)));
  if (!cur || cur.status !== "ready" || cur.validUntil.getTime() <= Date.now())
    return { ok: false, error: "This booking can't be changed any more." };
  if (v.difficulty !== cur.difficulty || v.durationMin !== cur.durationMin)
    return { ok: false, error: "Difficulty and length stay as booked." };
  if (!settings.categories.includes(v.category)) return { ok: false, error: "Pick the kind of interview.", field: "category" };
  const m = await material(userId, v, parsed.file);
  if ("error" in m) return { ok: false, error: m.error, field: m.field };

  // A new job, resume, role, company or industry means a new job brief: the old one was
  // about a different job, so its questions and fit would be wrong (JF-1). It's only
  // cleared here; the start makes the new one, so edits never cost AI calls (JF-8).
  const after = { role: v.role, industry: v.industry, industryOther: v.industryOther || null, company: m.company, jobDescription: m.jobDescription, resumeText: m.resumeText, difficulty: cur.difficulty };
  const newJob = briefFingerprintOf(after) !== briefFingerprintOf(cur);
  const updated = await db
    .update(aiInterviews)
    .set({ role: v.role, industry: v.industry, industryOther: v.industryOther || null, category: v.category, topics: v.topics, ...m, ...(newJob ? { jobBrief: null } : {}) })
    .where(and(eq(aiInterviews.id, bookingId.data), eq(aiInterviews.userId, userId), eq(aiInterviews.status, "ready")))
    .returning({ id: aiInterviews.id });
  if (!updated.length) return { ok: false, error: "This booking can't be changed any more." };
  revalidatePath("/mock-interviews", "layout");
  return { ok: true, id: bookingId.data };
}

/** Whether candidates can use AI interviews now. Not exported: the lead screens
 *  read this from the workspace, so the browser has no need to call it. */
async function aiInterviewsOpenNow(): Promise<boolean> {
  return aiInterviewsOpen(await getModuleSettings());
}

/** "Suggest topics" on the booking form, for a lead's job (roadmap item 9). Uses
 *  the candidate's own AI key if they have one, keyword matching otherwise. */
export async function suggestTopicsAction(leadId: unknown, category: unknown): Promise<TopicSuggestion> {
  const me = await enabledUser();
  if ("error" in me) return { ok: false, error: me.error };
  const { userId } = me;
  const p = z.object({ leadId: z.string().uuid(), category: z.string().trim().max(40) }).safeParse({ leadId, category });
  if (!p.success) return { ok: false, error: "Pick a lead first." };
  if (!(await aiInterviewsOpenNow())) return { ok: false, error: "AI interviews aren't open right now." };
  return suggestTopicsForLead(userId, p.data.leadId, p.data.category);
}

/* ---------------- the interview screen ---------------- */

const interviewId = z.string().uuid();
const MAX_ANSWER = 4000;

async function interviewGate(id: unknown): Promise<{ userId: string; id: string } | { error: string }> {
  // A deactivated account can't run an interview, even in a tab that's already open (pentest M1).
  const me = await enabledUser();
  if ("error" in me) return me;
  const { userId } = me;
  const p = interviewId.safeParse(id);
  if (!p.success) return { error: "That interview isn't available." };
  if (!(await aiInterviewsOpenNow())) return { error: "AI interviews aren't open right now." };
  return { userId, id: p.data };
}

/** Start a ready booking (the AI writes the question plan), or resume one (D13a, D13e). */
export async function startInterviewAction(id: unknown, spoken?: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const g = await interviewGate(id);
  if ("error" in g) return { ok: false, error: g.error };
  // The browser only says whether it can speak. Who speaks, and the name in the greeting, are picked here.
  const { talk } = await getModuleSettings();
  const name = spoken === true && talk.on ? await interviewerName(g.userId, g.id, talk) : null;
  const r = await startInterview(g.userId, g.id, name ?? undefined);
  revalidatePath("/mock-interviews", "layout");
  return r;
}

/** Every 15 seconds while the interview screen is open and online: counts the clock. */
export async function interviewHeartbeatAction(id: unknown): Promise<LiveState | null> {
  const g = await interviewGate(id);
  if ("error" in g) return null;
  return heartbeat(g.userId, g.id);
}

/** Send an answer; returns it and the interviewer's reply. */
export async function answerInterviewAction(id: unknown, text: unknown, spoken?: unknown) {
  const g = await interviewGate(id);
  if ("error" in g) return { ok: false as const, error: g.error };
  const t = z
    .string()
    .trim()
    .min(1, "Write or say your answer first.")
    .max(MAX_ANSWER, `Keep your answer under ${MAX_ANSWER.toLocaleString("en-US")} characters.`)
    .safeParse(text);
  if (!t.success) return { ok: false as const, error: t.error.issues[0]?.message ?? "Check your answer." };
  // Only tells the report to allow for misheard words, so the browser's word for it is enough.
  return submitAnswer(g.userId, g.id, t.data, spoken === true);
}

/** End the interview early; the answers so far are scored. */
export async function endInterviewAction(id: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const g = await interviewGate(id);
  if ("error" in g) return { ok: false, error: g.error };
  const r = await endInterview(g.userId, g.id);
  revalidatePath("/mock-interviews", "layout");
  return r;
}
