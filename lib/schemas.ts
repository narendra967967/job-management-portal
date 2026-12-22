import "server-only";

// Zod schemas for Server Action inputs (TRD §8: validate every action input
// before it touches the DB). Actions call `parseInput(schema, raw)` which throws
// a friendly Error on the first problem; the client store surfaces the message.
//
// Pure validation helpers that are also useful on the client (country list,
// email/mobile checks) stay in lib/validation.ts; this module is server-only and
// composes them into schemas.

import { z } from "zod";
import { splitMobile, validateMobile } from "@/lib/validation";
import { COUNTRY_OPTIONS } from "@/lib/geo";
import {
  MAX_BYTES_MAX,
  MAX_BYTES_MIN,
  AI_MAX_JOBS_MAX,
  AI_MAX_JOBS_MIN,
  domainWithin,
  isValidDomain,
  senderMatchDomain,
  INBOUND_PARSERS,
  type InboundParser,
} from "@/lib/email-intake-model";
import {
  CLOSE_OUTCOME_LABELS,
  CONNECTION_TYPE_LABELS,
  LEAD_STATUSES,
  OPEN_LEAD_STATUSES,
  OUTREACH_KIND_LABELS,
  REMINDER_OUTCOME_LABELS,
  RESUME_ALLOWED_EXT,
} from "@/lib/types";
import { leadRulesSchema } from "@/lib/lead-rules-model";

/* ---------------- shared primitives ---------------- */

// Every id these actions take is a UUID column, so anything else is refused here,
// not by the database with a server error (security pentest round 2, R2-L3).
export const zId = z.string().trim().uuid("That item isn't there anymore. Reload the page.");
/** User ids are Better Auth's text ids, not UUIDs. */
export const zUserId = z.string().trim().min(1, "Missing user.").max(64, "Unknown user.");
export const zEmail = z.string().trim().email("Enter a valid email address.");

/** Combined mobile string ("+91 9876543210"). Optional — "" is allowed. */
export const zMobile = z.string().trim().superRefine((raw, ctx) => {
  const { dial, national } = splitMobile(raw);
  const error = validateMobile(dial, national);
  if (error) ctx.addIssue({ code: "custom", message: error });
});

/** Whole number of days, clamped to 1–365. */
export const zDayCount = z.coerce
  .number()
  .transform((n) => {
    const r = Math.round(n);
    if (!Number.isFinite(r) || r < 1) return 1;
    return Math.min(365, r);
  });

const zEnum = <T extends readonly string[]>(values: T, msg: string) =>
  z.enum(values as unknown as [string, ...string[]], { message: msg });

/* ---------------- settings ---------------- */

// Email is the unique login ID and isn't editable from the profile form.
export const profileSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120),
  mobile: zMobile,
  // "" = not set. Must be one of the supported countries (lib/geo.ts).
  country: z
    .string()
    .trim()
    .default("")
    .refine((v) => v === "" || COUNTRY_OPTIONS.includes(v), "Pick a country from the list."),
});

export const followUpsSchema = z.object({
  reminderIntervalDays: zDayCount,
  staleLeadDays: zDayCount,
  autoStatus: z.boolean().default(true),
  maxFollowUps: z.coerce.number().int().min(0).max(5).default(2),
  leadRules: leadRulesSchema,
});

export const gmailConfigSchema = z.object({
  senders: z
    .array(z.string())
    .transform((arr) => arr.map((s) => s.trim()).filter(Boolean))
    .refine((arr) => arr.every((s) => zEmail.safeParse(s).success), {
      message: "Every sender must be a valid email address.",
    }),
  label: z.string().trim().max(200),
  subjectKeywords: z.string().trim().max(500),
  lookbackDays: z.coerce.number().int().min(0).max(3650),
}).refine((v) => v.senders.length > 0 || v.label.length > 0, {
  // Keeps Gmail reads limited to job alerts (never the whole mailbox).
  message: "Add at least one sender (or a Gmail label) so only job-alert emails are read.",
  path: ["senders"],
});


