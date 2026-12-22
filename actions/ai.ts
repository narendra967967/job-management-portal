"use server";

// AI Server Actions (Milestone C) — real summaries / contact structuring /
// outreach drafting via the user's configured provider + key (lib/ai). Each
// returns a serializable result so the client can show a friendly error (e.g.
// when no API key is set in Settings). Scoped to the current user.

import { and, eq } from "drizzle-orm";
import { advanceLeadStatus, type AutoStatusChange } from "@/lib/auto-status";
import { getLeadRules } from "@/lib/lead-rules";
import { touchLead } from "@/lib/auto-status";
import { db } from "@/lib/db";
import { careerBriefFor } from "@/lib/career-data";
import { getActiveUserId } from "@/lib/current-user";
import { withAiActionLimit } from "@/lib/ai-action-limits";
import { FIT_JD_CHARS, draftContext, fitScoreContext, fitScoreSystem, parseFitScore } from "@/lib/ai-contexts";
import { getFeatureAccess, PREMIUM_REQUIRED } from "@/lib/entitlements";
import { getAiAllowance } from "@/lib/ai-allowance";
import { AI_LIMIT_MESSAGES, aiUsedPercent, aiUserMessage, featureGroup } from "@/lib/central-ai-model";
import type { CompareSide } from "@/lib/prompt-compare-model";
import type { z } from "zod";
import {
  aiComplete,
  aiCompleteVision,
  type VisionImage,
} from "@/lib/ai";
import {
  DEFAULT_SUMMARY_PROMPT,
  DEFAULT_DRAFT_PROMPT,
  DEFAULT_SCORE_PROMPT,
} from "@/lib/ai-prompts";
import {
  contactTextSchema,
  draftInputSchema,
  jdInputSchema,
  leadExtractTextSchema,
  parseInput,
  promptCompareSchema,
  scoreFitSchema,
} from "@/lib/schemas";
import {
  appAiConfig,
  contacts as contactsT,
  fitScores as fitScoresT,
  jobLeadDetails as detailsT,
  jobLeads as leadsT,
  resumes as resumesT,
  userSettings as settingsT,
} from "@/db/schema";
import {
  CONNECTION_TYPE_LABELS,
  OUTREACH_KIND_LABELS,
  type ConnectionType,
  type OutreachKind,
} from "@/lib/types";

/** What a form action answers when it's sent something that isn't a form. */
const NOT_A_FORM = "Something went wrong. Reload the page and try again.";

/** A failed AI call in plain words (central AI): never the provider's error text. */
function friendly(err: unknown): string {
  return aiUserMessage(err);
}

type PromptKind = "summary" | "draft" | "score";

/**
 * Resolve the system prompt for an AI operation: the user's own prompt wins; if
 * they haven't set one, fall back to the admin-configured default (Settings → AI,
 * app_ai_config); finally the built-in default. Lets the admin set org-wide
 * defaults that users can still override.
 */
async function effectivePrompt(userId: string, kind: PromptKind): Promise<string> {
  const [own] = await db
    .select({
      summary: settingsT.promptSummary,
      draft: settingsT.promptDraft,
      score: settingsT.promptScore,
    })
    .from(settingsT)
    .where(eq(settingsT.userId, userId));
  const ownPrompt = (kind === "summary" ? own?.summary : kind === "draft" ? own?.draft : own?.score)?.trim();
  // A saved custom prompt applies only while the plan includes custom prompts.
  if (ownPrompt && (await getFeatureAccess(userId)).customPrompts) return ownPrompt;
  return jobtivaPrompt(kind);
}

/** What a user gets without a prompt of their own: the admin default, else the built-in. */
async function jobtivaPrompt(kind: PromptKind): Promise<string> {
  const [admin] = await db
    .select({
      summary: appAiConfig.defaultPromptSummary,
      draft: appAiConfig.defaultPromptDraft,
      score: appAiConfig.defaultPromptScore,
    })
    .from(appAiConfig)
    .limit(1);
  const adminPrompt = (kind === "summary" ? admin?.summary : kind === "draft" ? admin?.draft : admin?.score)?.trim();
  if (adminPrompt) return adminPrompt;

  return kind === "summary"
    ? DEFAULT_SUMMARY_PROMPT
    : kind === "draft"
      ? DEFAULT_DRAFT_PROMPT
      : DEFAULT_SCORE_PROMPT;
}

