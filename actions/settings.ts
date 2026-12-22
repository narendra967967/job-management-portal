"use server";

// Settings Server Actions — persist the Settings page to the DB (Milestone A2).
// The AI API key is encrypted at rest (lib/crypto); only its last 4 chars are
// ever read back to the client (via loadWorkspace).

import type { LeadRules } from "@/lib/lead-rules-model";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { getCurrentUserId, getActiveUserId } from "@/lib/current-user";
import { revokeGoogleAccess } from "@/lib/gmail";
import { storeResumeFile, readResumeFile, deleteResumeFile } from "@/lib/storage";
import {
  account as accountT,
  gmailConfig as gmailConfigT,
  gmailIngestErrors as errorsT,
  resumes as resumesT,
  user as userT,
  userSettings as settingsT,
} from "@/db/schema";
import {
  aiPromptsSchema,
  followUpsSchema,
  gmailConfigSchema,
  parseInput,
  profileSchema,
  resumeTextSchema,
  syncIntervalSchema,
  zId,
} from "@/lib/schemas";
import { z } from "zod";
import { RESUME_MAX_BYTES } from "@/lib/types";
import { resumeBytesMatch, resumeMime } from "@/lib/resume-file";
import { getFeatureAccess, getPlanLimits, PREMIUM_REQUIRED } from "@/lib/entitlements";
import { extractResumeText } from "@/lib/resume-extract";

/** What a form action answers when it's sent something that isn't a form. */
const NOT_A_FORM = "Something went wrong. Reload the page and try again.";

/** Ensure a user_settings row exists, then merge `set` into it. */
async function upsertSettings(userId: string, set: Record<string, unknown>) {
  await db
    .insert(settingsT)
    .values({ userId, ...set })
    .onConflictDoUpdate({ target: settingsT.userId, set });
}

/* ---------------- profile ---------------- */

export async function updateProfileAction(input: {
  name: string;
  mobile: string;
  country: string;
}) {
  const userId = await getCurrentUserId();
  // Email is the unique login ID and is intentionally NOT updatable here.
  const { name, mobile, country } = parseInput(profileSchema, input);
  await db
    .update(userT)
    .set({ name, mobile, country: country || null })
    .where(eq(userT.id, userId));
}

/* ---------------- follow-ups ---------------- */

export async function updateFollowUpsAction(input: {
  reminderIntervalDays: number;
  staleLeadDays: number;
  autoStatus: boolean;
  maxFollowUps: number;
  leadRules: LeadRules;
}) {
  const userId = await getActiveUserId();
  const { reminderIntervalDays, staleLeadDays, autoStatus, maxFollowUps, leadRules } = parseInput(
    followUpsSchema,
    input,
  );
  await upsertSettings(userId, {
    reminderIntervalDays,
    staleLeadDays,
    autoStatus,
    maxFollowUps,
    leadRules,
  });
}

/* ---------------- notifications ---------------- */

/** Settings → Notifications "Promotional messages" switch. Important ones can't be turned off. */
export async function setPromoOptOutAction(optOut: boolean) {
  const userId = await getCurrentUserId();
  const v = parseInput(z.boolean(), optOut);
  await upsertSettings(userId, { promoOptOut: v, promoOptOutAt: v ? new Date() : null });
}

/* ---------------- default resume ---------------- */

export async function setDefaultResumeAction(id: string) {
  const userId = await getActiveUserId();
  const resumeId = parseInput(zId, id);
  await db.transaction(async (tx) => {
    // Only one of the user's own résumés: anyone else's id changes nothing (pentest R2-L4).
    const [mine] = await tx.select({ id: resumesT.id }).from(resumesT).where(and(eq(resumesT.id, resumeId), eq(resumesT.userId, userId))).for("update");
    if (!mine) throw new Error("That item isn't there anymore. Reload the page.");
    // Exactly one default per user (also enforced by a partial unique index).
    await tx
      .update(resumesT)
      .set({ isDefault: false })
      .where(eq(resumesT.userId, userId));
    await tx
      .update(resumesT)
      .set({ isDefault: true })
      .where(and(eq(resumesT.id, resumeId), eq(resumesT.userId, userId)));
    await tx
      .insert(settingsT)
      .values({ userId, defaultResumeId: resumeId })
      .onConflictDoUpdate({
        target: settingsT.userId,
        set: { defaultResumeId: resumeId },
      });
  });
}