export const aiPromptsSchema = z.object({
  summary: z.string().max(8000),
  draft: z.string().max(8000),
  score: z.string().max(8000),
});

export const resumeTextSchema = z.string().max(50000);

export const syncIntervalSchema = z.coerce
  .number()
  .refine((h) => [1, 3, 6, 12, 24].includes(h), "Unsupported sync interval.");

export const resumeMetaSchema = z.object({
  label: z.string().trim().min(1, "Give this resume a name.").max(120),
  fileName: z.string().trim().min(1).max(255),
  fileType: z.enum(RESUME_ALLOWED_EXT, { message: "Unsupported file type." }),
  sizeKb: z.coerce.number().int().min(1).max(5 * 1024),
});

/* ---------------- AI actions ---------------- */

export const jdInputSchema = z.object({
  leadId: zId,
  jdText: z.string().trim().min(1, "Paste the job description first.").max(50000),
});

/** Free text pasted into the "Add with AI" tab for lead extraction. */
export const leadExtractTextSchema = z
  .string()
  .trim()
  .min(20, "Paste a bit more text so the AI has something to work with.")
  .max(20000);

export const contactTextSchema = z
  .string()
  .trim()
  .min(1, "Paste the hiring-team or referral text first.")
  .max(20000);

export const draftInputSchema = z.object({
  leadId: zId,
  contactId: zId,
  kind: zEnum(
    Object.keys(OUTREACH_KIND_LABELS),
    "Unknown outreach type.",
  ),
  resumeId: zId.optional(),
});

/** Compare an unsaved prompt with Jobtiva's on one of the user's jobs or on pasted text (no DB write). */
export const promptCompareSchema = z.object({
  kind: z.enum(["summary", "draft", "score"]),
  prompt: z.string().trim().min(1, "Write your prompt first.").max(8000, "Keep the prompt under 8,000 characters."),
  source: z.discriminatedUnion("mode", [
    z.object({
      mode: z.literal("lead"),
      leadId: zId,
      resumeId: zId.optional(),
      contactId: zId.optional(),
      messageType: z.enum(["referral-ask", "cold-outreach", "follow-up"]).optional(),
    }),
    z.object({
      mode: z.literal("text"),
      text: z.string().trim().min(1, "Add some text to compare on.").max(50000),
    }),
  ]),
});

/* ---------------- data / leads ---------------- */

/** Lead create/edit. Mirrors the job_leads + job_lead_details columns the form
 *  can set. Fields the user never sets (linkedinJobId, capturedAt,
 *  postedRelative, …) are derived server-side. The job URL is REQUIRED and is
 *  the per-user uniqueness key (repetition is rejected). */

// Only the open statuses are offered here; closing a lead (with an outcome)
// stays in the existing detail-page flow.
const OPEN_STATUS = OPEN_LEAD_STATUSES;

/** Required http(s) URL — the per-user dedupe key. */
const zRequiredUrl = z
  .string()
  .trim()
  .min(1, "Job URL is required.")
  .max(2048, "That URL is too long.")
  .refine(
    (v) => /^https?:\/\/[^\s.]+\.[^\s]+$/i.test(v),
    "Enter a valid URL starting with http:// or https://.",
  );

/** Optional inline contact captured alongside the lead. */
const zLeadContact = z.object({
  name: z.string().trim().min(1, "Contact name is required.").max(120),
  title: z.string().trim().max(120).default(""),
  // Kept lenient (matches the existing Add-contact form, which accepts
  // "linkedin.com/in/…" without a scheme).
  linkedinUrl: z.string().trim().max(2048).default(""),
  connectionType: zEnum(
    Object.keys(CONNECTION_TYPE_LABELS),
    "Unknown connection type.",
  ),
});