/* ---------------- Save JD only (FR-3.1) — no AI ---------------- */

export async function saveJdAction(
  leadId: string,
  jdText: string,
): Promise<{ ok: true; autoStatus: AutoStatusChange | null } | { ok: false; error: string }> {
  const userId = await getActiveUserId();
  let text: string;
  try {
    ({ leadId, jdText: text } = parseInput(jdInputSchema, { leadId, jdText }));
  } catch (err) {
    return { ok: false, error: friendly(err) };
  }

  const [lead] = await db
    .select({ id: leadsT.id })
    .from(leadsT)
    .where(and(eq(leadsT.id, leadId), eq(leadsT.userId, userId)));
  if (!lead) return { ok: false, error: "Lead not found." };

  await db
    .insert(detailsT)
    .values({ leadId, userId, jdText: text })
    .onConflictDoUpdate({ target: detailsT.leadId, set: { jdText: text } });
  await touchLead(userId, leadId);
  // Saving a JD means you're looking into this job → Shortlisted.
  const autoStatus = await advanceLeadStatus(db, userId, leadId, "shortlisted", "you saved the job description");
  return { ok: true, autoStatus };
}

/* ---------------- JD summary (FR-3.3) — stores JD + summary ---------------- */

export async function summarizeJdAction(
  leadId: string,
  jdText: string,
): Promise<
  | { ok: true; summary: string; autoStatus: AutoStatusChange | null }
  | { ok: false; error: string; autoStatus?: AutoStatusChange | null }
> {
  const userId = await getActiveUserId();
  let text: string;
  try {
    ({ leadId, jdText: text } = parseInput(jdInputSchema, { leadId, jdText }));
  } catch (err) {
    return { ok: false, error: friendly(err) };
  }

  const [lead] = await db
    .select({ id: leadsT.id })
    .from(leadsT)
    .where(and(eq(leadsT.id, leadId), eq(leadsT.userId, userId)));
  if (!lead) return { ok: false, error: "Lead not found." };

  // Persist the pasted JD immediately (FR-3.1/3.3) so it's saved to this lead
  // even if the AI summary fails (e.g. no API key). Keep any existing summary.
  await db
    .insert(detailsT)
    .values({ leadId, userId, jdText: text })
    .onConflictDoUpdate({ target: detailsT.leadId, set: { jdText: text } });
  await touchLead(userId, leadId);
  // The JD is saved either way → Shortlisted (reported even if the AI fails).
  const autoStatus = await advanceLeadStatus(db, userId, leadId, "shortlisted", "you saved the job description");

  try {
    const system = await effectivePrompt(userId, "summary");
    const summary = await aiComplete(userId, system, text, 300, { feature: "lead_summary" });
    await db
      .update(detailsT)
      .set({ aiSummary: summary })
      .where(eq(detailsT.leadId, leadId));
    return { ok: true, summary, autoStatus };
  } catch (err) {
    return { ok: false, error: friendly(err), autoStatus };
  }
}

/* ---------------- Structure pasted contact text (FR-3.2) ------------------- */

export interface ParsedContact {
  name: string;
  title: string;
  linkedinUrl: string;
  connectionType: ConnectionType;
}

const CONNECTION_TYPES = Object.keys(CONNECTION_TYPE_LABELS) as ConnectionType[];