/** Save custom AI instruction prompts (empty string → clear = use default). */
export async function updateAiPromptsAction(input: {
  summary: string;
  draft: string;
  score: string;
}) {
  const userId = await getActiveUserId();
  const { summary, draft, score } = parseInput(aiPromptsSchema, input);
  if (!(await getFeatureAccess(userId)).customPrompts && (summary.trim() || draft.trim() || score.trim())) {
    throw new Error(PREMIUM_REQUIRED);
  }
  await upsertSettings(userId, {
    promptSummary: summary.trim() || null,
    promptDraft: draft.trim() || null,
    promptScore: score.trim() || null,
  });
}

/* ---------------- resume text (for AI fit scoring) ---------------- */

/** Read a resume's pasted text for editing in Settings. */
export async function getResumeTextAction(id: string): Promise<string> {
  const userId = await getActiveUserId();
  const resumeId = parseInput(zId, id);
  const [r] = await db
    .select({ text: resumesT.resumeText })
    .from(resumesT)
    .where(and(eq(resumesT.id, resumeId), eq(resumesT.userId, userId)));
  return r?.text ?? "";
}

/** Save a resume's pasted text. */
export async function updateResumeTextAction(id: string, text: string) {
  const userId = await getActiveUserId();
  const resumeId = parseInput(zId, id);
  const clean = parseInput(resumeTextSchema, text);
  await db
    .update(resumesT)
    .set({ resumeText: clean.trim() || null })
    .where(and(eq(resumesT.id, resumeId), eq(resumesT.userId, userId)));
}

/* ---------------- sync schedule ---------------- */

export async function updateSyncIntervalAction(hours: number) {
  const userId = await getActiveUserId();
  const h = parseInput(syncIntervalSchema, hours);
  await upsertSettings(userId, { syncIntervalHours: h });
}

/* ---------------- ingestion issues ---------------- */

export async function clearIngestErrorsAction() {
  const userId = await getActiveUserId();
  await db.delete(errorsT).where(eq(errorsT.userId, userId));
}

/* ---------------- Gmail ingestion rules ---------------- */

export async function updateGmailConfigAction(input: {
  senders: string[];
  label: string;
  subjectKeywords: string;
  lookbackDays: number;
}) {
  const userId = await getActiveUserId();
  const parsed = parseInput(gmailConfigSchema, input);
  const set = {
    senders: parsed.senders,
    label: parsed.label || null,
    subjectKeywords: parsed.subjectKeywords || null,
    lookbackDays: parsed.lookbackDays,
  };
  await db
    .insert(gmailConfigT)
    .values({ userId, ...set })
    .onConflictDoUpdate({ target: gmailConfigT.userId, set });
}

/* ---------------- Google (Gmail) connection ---------------- */

/** Unlink the user's Google account: revoke the grant at Google, then delete
 *  the stored (encrypted) tokens. */
export async function disconnectGoogleAction() {
  const userId = await getCurrentUserId();
  await revokeGoogleAccess(userId);
  await db
    .delete(accountT)
    .where(and(eq(accountT.userId, userId), eq(accountT.providerId, "google")));
}

/* ---------------- resumes ---------------- */

/**
 * Upload a résumé: store the file bytes, extract the text (used for AI
 * scoring), and create the résumé row. Accepts .pdf and .docx only.
 */
