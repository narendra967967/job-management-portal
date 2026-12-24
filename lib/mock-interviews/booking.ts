import "server-only";

// Booking an AI interview (docs/interview-prep/spec.md D5, D13a). The Server
// Actions in actions/mock-interviews.ts check the session and call these with
// the signed-in user; scripts/security/mock-interviews-checks.mts calls them
// directly to test the allowance and the price.

import { and, count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { extractResumeText } from "@/lib/resume-extract";
import { aiInterviews, interviewCredits, jobLeadDetails, jobLeads, plans, resumes, user } from "@/db/schema";
import { aiInterviewsOpen, getModuleSettings, settingsSnapshot } from "@/lib/mock-interviews/config";
import { DIFFICULTIES, INDUSTRIES, aiInterviewQuote, includedInterviews } from "@/lib/mock-interviews/model";
import { cleanOther, otherError } from "@/lib/other-answers-model";
import { aiPaymentAvailable, startAiInterviewCheckout, type AiCheckoutStart } from "@/lib/payments/ai-interview-orders";
import { BILLING_NEEDED } from "@/lib/payments/orders";
import { getUserBilling } from "@/lib/invoices/billing-profile";
import { claimFreeInterviewCode, recordFreeInterviewUse } from "@/lib/coupons/data";
import { isBillingComplete } from "@/lib/invoices/billing-details";
import { prepareBriefLater } from "./engine";

export type BookingResult =
  | { ok: true; id: string; checkout?: AiCheckoutStart; /** A free AI interview code was used for this booking. */ usedCode?: boolean }
  | { ok: false; error: string; field?: string; /** A paid booking needs billing details first (invoices spec I4). */ needsBilling?: boolean };
type Result = BookingResult;

const LIMITS = { role: 100, paste: 20_000, minJd: 100, minResume: 300, topics: 10, topic: 40, fileBytes: 5 * 1024 * 1024 };

const setupSchema = z.object({
  role: z.string().trim().min(1, "Enter the role you're interviewing for.").max(LIMITS.role, `Keep the role under ${LIMITS.role} characters.`),
  industry: z.enum(INDUSTRIES, { message: "Pick an industry." }),
  /** Required when industry is Other (Customers → Other answers); ignored otherwise. */
  industryOther: z.string().max(500).optional().default(""),
  category: z.string().trim().min(1, "Pick the kind of interview.").max(40),
  difficulty: z.enum(DIFFICULTIES),
  durationMin: z.number().int(),
  topics: z
    .array(z.string().trim().min(1).max(LIMITS.topic, `Keep each topic under ${LIMITS.topic} characters.`))
    .max(LIMITS.topics, `Pick up to ${LIMITS.topics} topics.`),
  leadId: z.string().uuid().nullable(),
  resumeMode: z.enum(["saved", "upload", "paste"]),
  resumeId: z.string().uuid().nullable(),
  resumeText: z.string().max(LIMITS.paste, "The resume is too long to paste. Upload the file instead.").optional().default(""),
  jdMode: z.enum(["lead", "paste", "general"]),
  jdLeadId: z.string().uuid().nullable(),
  jdText: z.string().max(LIMITS.paste, "The job description is too long.").optional().default(""),
  // A discount code (coupons spec C16, C19): only used when the booking would be paid.
  couponCode: z.string().trim().regex(/^[A-Za-z0-9-]{3,30}$/, "That code doesn't look right.").optional(),
});
export type Setup = z.infer<typeof setupSchema>;

type Material = {
  leadId: string | null;
  leadLabel: string | null;
  /** The lead's company, for {{company}} and the history's company filter. */
  company: string | null;
  resumeId: string | null;
  resumeSource: "saved" | "upload" | "paste";
  resumeLabel: string;
  resumeText: string;
  jobDescriptionSource: "lead" | "paste" | "none";
  jobDescription: string;
};

/**
 * Resolve the resume and job description the AI will read, checking that a
 * saved resume or lead belongs to the user. Returns a field error otherwise.
 */
export async function material(userId: string, v: Setup, file: File | null): Promise<Material | { error: string; field: string }> {
  // Lead the interview is for (optional), with a label that outlives the lead.
  let leadLabel: string | null = null;
  let company: string | null = null;
  const leadId = v.leadId ?? (v.jdMode === "lead" ? v.jdLeadId : null);
  if (leadId) {
    const [l] = await db
      .select({ title: jobLeads.title, company: jobLeads.company })
      .from(jobLeads)
      .where(and(eq(jobLeads.id, leadId), eq(jobLeads.userId, userId)));
    if (!l) return { error: "That lead isn't available.", field: "jd" };
    leadLabel = `${l.title} at ${l.company}`;
    company = l.company;
  }

  let resumeText = "";
  let resumeLabel = "";
  if (v.resumeMode === "saved") {
    if (!v.resumeId) return { error: "Pick a saved resume, or upload or paste one.", field: "resume" };
    const [r] = await db
      .select({ label: resumes.label, text: resumes.resumeText })
      .from(resumes)
      .where(and(eq(resumes.id, v.resumeId), eq(resumes.userId, userId)));
    if (!r) return { error: "That resume isn't available.", field: "resume" };
    if (!r.text?.trim()) return { error: "We couldn't read text from that resume. Upload it again, or paste it.", field: "resume" };
    resumeText = r.text;
    resumeLabel = r.label;
  } else if (v.resumeMode === "upload") {
    if (!file) return { error: "Choose a PDF or Word file.", field: "resume" };
    if (file.size > LIMITS.fileBytes) return { error: "The file is over 5 MB.", field: "resume" };
    const ext = (file.name.split(".").pop() ?? "").toLowerCase();
    if (ext !== "pdf" && ext !== "docx") return { error: "Upload a PDF or Word (.docx) file.", field: "resume" };
    try {
      resumeText = await extractResumeText(Buffer.from(await file.arrayBuffer()), ext);
    } catch {
      resumeText = "";
    }
    if (resumeText.trim().length < LIMITS.minResume) return { error: "We couldn't read enough text from that file. Paste your resume instead.", field: "resume" };
    resumeText = resumeText.slice(0, LIMITS.paste);
    resumeLabel = file.name.slice(0, 120);
  } else {
    resumeText = v.resumeText.trim();
    if (resumeText.length < LIMITS.minResume) return { error: `Paste your full resume (at least ${LIMITS.minResume} characters).`, field: "resume" };
    resumeLabel = "Pasted resume";
  }

  let jobDescription = "";
  if (v.jdMode === "lead") {
    if (!v.jdLeadId) return { error: "Pick a lead.", field: "jd" };
    const [d] = await db
      .select({ jd: jobLeadDetails.jdText })
      .from(jobLeadDetails)
      .where(and(eq(jobLeadDetails.leadId, v.jdLeadId), eq(jobLeadDetails.userId, userId)));
    jobDescription = d?.jd?.trim() ?? "";
    if (!jobDescription) return { error: "This lead has no job description saved. Paste one instead, or open the lead and add it.", field: "jd" };
  } else if (v.jdMode === "paste") {
    // Markdown from the editor; the AI reads it as written.
    jobDescription = v.jdText.trim();
    if (jobDescription.length < LIMITS.minJd) return { error: `Paste the job description (at least ${LIMITS.minJd} characters), or choose General preparation.`, field: "jd" };
  }

  return {
    leadId,
    leadLabel,
    company,
    resumeId: v.resumeMode === "saved" ? v.resumeId : null,
    resumeSource: v.resumeMode,
    resumeLabel,
    resumeText,
    jobDescriptionSource: v.jdMode === "general" ? "none" : v.jdMode,
    jobDescription: jobDescription.slice(0, LIMITS.paste),
  };
}

export function parseForm(form: FormData): { setup: Setup; file: File | null } | { error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("setup") ?? ""));
  } catch {
    return { error: "Something went wrong. Reload the page and try again." };
  }
  const p = setupSchema.safeParse(raw);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Check the form and try again." };
  const setup = p.data;
  if (setup.industry === "Other") {
    const problem = otherError(setup.industryOther, "interview_industry");
    if (problem) return { error: problem };
    setup.industryOther = cleanOther(setup.industryOther);
  } else setup.industryOther = "";
  const f = form.get("file");
  return { setup, file: f instanceof File && f.size > 0 ? f : null };
}