export async function structureContactAction(
  pastedText: string,
): Promise<{ ok: true; contact: ParsedContact } | { ok: false; error: string }> {
  const userId = await getActiveUserId();
  let text: string;
  try {
    text = parseInput(contactTextSchema, pastedText);
  } catch (err) {
    return { ok: false, error: friendly(err) };
  }

  try {
    const raw = await aiComplete(
      userId,
      'Extract a single contact from pasted LinkedIn hiring-team/referral text. Reply with ONLY minified JSON: {"name","title","linkedinUrl","connectionType"}. connectionType must be one of: recruiter, referral, hiring-manager, other. Use "" for any unknown field.',
      text,
      200,
      { feature: "contact_parse" },
    );
    const json = raw.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    const parsed = JSON.parse(json) as Partial<ParsedContact>;
    const connectionType = CONNECTION_TYPES.includes(
      parsed.connectionType as ConnectionType,
    )
      ? (parsed.connectionType as ConnectionType)
      : "other";
    return {
      ok: true,
      contact: {
        name: (parsed.name ?? "").toString(),
        title: (parsed.title ?? "").toString(),
        linkedinUrl: (parsed.linkedinUrl ?? "").toString(),
        connectionType,
      },
    };
  } catch (err) {
    if (err instanceof SyntaxError) {
      return {
        ok: false,
        error: "Couldn't parse that automatically. Please fill in the fields by hand.",
      };
    }
    return { ok: false, error: friendly(err) };
  }
}

/* ---------------- Draft outreach (FR-4.1 / FR-4.2) ------------------------- */

type Built = { ok: true; message: string } | { ok: false; error: string };

/** The user's own job, contact and résumé as an outreach draft request (also used by prompt comparison). */
async function draftMessage(
  userId: string,
  input: { leadId: string; contactId: string; kind: OutreachKind; resumeId?: string },
): Promise<Built> {
  const [lead] = await db
    .select({ title: leadsT.title, company: leadsT.company })
    .from(leadsT)
    .where(and(eq(leadsT.id, input.leadId), eq(leadsT.userId, userId)));
  if (!lead) return { ok: false, error: "Lead not found." };

  const [contact] = await db
    .select({
      name: contactsT.name,
      title: contactsT.title,
      connectionType: contactsT.connectionType,
    })
    .from(contactsT)
    .where(and(eq(contactsT.id, input.contactId), eq(contactsT.userId, userId)));
  if (!contact) return { ok: false, error: "Contact not found." };

  const [detail] = await db
    .select({ jdText: detailsT.jdText, aiSummary: detailsT.aiSummary })
    .from(detailsT)
    .where(and(eq(detailsT.leadId, input.leadId), eq(detailsT.userId, userId)));

  const jd = detail?.aiSummary || detail?.jdText || "(no job description saved yet)";

  const [resume] = input.resumeId
    ? await db
        .select({ label: resumesT.label, text: resumesT.resumeText })
        .from(resumesT)
        .where(and(eq(resumesT.id, input.resumeId), eq(resumesT.userId, userId)))
    : [];
  const career = await careerBriefFor(userId, { includeSummary: true });

  return {
    ok: true,
    message: draftContext({
      messageType: OUTREACH_KIND_LABELS[input.kind],
      recipientName: contact.name,
      recipientTitle: contact.title,
      connection: CONNECTION_TYPE_LABELS[contact.connectionType],
      title: lead.title,
      company: lead.company,
      jobContext: jd,
      resume: resume ? { label: resume.label, text: resume.text ?? "" } : null,
      career,
    }),
  };
}