// Core fields shared by create and edit. Status is intentionally NOT here —
// create adds it (open statuses only); edit leaves status to its own control so
// editing details can't accidentally reopen a closed/archived lead.
const leadCoreShape = {
  title: z.string().trim().min(1, "Job title is required.").max(200),
  company: z.string().trim().min(1, "Company is required.").max(200),
  location: z.string().trim().min(1, "Location is required.").max(200),
  remote: z.boolean().default(false),
  jobUrl: zRequiredUrl,
  tags: z
    .array(z.string())
    .default([])
    .transform((arr) =>
      [...new Set(arr.map((s) => s.trim()).filter(Boolean))].slice(0, 15),
    )
    .refine(
      (arr) => arr.every((t) => t.length <= 40),
      "Each tag must be 40 characters or fewer.",
    ),
  jdText: z.string().trim().max(50000).default(""),
} as const;

export const createLeadSchema = z.object({
  ...leadCoreShape,
  status: zEnum(OPEN_STATUS, "Pick a valid status.").default("new"),
  topChoice: z.boolean().default(false),
  contact: zLeadContact.optional(),
});

// Edit ignores any extra keys (e.g. a status carried by the shared form value).
export const editLeadSchema = z.object(leadCoreShape);

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type EditLeadInput = z.infer<typeof editLeadSchema>;

/** Permanently delete a set of leads — 1..500 ids. */
export const deleteLeadsSchema = z
  .array(zId)
  .min(1, "Select at least one lead.")
  .max(500);

/** AI fit-scoring of a lead against a resume. */
export const scoreFitSchema = z.object({
  leadId: zId,
  resumeId: zId,
});

/** Change a lead's pipeline status (+ outcome when closing). */
export const leadStatusSchema = z.object({
  leadId: zId,
  status: zEnum(LEAD_STATUSES, "Unknown status."),
  closeOutcome: zEnum(Object.keys(CLOSE_OUTCOME_LABELS), "Unknown outcome.").nullable(),
});

/** Move many leads at once (the Select bar on Leads and the board). Only the
 *  three triage moves; closing needs an outcome. 1..500 ids per call. */
export const bulkLeadStatusSchema = z
  .object({
    ids: z.array(zId).min(1, "Select at least one lead.").max(500, "Up to 500 leads at a time."),
    status: zEnum(["shortlisted", "discarded", "closed"], "Unknown status."),
    closeOutcome: zEnum(Object.keys(CLOSE_OUTCOME_LABELS), "Unknown outcome.").nullable(),
  })
  .refine((v) => v.status !== "closed" || v.closeOutcome !== null, { message: "Pick how these jobs ended." });

/** Undo a bulk move: each lead goes back to where it was, if it's still where we put it. */
export const bulkUndoSchema = z.object({
  to: zEnum(["shortlisted", "discarded", "closed"], "Unknown status."),
  moves: z
    .array(z.object({ leadId: zId, from: zEnum(LEAD_STATUSES, "Unknown status.") }))
    .min(1)
    .max(500),
});


/** Star / unstar a lead as a Top Choice. */
export const topChoiceSchema = z.object({
  leadId: zId,
  topChoice: z.boolean(),
});

/* ---------------- contacts / outreach / reminders / tasks ---------------- */

const contactFields = {
  name: z.string().trim().min(1, "Contact name is required.").max(120),
  title: z.string().trim().max(120).default(""),
  // Lenient on purpose: the form accepts "linkedin.com/in/…" without a scheme.
  linkedinUrl: z.string().trim().max(2048).default(""),
  connectionType: zEnum(Object.keys(CONNECTION_TYPE_LABELS), "Unknown connection type."),
};

export const addContactSchema = z.object({
  leadId: zId,
  ...contactFields,
  aiParsed: z.boolean().default(false),
});

export const updateContactSchema = z.object(contactFields);

/**
 * The viewer's IANA time zone (e.g. "Asia/Kolkata"), sent by the client so the
 * server can turn a due timestamp into the user's local calendar day. Falls
 * back to UTC when absent.
 */
const zTimeZone = z
  .string()
  .trim()
  .max(64)
  .refine((v) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: v });
      return true;
    } catch {
      return false;
    }
  }, "Unknown time zone.")
  .default("UTC");