/**
 * Book an AI interview (D13a). What covers it, in this order (packages spec
 * P17): the plan allowance (the Free plan's one, or one of the plan's for this
 * period), then an AI interview package credit of exactly this level and length
 * (the soonest to expire), then paying. The user's row is locked while
 * counting, so two quick bookings can't both take the last one.
 */
export async function bookAiInterview(userId: string, form: FormData): Promise<BookingResult> {
  const settings = await getModuleSettings();
  if (!aiInterviewsOpen(settings)) return { ok: false, error: "AI interviews aren't open yet." };
  const parsed = parseForm(form);
  if ("error" in parsed) return { ok: false, error: parsed.error };
  const v = parsed.setup;
  if (!settings.categories.includes(v.category)) return { ok: false, error: "Pick the kind of interview.", field: "category" };
  if (!settings.durations.includes(v.durationMin)) return { ok: false, error: "Pick one of the lengths offered." };
  const m = await material(userId, v, parsed.file);
  if ("error" in m) return { ok: false, error: m.error, field: m.field };

  const booked = await db.transaction(async (tx) => {
    const [planRow] = await tx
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
      .where(eq(user.id, userId))
      .for("update", { of: user });
    if (!planRow) return { ok: false, error: "Your session ended. Sign in again." } as Result;
    const u = { ...planRow, included: includedInterviews(planRow, planRow.planPeriod) };

    let coverage: "plan" | "free" | "pack" | "coupon" | null = null;
    let creditId: string | null = null;
    let allowancePeriodEnds: Date | null = null;
    if (u.included) {
      if (u.isFree) {
        const [{ n }] = await tx
          .select({ n: count() })
          .from(aiInterviews)
          .where(and(eq(aiInterviews.userId, userId), eq(aiInterviews.coverage, "free")));
        if (n < u.included) coverage = "free";
      } else if (u.planExpiresAt && u.planExpiresAt.getTime() > Date.now()) {
        const [{ n }] = await tx
          .select({ n: count() })
          .from(aiInterviews)
          .where(and(eq(aiInterviews.userId, userId), eq(aiInterviews.coverage, "plan"), eq(aiInterviews.allowancePeriodEnds, u.planExpiresAt)));
        if (n < u.included) {
          coverage = "plan";
          allowancePeriodEnds = u.planExpiresAt;
        }
      }
    }
    // Then a package credit of exactly this type, soonest to expire (P3, P17).
    // Locked with the user's row held, and claimed below with a guarded update.
    if (!coverage) {
      const [c] = await tx
        .select({ id: interviewCredits.id })
        .from(interviewCredits)
        .where(
          and(
            eq(interviewCredits.userId, userId),
            eq(interviewCredits.difficulty, v.difficulty),
            eq(interviewCredits.durationMin, v.durationMin),
            sql`${interviewCredits.usedAt} is null and ${interviewCredits.expiresAt} > now()`,
          ),
        )
        .orderBy(interviewCredits.expiresAt)
        .limit(1)
        .for("update", { skipLocked: true });
      if (c) {
        coverage = "pack";
        creditId = c.id;
      }
    }
    // Then a free AI interview code for this level and length (coupons spec C19:
    // only when nothing above covers it). Any other code goes on to checkout.
    let freeCode: Extract<Awaited<ReturnType<typeof claimFreeInterviewCode>>, { free: true }> | null = null;
    const listPrice = aiInterviewQuote(v.durationMin, settings.pricing[v.difficulty]).final;
    if (!coverage && v.couponCode) {
      const c = await claimFreeInterviewCode(tx, { userId, code: v.couponCode, difficulty: v.difficulty, durationMin: v.durationMin, pricePaise: listPrice });
      if (!c.ok) return { ok: false, error: c.error, field: "coupon" } as Result;
      if (c.free) {
        coverage = "coupon";
        freeCode = c;
      }
    }
    // Outside the allowance and credits: priced per minute at the level's rate, less its
    // discount (D5). The booking waits as pending_payment until it's paid.
    const quote = coverage ? null : aiInterviewQuote(v.durationMin, settings.pricing[v.difficulty]);
    if (quote && !(await aiPaymentAvailable())) return { ok: false, error: "Online payment isn't available right now. Please try again later." } as Result;
    // No payment without complete billing details (invoices spec I4): checked before anything is booked.
    if (quote && !isBillingComplete(await getUserBilling(userId))) return { ok: false, error: BILLING_NEEDED, needsBilling: true } as Result;

    const [row] = await tx
      .insert(aiInterviews)
      .values({
        userId,
        status: quote ? "pending_payment" : "ready",
        role: v.role,
        industry: v.industry,
        industryOther: v.industryOther || null,
        category: v.category,
        difficulty: v.difficulty,
        durationMin: v.durationMin,
        topics: v.topics,
        ...m,
        coverage: coverage ?? "paid",
        creditId,
        planName: coverage === "plan" ? u.planName : null,
        ...(quote ? { priceFullPaise: quote.full, pricePaise: quote.final, discountPercent: quote.percent } : {}),
        allowancePeriodEnds,
        validUntil: new Date(Date.now() + settings.bookingValidDays * 86_400_000),
        settings: settingsSnapshot(settings, v.difficulty),
      })
      .returning({ id: aiInterviews.id });
    if (creditId) {
      // Claim the credit for this booking. The guard means a credit is only ever used once.
      const claimed = await tx
        .update(interviewCredits)
        .set({ usedAt: new Date(), usedByInterviewId: row.id })
        .where(and(eq(interviewCredits.id, creditId), sql`${interviewCredits.usedAt} is null`))
        .returning({ id: interviewCredits.id });
      if (!claimed.length) throw new Error("credit was taken by another booking");
    }
    if (freeCode) {
      await recordFreeInterviewUse(tx, { ...freeCode, userId, interviewId: row.id, pricePaise: listPrice });
    }
    return { ok: true, id: row.id, pay: !!quote, usedCode: !!freeCode } as const;
  });
  if (!booked.ok) return booked;
  if ("pay" in booked && booked.pay) {
    const start = await startAiInterviewCheckout(userId, booked.id, v.couponCode);
    if (!start.ok) {
      await db.delete(aiInterviews).where(and(eq(aiInterviews.id, booked.id), eq(aiInterviews.status, "pending_payment")));
      return { ok: false, error: start.error, needsBilling: start.needsBilling, ...(start.couponError ? { field: "coupon" } : {}) };
    }
    return { ok: true, id: booked.id, checkout: start.checkout };
  }
  // Read the job description now, so the questions are ready to plan at the start.
  prepareBriefLater(booked.id);
  return { ok: true, id: booked.id, usedCode: "usedCode" in booked && booked.usedCode };
}