/** The user's own job and résumé as a fit score request (also used by prompt comparison). */
async function fitScoreMessage(userId: string, leadId: string, resumeId: string): Promise<Built> {
  const [lead] = await db
    .select({ title: leadsT.title, company: leadsT.company })
    .from(leadsT)
    .where(and(eq(leadsT.id, leadId), eq(leadsT.userId, userId)));
  if (!lead) return { ok: false, error: "Lead not found." };

  const [detail] = await db
    .select({ jdText: detailsT.jdText, aiSummary: detailsT.aiSummary })
    .from(detailsT)
    .where(and(eq(detailsT.leadId, leadId), eq(detailsT.userId, userId)));
  // Score against the full job description, not the short summary, so no
  // requirement is lost (owner, November 29, 2026). Capped like salary insight.
  const jd = (detail?.jdText?.trim() || detail?.aiSummary?.trim())?.slice(0, FIT_JD_CHARS);
  if (!jd) {
    return { ok: false, error: "Add a job description for this lead first." };
  }

  const [resume] = await db
    .select({ label: resumesT.label, text: resumesT.resumeText })
    .from(resumesT)
    .where(and(eq(resumesT.id, resumeId), eq(resumesT.userId, userId)));
  if (!resume) return { ok: false, error: "Resume not found." };
  const resumeText = resume.text?.trim();
  if (!resumeText) {
    return { ok: false, error: `Add the résumé text for "${resume.label}" in Settings → Resumes first.` };
  }
  const career = await careerBriefFor(userId);
  return { ok: true, message: fitScoreContext({ title: lead.title, company: lead.company, jd, resumeLabel: resume.label, resumeText, career }) };
}


export async function draftOutreachAction(input: {
  leadId: string;
  contactId: string;
  kind: OutreachKind;
  resumeId?: string;
}): Promise<{ ok: true; draft: string } | { ok: false; error: string }> {
  const userId = await getActiveUserId();
  if (!(await getFeatureAccess(userId)).aiDrafts) return { ok: false, error: PREMIUM_REQUIRED };
  try {
    input = parseInput(draftInputSchema, input) as typeof input;
  } catch (err) {
    return { ok: false, error: friendly(err) };
  }

  const built = await draftMessage(userId, input);
  if (!built.ok) return built;
  const context = built.message;

  return withAiActionLimit(userId, "outreach_draft", input.leadId, async () => {
    try {
      const system = await effectivePrompt(userId, "draft");
      const draft = await aiComplete(userId, system, context, 500, { feature: "outreach_draft" });
      return { ok: true as const, draft };
    } catch (err) {
      return { ok: false as const, error: friendly(err) };
    }
  });
}

/* ---------------- Fit scoring (FR — AI, on demand) ------------------------ */

// Score a lead against a resume with the configured AI provider and cache the
// result. Never runs automatically — triggered by the user's Calculate/Rescore
// button — because it spends tokens per call.
export async function scoreFitAction(
  leadId: string,
  resumeId: string,
): Promise<
  | { ok: true; score: number; rationale: string; autoStatus: AutoStatusChange | null }
  | { ok: false; error: string }
> {
  const userId = await getActiveUserId();
  let input: { leadId: string; resumeId: string };
  try {
    input = parseInput(scoreFitSchema, { leadId, resumeId });
  } catch (err) {
    return { ok: false, error: friendly(err) };
  }

  const built = await fitScoreMessage(userId, input.leadId, input.resumeId);
  if (!built.ok) return built;

  // Limited per job, whichever résumé is picked.
  return withAiActionLimit(userId, "fit_score", input.leadId, async (): Promise<
    { ok: true; score: number; rationale: string; autoStatus: AutoStatusChange | null } | { ok: false; error: string }
  > => {
  try {
    const base = await effectivePrompt(userId, "score");
    // Enforce a parseable output regardless of the (possibly custom) prompt.
    const system = fitScoreSystem(base);
    const raw = await aiComplete(userId, system, built.message, 300, { feature: "fit_score" });
    const parsedScore = parseFitScore(raw);
    if (!parsedScore) {
      return {
        ok: false,
        error:
          "Couldn't read a score from the AI response. Try again, or adjust the score prompt.",
      };
    }
    const { score, rationale } = parsedScore;

    await db
      .insert(fitScoresT)
      .values({
        userId,
        leadId: input.leadId,
        resumeId: input.resumeId,
        score,
        rationale: rationale || null,
      })
      .onConflictDoUpdate({
        target: [fitScoresT.userId, fitScoresT.leadId, fitScoresT.resumeId],
        set: { score, rationale: rationale || null },
      });

    // A good score means it's worth pursuing → Shortlisted. While the strong-fit
    // rule is on, a score below its limit leaves the job where it is.
    const { strongFit } = await getLeadRules(userId);
    const autoStatus =
      strongFit.on && score < strongFit.score
        ? null
        : await advanceLeadStatus(db, userId, input.leadId, "shortlisted", `your resume scored ${score} for this job`);
    return { ok: true, score, rationale, autoStatus };
  } catch (err) {
    return { ok: false, error: friendly(err) };
  }
  });
}

