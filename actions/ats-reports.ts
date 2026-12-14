"use server";

// ATS Check and Report: start a check, try a failed one again, delete reports.
// Every action works on the signed-in user's own data only.

import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getActiveUserId } from "@/lib/current-user";
import { jobLeadDetails, jobLeads, resumes } from "@/db/schema";
import { aiAvailable } from "@/lib/ai";
import { AI_UNAVAILABLE_MESSAGE } from "@/lib/central-ai-model";
import { readResumeUpload } from "@/lib/ats-reports/upload";
import { ATS_FORM_LIMITS as L, ATS_REPORTS_PATH } from "@/lib/ats-reports/model";
import { atsReportJob, deleteAtsReports, latestScoreByResume, reserveAtsReport, runReservedAtsReport } from "@/lib/ats-reports/data";
import { runBasicChecks } from "@/lib/ats-reports/basic-checks";

type Start = { ok: true; id: string; findings: number } | { ok: false; error: string; field?: "resume" | "job" };

const form = z.object({
  resumeMode: z.enum(["saved", "upload", "paste"]),
  resumeId: z.string().uuid().optional().catch(undefined),
  resumeText: z.string().max(L.paste + 5000, "That resume text is too long.").optional().default(""),
  kind: z.enum(["role", "jd", "lead"]),
  role: z.string().trim().max(L.role, "The job title is too long.").optional().default(""),
  company: z.string().trim().max(L.role).optional().default(""),
  jobText: z.string().max(L.paste + 5000, "That job description is too long.").optional().default(""),
  leadId: z.string().uuid().optional().catch(undefined),
});

export async function startAtsReportAction(data: FormData): Promise<Start> {
  const userId = await getActiveUserId();
  if (!(data instanceof FormData)) return { ok: false, error: "Something went wrong. Try again." };
  const p = form.safeParse(Object.fromEntries([...data.entries()].filter(([k, v]) => k !== "file" && typeof v === "string")));
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form and try again." };
  const v = p.data;

  // The resume.
  let resumeId: string | null = null;
  let resumeLabel = "Pasted resume";
  let resumeText = "";
  if (v.resumeMode === "saved") {
    const [r] = v.resumeId ? await db.select({ id: resumes.id, label: resumes.label, text: resumes.resumeText }).from(resumes).where(and(eq(resumes.id, v.resumeId), eq(resumes.userId, userId))) : [];
    if (!r) return { ok: false, field: "resume", error: "Pick a saved resume, or upload or paste one." };
    resumeId = r.id;
    resumeLabel = r.label;
    resumeText = r.text ?? "";
    if (resumeText.trim().length < L.minText) return { ok: false, field: "resume", error: "We couldn't read enough text from this resume. Paste its text instead, or upload a text-based file." };
  } else if (v.resumeMode === "upload") {
    const up = await readResumeUpload(data.get("file"), "resume");
    if (!up.ok) return { ok: false, field: "resume", error: up.error };
    resumeLabel = up.label;
    resumeText = up.text;
  } else {
    resumeText = v.resumeText;
    if (resumeText.trim().length < L.minText) return { ok: false, field: "resume", error: `Paste your full resume (at least ${L.minText} characters).` };
  }

  // The job.
  let { role, company, jobText } = v;
  let leadId: string | null = null;
  if (v.kind === "lead") {
    const [lead] = v.leadId
      ? await db
          .select({ id: jobLeads.id, title: jobLeads.title, company: jobLeads.company, jd: jobLeadDetails.jdText })
          .from(jobLeads)
          .leftJoin(jobLeadDetails, eq(jobLeadDetails.leadId, jobLeads.id))
          .where(and(eq(jobLeads.id, v.leadId), eq(jobLeads.userId, userId)))
      : [];
    if (!lead) return { ok: false, field: "job", error: "Pick a lead." };
    leadId = lead.id;
    role = lead.title;
    company = lead.company;
    jobText = lead.jd ?? "";
  } else {
    if (!role) return { ok: false, field: "job", error: "Enter the job title." };
    if (v.kind === "role") jobText = "";
    else if (jobText.trim().length < L.minJd) return { ok: false, field: "job", error: `Paste the job description (at least ${L.minJd} characters).` };
  }

  if (!(await aiAvailable())) return { ok: false, error: AI_UNAVAILABLE_MESSAGE };
  const r = await reserveAtsReport(userId, {
    origin: "app",
    resumeId,
    resumeLabel: resumeLabel.slice(0, 120),
    resumeText: resumeText.slice(0, L.paste),
    kind: v.kind,
    role: role.slice(0, 200),
    company: company.slice(0, 200),
    leadId,
    jobText: jobText.slice(0, L.paste),
  });
  if (!r.ok) return r;
  after(() => runReservedAtsReport(userId, r.id));
  return { ok: true, id: r.id, findings: runBasicChecks(resumeText).fixes.length };
}

/** The text of an uploaded job description, for the form's editor. Nothing is stored. */
export async function readJobFileAction(data: FormData): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  await getActiveUserId();
  const up = await readResumeUpload(data instanceof FormData ? data.get("file") : null, "job description");
  return up.ok ? { ok: true, text: up.text.slice(0, L.paste) } : up;
}

const zIds = z.array(z.string().uuid()).min(1).max(500);

export async function deleteAtsReportsAction(ids: unknown): Promise<{ ok: true; deleted: number } | { ok: false; error: string }> {
  const userId = await getActiveUserId();
  const p = zIds.safeParse(ids);
  if (!p.success) return { ok: false, error: "Choose at least one report." };
  const deleted = await deleteAtsReports(userId, p.data);
  revalidatePath(ATS_REPORTS_PATH);
  return { ok: true, deleted };
}

/** The job a past report was for, to fill the form with. */
export async function atsReportJobAction(id: unknown): Promise<Awaited<ReturnType<typeof atsReportJob>>> {
  const userId = await getActiveUserId();
  const p = z.string().uuid().safeParse(id);
  return p.success ? atsReportJob(userId, p.data) : null;
}

export async function latestAtsScoresAction(): Promise<Awaited<ReturnType<typeof latestScoreByResume>>> {
  return latestScoreByResume(await getActiveUserId());
}
