"use server";

// The public ATS check. The first two work without an account, so they're
// limited per visitor and checked for bots; nothing here calls the AI. The
// third belongs to the signed-in person and starts their report.

import { after } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { getActiveUserId } from "@/lib/current-user";
import { verifyCaptcha } from "@/lib/captcha";
import { runBasicChecks } from "@/lib/ats-reports/basic-checks";
import { readResumeUpload } from "@/lib/ats-reports/upload";
import { ATS_FORM_LIMITS as L } from "@/lib/ats-reports/model";
import { holdPublicCheck, pickUpPublicCheck, publicAtsCheckOpen } from "@/lib/ats-reports/public";
import { runReservedAtsReport } from "@/lib/ats-reports/data";
import { tellAtsReportReady } from "@/lib/ats-reports/ready-notice";

// Per visitor and hour, in memory (one server). Enough for someone trying a few
// versions of a resume, not for a script.
const WINDOW_MS = 60 * 60 * 1000;
const MAX = { check: 10, read: 20 } as const;
const g = globalThis as unknown as { __atsPublicHits?: Map<string, number[]> };
const hits = (g.__atsPublicHits ??= new Map<string, number[]>());

async function tooMany(what: keyof typeof MAX): Promise<{ ip: string | null; blocked: boolean }> {
  // Nginx's X-Real-IP, which the visitor can't set (see actions/signup.ts).
  const h = await headers();
  const ip = (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").pop() ?? "unknown").trim();
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  const key = `${what}:${ip}`;
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length < MAX[what]) recent.push(now);
  else {
    hits.set(key, recent);
    return { ip: h.get("x-real-ip"), blocked: true };
  }
  hits.set(key, recent);
  return { ip: h.get("x-real-ip"), blocked: false };
}

const BUSY = "That's a lot of checks from here in an hour. Please try again a little later.";
const CLOSED = "The resume check isn't open right now.";

/** The text of an uploaded job description, for the form's editor. Nothing is stored. */
export async function readPublicJobFileAction(data: FormData): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  if (!(await publicAtsCheckOpen())) return { ok: false, error: CLOSED };
  if ((await tooMany("read")).blocked) return { ok: false, error: BUSY };
  const up = await readResumeUpload(data instanceof FormData ? data.get("file") : null, "job description");
  return up.ok ? { ok: true, text: up.text.slice(0, L.paste) } : up;
}

const form = z.object({
  resumeMode: z.enum(["upload", "paste"]),
  resumeText: z.string().max(L.paste + 5000, "That resume text is too long.").optional().default(""),
  kind: z.enum(["role", "jd"]),
  role: z.string().trim().min(1, "Enter the job title.").max(L.role, "The job title is too long."),
  jobText: z.string().max(L.paste + 5000, "That job description is too long.").optional().default(""),
  captchaToken: z.string().max(4000).optional().default(""),
});

type Result = { ok: true; findings: number } | { ok: false; error: string; field?: "resume" | "job" };

export async function submitPublicAtsCheckAction(data: FormData): Promise<Result> {
  if (!(await publicAtsCheckOpen())) return { ok: false, error: CLOSED };
  if (!(data instanceof FormData)) return { ok: false, error: "Something went wrong. Try again." };
  const p = form.safeParse(Object.fromEntries([...data.entries()].filter(([k, v]) => k !== "file" && typeof v === "string")));
  if (!p.success) return { ok: false, field: p.error.issues[0]?.path[0] === "role" ? "job" : undefined, error: p.error.issues[0]?.message ?? "Check the form and try again." };
  const v = p.data;
  const { ip, blocked } = await tooMany("check");
  if (blocked) return { ok: false, error: BUSY };
  const human = await verifyCaptcha(v.captchaToken, "ats_check", ip);
  if (!human.ok) return { ok: false, error: human.message };

  if (v.kind === "jd" && v.jobText.trim().length < L.minJd) return { ok: false, field: "job", error: `Paste the job description (at least ${L.minJd} characters).` };
  let file: { name: string; ext: string; bytes: Buffer } | null = null;
  let text = v.resumeText;
  if (v.resumeMode === "upload") {
    const up = await readResumeUpload(data.get("file"), "resume");
    if (!up.ok) return { ok: false, field: "resume", error: up.error };
    file = { name: up.fileName, ext: up.ext, bytes: up.bytes };
    text = up.text;
  } else if (text.trim().length < L.minText) return { ok: false, field: "resume", error: `Paste your full resume (at least ${L.minText} characters).` };

  const findings = runBasicChecks(text).fixes.length;
  await holdPublicCheck({
    fileName: file?.name ?? "",
    fileExt: file?.ext ?? null,
    file: file?.bytes ?? null,
    resumeText: text.slice(0, L.paste),
    kind: v.kind,
    role: v.role,
    jobText: v.kind === "jd" ? v.jobText.slice(0, L.paste) : "",
    findings,
  });
  return { ok: true, findings };
}

/** At the first sign-in after a public check: starts its report in the background. */
export async function pickUpAtsCheckAction(): Promise<{ started: boolean; error?: string }> {
  const userId = await getActiveUserId();
  const r = await pickUpPublicCheck(userId);
  if (!r) return { started: false };
  if ("error" in r) return { started: false, error: r.error };
  after(async () => {
    await runReservedAtsReport(userId, r.id);
    await tellAtsReportReady(userId, r.id);
  });
  return { started: true };
}