/* ---------------- Lead extraction (Add-lead "Add with AI" tab) ------------ */

/** Lead fields the AI extractor fills into the manual Add-lead form. */
export interface ExtractedLead {
  title: string;
  company: string;
  location: string;
  remote: boolean;
  jobUrl: string;
  tags: string[];
  jdText: string;
}

const LEAD_EXTRACT_SYSTEM = [
  "You extract a single job lead from the content provided (a job posting, an",
  "email, or a screenshot of one).",
  'Reply with ONLY minified JSON, no markdown fences, matching exactly:',
  '{"title":"","company":"","location":"","remote":false,"jobUrl":"","tags":[],"jdText":""}',
  "- title: the job title.",
  "- company: the hiring company.",
  "- location: city / region, else \"\".",
  "- remote: true ONLY if the role is explicitly remote.",
  "- jobUrl: the application / posting URL if visibly present, else \"\".",
  "- tags: up to 6 short skill or seniority keywords.",
  "- jdText: the job description copied WORD FOR WORD — every section (about the",
  "  role, responsibilities, requirements, benefits…) in its original order and",
  "  wording. Never summarize, shorten, rephrase or translate it. Leave out only",
  "  what isn't part of the posting: site navigation, buttons (Apply, Save…), other",
  "  job listings, ads, email headers/footers. Keep the line breaks; put headings on",
  "  their own line and write list items as \"- \" lines. Plain text only — no",
  "  bold (**), headings (#) or other Markdown. \"\" if there is none.",
  "  On job-board pages (LinkedIn etc.) the posting is the \"About the job\" text;",
  "  leave out the site's extras — AI/premium tips, applicant statistics, company",
  "  insights and hiring trends, \"About the company\", \"More jobs\"/similar jobs.",
  "- Copy only text you can actually read. If some text is too small or blurry to",
  "  read, leave it out. NEVER fill in typical or plausible job-description wording",
  "  that isn't visibly there — a shorter, true jdText is always better.",
  'Use "", [] or false for anything not present. Never invent values.',
].join("\n");

// Reply budgets: the JD comes back word for word, so leave room for a long one
// (pasted text is capped at 20,000 characters ≈ 5,000 tokens).
const EXTRACT_TEXT_MAX_TOKENS = 8000;
const EXTRACT_IMAGE_MAX_TOKENS = 6000;

// Accepted screenshot types + size caps for the image path. A long screenshot
// arrives as several slices (lib/screenshot-tiles.ts), top to bottom.
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const IMAGE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB each
const IMAGE_MAX_COUNT = 14; // keep in step with MAX_SLICES

/** Strip Markdown emphasis / heading markers the model sometimes adds to the
 *  JD; keep the wording, line breaks and "- " bullets. */