export async function uploadResumeAction(
  formData: FormData,
): Promise<{ ok: true; resumeId: string } | { ok: false; error: string }> {
  const userId = await getActiveUserId();
  // A form action sent anything but a form is refused before it's read (pentest R2-L3).
  if (!(formData instanceof FormData)) return { ok: false, error: NOT_A_FORM };
  const file = formData.get("file");
  const label = parseInput(
    z.string().trim().min(1, "Give this résumé a name.").max(120),
    formData.get("label"),
  );
  if (!(file instanceof File)) return { ok: false, error: "No file provided." };
  // Plan limit on stored résumés.
  const { resumes: maxResumes } = await getPlanLimits(userId);
  if (maxResumes != null) {
    const have = (await db.select({ id: resumesT.id }).from(resumesT).where(eq(resumesT.userId, userId))).length;
    if (have >= maxResumes) {
      return {
        ok: false,
        error: `Your plan allows ${maxResumes} résumé${maxResumes === 1 ? "" : "s"}. Delete one first, or upgrade your plan to add more.`,
      };
    }
  }
  if (file.size > RESUME_MAX_BYTES) {
    return { ok: false, error: "File must be under 5 MB." };
  }
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  if (ext !== "pdf" && ext !== "docx") {
    return { ok: false, error: "Upload a PDF or Word (.docx) file." };
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  // The name alone proves nothing: the bytes must really be a PDF or a Word file.
  if (!resumeBytesMatch(ext, bytes)) {
    return {
      ok: false,
      error: `That file isn't a real ${ext === "pdf" ? "PDF" : "Word (.docx)"} file, even though its name ends in .${ext}. Save or export it again as ${ext === "pdf" ? "a PDF" : "a .docx"} and upload that.`,
    };
  }
  let text = "";
  try {
    text = await extractResumeText(bytes, ext);
  } catch {
    // Extraction can fail on scanned/oddly-encoded files — keep the file and
    // let the user paste the text manually.
    text = "";
  }

  // From the checked format, never from what the browser says the file is.
  const contentType = resumeMime(ext);
  const [row] = await db
    .insert(resumesT)
    .values({
      userId,
      label,
      fileName: file.name,
      fileType: ext,
      sizeKb: Math.max(1, Math.round(file.size / 1024)),
      // Placeholder; set to the storage reference once the bytes are stored.
      blobUrl: "pending",
      resumeText: text || null,
      isDefault: false,
    })
    .returning({ id: resumesT.id });

  try {
    const blobUrl = await storeResumeFile({ userId, resumeId: row.id, ext, bytes, contentType });
    await db.update(resumesT).set({ blobUrl }).where(eq(resumesT.id, row.id));
  } catch {
    // Roll back the metadata row so we don't leave a dangling résumé.
    await db.delete(resumesT).where(eq(resumesT.id, row.id));
    return { ok: false, error: "Couldn't store the file. Please try again." };
  }

  return { ok: true, resumeId: row.id };
}

/** Fetch a stored résumé file for download (base64-encoded). */
export async function getResumeFileAction(id: string): Promise<
  { ok: true; fileName: string; contentType: string; base64: string } | {
    ok: false;
    error: string;
  }
> {
  const userId = await getCurrentUserId();
  const resumeId = parseInput(zId, id);
  const [meta] = await db
    .select({ fileName: resumesT.fileName, blobUrl: resumesT.blobUrl, fileType: resumesT.fileType })
    .from(resumesT)
    .where(and(eq(resumesT.id, resumeId), eq(resumesT.userId, userId)));
  if (!meta) return { ok: false, error: "Résumé not found." };

  // Ownership is checked above; the storage layer reads from wherever the row points.
  const f = await readResumeFile(meta.blobUrl, resumeId, userId);
  if (!f) return { ok: false, error: "No file stored for this résumé." };
  return {
    ok: true,
    fileName: meta.fileName,
    // From the stored format, not the type saved with older uploads (which came from the browser).
    contentType: resumeMime(meta.fileType),
    base64: f.body.toString("base64"),
  };
}

export async function renameResumeAction(id: string, label: string) {
  const userId = await getActiveUserId();
  const resumeId = parseInput(zId, id);
  const cleanLabel = parseInput(
    z.string().trim().min(1, "Give this resume a name.").max(120),
    label,
  );
  await db
    .update(resumesT)
    .set({ label: cleanLabel })
    .where(and(eq(resumesT.id, resumeId), eq(resumesT.userId, userId)));
}

export async function deleteResumeAction(id: string) {
  const userId = await getActiveUserId();
  const resumeId = parseInput(zId, id);

  // Remove the stored bytes first (best-effort); DB rows cascade below.
  const [meta] = await db
    .select({ blobUrl: resumesT.blobUrl })
    .from(resumesT)
    .where(and(eq(resumesT.id, resumeId), eq(resumesT.userId, userId)));
  if (meta?.blobUrl) await deleteResumeFile(meta.blobUrl);

  // user_settings.default_resume_id FK is ON DELETE SET NULL, so clearing the
  // default is automatic. resume_files cascades on the resumes FK.
  await db
    .delete(resumesT)
    .where(and(eq(resumesT.id, resumeId), eq(resumesT.userId, userId)));
}