export const markSentSchema = z.object({
  leadId: zId,
  contactId: zId,
  kind: zEnum(Object.keys(OUTREACH_KIND_LABELS), "Unknown outreach type."),
  channel: z.string().trim().min(1).max(40),
  draftBody: z.string().trim().min(1, "The message is empty.").max(20000),
  timeZone: zTimeZone,
});

/** A date or date-time string ("2026-10-14" or an ISO timestamp) that parses. */
const zDateish = z
  .string()
  .trim()
  .refine(
    (v) => /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v)),
    "Enter a valid date.",
  );

export const addReminderSchema = z.object({
  leadId: zId,
  dueDate: zDateish,
  label: z.string().trim().max(200).default(""),
  outreachMessageId: zId.nullable().default(null),
  timeZone: zTimeZone,
});

export const reminderOutcomeSchema = z.object({
  id: zId,
  outcome: zEnum(Object.keys(REMINDER_OUTCOME_LABELS), "Unknown reminder outcome."),
  timeZone: zTimeZone,
});

export const snoozeReminderSchema = z.object({
  id: zId,
  newDueDate: zDateish,
  timeZone: zTimeZone,
});

/* ---------------- email intake (admin) ---------------- */

export const intakeSettingsSchema = z.object({
  forwardingEnabled: z.boolean(),
  maxBytes: z.coerce
    .number()
    .int()
    .min(MAX_BYTES_MIN, `Max email size must be at least ${MAX_BYTES_MIN / 1024} KB.`)
    .max(MAX_BYTES_MAX, `Max email size can't exceed ${MAX_BYTES_MAX / (1024 * 1024)} MB.`),
  aiMaxJobs: z.coerce
    .number()
    .int("Max jobs per email must be a whole number.")
    .min(AI_MAX_JOBS_MIN, `Max jobs per email must be at least ${AI_MAX_JOBS_MIN}.`)
    .max(AI_MAX_JOBS_MAX, `Max jobs per email can't exceed ${AI_MAX_JOBS_MAX}.`),
});

export const gmailSwitchSchema = z.object({ enabled: z.boolean() });

export const inboundSenderSchema = z
  .object({
    match: z.string().trim().toLowerCase().min(3).max(254),
    signingDomain: z.string().trim().toLowerCase().min(3).max(253),
    parser: zEnum(INBOUND_PARSERS as [InboundParser, ...InboundParser[]], "Unknown reader."),
    enabled: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    const md = senderMatchDomain(v.match);
    if (!md) {
      ctx.addIssue({ code: "custom", path: ["match"], message: "Enter an email address or *@domain (e.g. *@naukri.com)." });
      return;
    }
    if (!isValidDomain(v.signingDomain)) {
      ctx.addIssue({ code: "custom", path: ["signingDomain"], message: "Enter a domain like linkedin.com." });
      return;
    }
    if (!domainWithin(md, v.signingDomain)) {
      ctx.addIssue({
        code: "custom",
        path: ["signingDomain"],
        message: `The sender's domain (${md}) must be ${v.signingDomain} or one of its subdomains.`,
      });
    }
  });

export type InboundSenderInput = z.infer<typeof inboundSenderSchema>;

/* ---------------- helper ---------------- */

/** Parse `raw` with `schema`, throwing the first issue's message as an Error. */
export function parseInput<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new Error(result.error.issues[0]?.message ?? "Invalid input.");
  }
  return result.data;
}

/** Set or clear when the real interview is (lead ↔ interview link, item 7). */
export const interviewDateSchema = z.object({
  leadId: zId,
  // An instant (ISO with offset). Not in the past, and not absurdly far ahead.
  at: z
    .string()
    .datetime({ offset: true, message: "Pick a date and time." })
    .refine((v) => new Date(v).getTime() > Date.now() - 5 * 60_000, "Pick a date and time that hasn't passed yet.")
    .refine((v) => new Date(v).getTime() < Date.now() + 2 * 365 * 86_400_000, "Pick a date within the next two years.")
    .nullable(),
  timeZone: zTimeZone,
});

/** The resume a lead is worked with (null = the user's default). */
export const leadResumeSchema = z.object({
  leadId: zId,
  resumeId: zId.nullable(),
});