function plainJd(s: string): string {
  return s
    .split("\n")
    .map((l) => l.replace(/^#{1,6}\s+/, "").replace(/\*{2,}|__/g, ""))
    .join("\n")
    .trim();
}

/** Coerce the model's JSON into a safe ExtractedLead (bad shapes → empties). */
function sanitizeExtracted(raw: string): ExtractedLead {
  const json = raw.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const p = JSON.parse(json) as Partial<Record<keyof ExtractedLead, unknown>>;
  const str = (v: unknown) => (v == null ? "" : String(v)).trim();
  const tags = Array.isArray(p.tags)
    ? [...new Set(p.tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 6)
    : [];
  return {
    title: str(p.title).slice(0, 200),
    company: str(p.company).slice(0, 200),
    location: str(p.location).slice(0, 200),
    remote: p.remote === true || String(p.remote).toLowerCase() === "true",
    jobUrl: str(p.jobUrl).slice(0, 2048),
    tags,
    jdText: plainJd(str(p.jdText)).slice(0, 50000),
  };
}

function extractFailure(err: unknown): { ok: false; error: string } {
  if (err instanceof SyntaxError) {
    return {
      ok: false,
      error:
        "Couldn't read the details from that. Try clearer text or a clearer image, or fill in the form by hand.",
    };
  }
  return { ok: false, error: friendly(err) };
}

/** Add with AI: refuse up front once the plan's AI allowance is used up (central AI D11). */
async function aiAddBlocked(userId: string): Promise<string | null> {
  const a = await getAiAllowance(userId);
  return a.blocked ? AI_LIMIT_MESSAGES[a.blocked] : null;
}

/** Extract lead fields from a pasted paragraph / job description. */
export async function extractLeadFromTextAction(
  text: string,
): Promise<{ ok: true; lead: ExtractedLead } | { ok: false; error: string }> {
  const userId = await getActiveUserId();
  const blocked = await aiAddBlocked(userId);
  if (blocked) return { ok: false, error: blocked };
  let clean: string;
  try {
    clean = parseInput(leadExtractTextSchema, text);
  } catch (err) {
    return { ok: false, error: friendly(err) };
  }
  return withAiActionLimit(userId, "add_with_ai", null, async () => {
    try {
      // Temperature 0: copying, not writing.
      const raw = await aiComplete(userId, LEAD_EXTRACT_SYSTEM, clean, EXTRACT_TEXT_MAX_TOKENS, {
        temperature: 0,
        feature: "add_with_ai",
      });
      return { ok: true as const, lead: sanitizeExtracted(raw) };
    } catch (err) {
      return extractFailure(err);
    }
  });
}

/** Extract lead fields from a pasted / uploaded screenshot (vision model). */
export async function extractLeadFromImageAction(
  formData: FormData,
): Promise<{ ok: true; lead: ExtractedLead } | { ok: false; error: string }> {
  const userId = await getActiveUserId();
  // A form action sent anything but a form is refused before it's read (pentest R2-L3).
  if (!(formData instanceof FormData)) return { ok: false, error: NOT_A_FORM };
  const blocked = await aiAddBlocked(userId);
  if (blocked) return { ok: false, error: blocked };

  const files = formData.getAll("image").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) {
    return { ok: false, error: "Add an image to extract from." };
  }
  if (files.length > IMAGE_MAX_COUNT) {
    return { ok: false, error: "That screenshot is too long. Crop it to the job post." };
  }
  if (files.some((f) => !IMAGE_TYPES.includes(f.type))) {
    return { ok: false, error: "Use a PNG, JPEG, or WebP image." };
  }
  if (files.some((f) => f.size > IMAGE_MAX_BYTES)) {
    return { ok: false, error: "Image is too large (max 5 MB)." };
  }

  const images: VisionImage[] = await Promise.all(
    files.map(async (f) => ({
      base64: Buffer.from(await f.arrayBuffer()).toString("base64"),
      mimeType: f.type,
    })),
  );
  const prompt =
    images.length === 1
      ? "Extract the job lead from this screenshot."
      : `These ${images.length} images are consecutive slices of ONE long screenshot, in order from top to bottom. Neighboring slices overlap a little — include overlapping lines only once. Extract the job lead from the whole screenshot.`;

  // Text and screenshots share one daily limit.
  return withAiActionLimit(userId, "add_with_ai", null, async () => {
    try {
      const raw = await aiCompleteVision(
        userId,
        LEAD_EXTRACT_SYSTEM,
        prompt,
        images,
        EXTRACT_IMAGE_MAX_TOKENS,
        { feature: "add_with_ai_image" },
      );
      return { ok: true as const, lead: sanitizeExtracted(raw) };
    } catch (err) {
      return extractFailure(err);
    }
  });
}

/* ---------------- Prompt preview / test (no DB write) --------------------- */

// Settings → AI prompts → Compare: the user's unsaved prompt beside what they'd
// get without it (the admin default, else the built-in), on one of their own
// jobs or on pasted text. Only the outputs are shown, never Jobtiva's prompt.
// Built exactly like the real feature, on its model; nothing is saved and no
// rule runs. A plan feature (custom prompts); one comparison is one of the
// day's prompt comparisons, and both calls count toward the AI allowance.
const FEATURE_FOR = { summary: "lead_summary", draft: "outreach_draft", score: "fit_score" } as const;
const MAX_TOKENS_FOR = { summary: 300, draft: 500, score: 300 } as const;

export async function comparePromptAction(
  input: unknown,
): Promise<{ ok: true; mine: CompareSide; jobtiva: CompareSide } | { ok: false; error: string }> {
  const userId = await getActiveUserId();
  if (!(await getFeatureAccess(userId)).customPrompts) return { ok: false, error: PREMIUM_REQUIRED };
  let p: z.infer<typeof promptCompareSchema>;
  try {
    p = parseInput(promptCompareSchema, input);
  } catch (err) {
    return { ok: false, error: friendly(err) };
  }

  let message: string;
  const src = p.source;
  if (src.mode === "text") {
    message = src.text;
  } else if (p.kind === "summary") {
    const [detail] = await db
      .select({ jdText: detailsT.jdText })
      .from(detailsT)
      .where(and(eq(detailsT.leadId, src.leadId), eq(detailsT.userId, userId)));
    if (!detail?.jdText?.trim()) return { ok: false, error: "This job has no description yet. Pick another job or paste text." };
    message = detail.jdText;
  } else if (p.kind === "score") {
    if (!src.resumeId) return { ok: false, error: "Pick a résumé to score against." };
    const built = await fitScoreMessage(userId, src.leadId, src.resumeId);
    if (!built.ok) return built;
    message = built.message;
  } else {
    if (!src.contactId) return { ok: false, error: "Pick a contact on this job, or paste text." };
    const built = await draftMessage(userId, {
      leadId: src.leadId,
      contactId: src.contactId,
      kind: src.messageType ?? "cold-outreach",
      resumeId: src.resumeId,
    });
    if (!built.ok) return built;
    message = built.message;
  }

  const kind = p.kind;
  const theirs = await jobtivaPrompt(kind);
  const run = async (prompt: string): Promise<CompareSide> => {
    const started = Date.now();
    try {
      const raw = await aiComplete(userId, kind === "score" ? fitScoreSystem(prompt) : prompt, message, MAX_TOKENS_FOR[kind], {
        feature: "prompt_test",
        group: featureGroup(FEATURE_FOR[kind]),
      });
      const ms = Date.now() - started;
      if (kind !== "score") return { ok: true, text: raw, ms };
      const s = parseFitScore(raw);
      return s ? { ok: true, text: s.rationale, score: s.score, ms } : { ok: false, error: "No score could be read from the reply." };
    } catch (err) {
      return { ok: false, error: friendly(err) };
    }
  };

  return withAiActionLimit(userId, "prompt_test", null, async () => {
    const [mine, jobtiva] = await Promise.all([run(p.prompt), run(theirs)]);
    // Both failing (AI down, allowance used up) gives the try back.
    if (!mine.ok && !jobtiva.ok) return { ok: false as const, error: mine.error };
    return { ok: true as const, mine, jobtiva };
  });
}

/** The user's AI allowance for the Add lead dialog: the message when it's used
 *  up, or the larger share used (today or this month) when it's running low. */
export async function getAiAllowanceAction(): Promise<{ blocked: string | null; percent: number | null }> {
  const a = await getAiAllowance(await getActiveUserId());
  if (a.blocked) return { blocked: AI_LIMIT_MESSAGES[a.blocked], percent: 100 };
  const pcts = [aiUsedPercent(a.today.used, a.today.limit), aiUsedPercent(a.month.used, a.month.limit)].filter((p): p is number => p !== null);
  return { blocked: null, percent: pcts.length ? Math.max(...pcts) : null };
}
