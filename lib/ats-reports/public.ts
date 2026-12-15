import "server-only";

// The public ATS check (docs/ats-reports/spec.md, P1–P9): what a visitor leaves
// before they have an account. The free checks run at once; the AI runs only
// after they sign up and confirm their email, at their first sign-in.
//
//   upload → held for a few hours, known only by a token in the visitor's browser
//   sign-up → tied to the account, held for some days while the email is confirmed
//   first sign-in → becomes a resume and a report, and this row goes
//   anything else → deleted when its time is up (admin Settings → ATS reports)

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { and, count, eq, gt, isNull, lt, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { atsConfig, atsPublicChecks, plans, resumes } from "@/db/schema";
import { getDefaultPlan, isRegistrationOpen } from "@/lib/plans";
import { getPlanLimits } from "@/lib/entitlements";
import { resumeMime } from "@/lib/resume-file";
import { storeResumeFile } from "@/lib/storage";
import { reserveAtsReport } from "./data";
import { ATS_CONFIG_DEFAULTS, type AtsConfig } from "./config-model";

export const ATS_TOKEN_COOKIE = "jt_ats";
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const inMinutes = (m: number) => new Date(Date.now() + m * 60_000);

export async function getAtsConfig(): Promise<AtsConfig> {
  const [c] = await db.select({ holdMinutes: atsConfig.holdMinutes, confirmMinutes: atsConfig.confirmMinutes }).from(atsConfig).where(eq(atsConfig.id, "app"));
  return c ?? ATS_CONFIG_DEFAULTS;
}

/** The public check is offered only while someone can sign up and the sign-up plan includes a report. */
export async function publicAtsCheckOpen(): Promise<boolean> {
  try {
    const def = await getDefaultPlan();
    if (!def || !(await isRegistrationOpen())) return false;
    const [p] = await db.select({ limit: plans.atsReportsLimit }).from(plans).where(eq(plans.id, def.id));
    return !!p && p.limit !== 0;
  } catch {
    return false;
  }
}

async function cookieToken(): Promise<string | null> {
  const t = (await cookies()).get(ATS_TOKEN_COOKIE)?.value ?? "";
  return /^[A-Za-z0-9_-]{43}$/.test(t) ? t : null;
}

export interface PublicCheck {
  fileName: string;
  fileExt: string | null;
  file: Buffer | null;
  resumeText: string;
  kind: "role" | "jd";
  role: string;
  jobText: string;
  findings: number;
}

/** Holds a visitor's check and gives their browser its token. A second one replaces the first. */
export async function holdPublicCheck(v: PublicCheck): Promise<void> {
  await deleteExpiredPublicChecks();
  const { holdMinutes } = await getAtsConfig();
  const old = await cookieToken();
  if (old) await db.delete(atsPublicChecks).where(and(eq(atsPublicChecks.tokenHash, hash(old)), isNull(atsPublicChecks.userId)));
  const token = randomBytes(32).toString("base64url");
  await db.insert(atsPublicChecks).values({ ...v, tokenHash: hash(token), expiresAt: inMinutes(holdMinutes) });
  (await cookies()).set(ATS_TOKEN_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: holdMinutes * 60 });
}

/** What this browser left on the public page, if it's still there. */
export async function heldPublicCheck(): Promise<{ findings: number } | null> {
  try {
    const token = await cookieToken();
    if (!token) return null;
    const [c] = await db
      .select({ findings: atsPublicChecks.findings })
      .from(atsPublicChecks)
      .where(and(eq(atsPublicChecks.tokenHash, hash(token)), isNull(atsPublicChecks.userId), gt(atsPublicChecks.expiresAt, new Date())));
    return c ?? null;
  } catch {
    return null;
  }
}

/** At sign-up: ties the browser's check to the new account, and gives them time to confirm. */
export async function claimPublicCheck(userId: string): Promise<boolean> {
  const token = await cookieToken();
  if (!token) return false;
  const { confirmMinutes } = await getAtsConfig();
  const rows = await db
    .update(atsPublicChecks)
    .set({ userId, expiresAt: inMinutes(confirmMinutes) })
    .where(and(eq(atsPublicChecks.tokenHash, hash(token)), isNull(atsPublicChecks.userId), gt(atsPublicChecks.expiresAt, new Date())))
    .returning({ id: atsPublicChecks.id });
  (await cookies()).delete(ATS_TOKEN_COOKIE);
  return rows.length > 0;
}

/** Rows that belong to this signed-in person: tied at sign-up, or left in this browser before they logged in. */
async function waitingFor(userId: string) {
  const token = await cookieToken();
  const mine = eq(atsPublicChecks.userId, userId);
  return and(gt(atsPublicChecks.expiresAt, new Date()), token ? or(mine, and(eq(atsPublicChecks.tokenHash, hash(token)), isNull(atsPublicChecks.userId))) : mine);
}

export async function publicCheckWaiting(userId: string): Promise<boolean> {
  try {
    const [r] = await db.select({ n: count() }).from(atsPublicChecks).where(await waitingFor(userId));
    return Number(r?.n ?? 0) > 0;
  } catch {
    return false;
  }
}

/** Saves the uploaded file to their resumes when the plan has room. Never stops the report. */
async function keepResume(userId: string, c: typeof atsPublicChecks.$inferSelect, label: string): Promise<string | null> {
  if (!c.file || (c.fileExt !== "pdf" && c.fileExt !== "docx")) return null;
  try {
    const { resumes: max } = await getPlanLimits(userId);
    const have = await db.select({ id: resumes.id, text: resumes.resumeText }).from(resumes).where(eq(resumes.userId, userId));
    const same = have.find((r) => r.text?.trim() === c.resumeText.trim());
    if (same) return same.id;
    if (max !== null && have.length >= max) return null;
    const [row] = await db
      .insert(resumes)
      .values({ userId, label, fileName: c.fileName, fileType: c.fileExt, sizeKb: Math.max(1, Math.round(c.file.length / 1024)), blobUrl: "pending", resumeText: c.resumeText, isDefault: have.length === 0 })
      .returning({ id: resumes.id });
    try {
      const blobUrl = await storeResumeFile({ userId, resumeId: row.id, ext: c.fileExt, bytes: c.file, contentType: resumeMime(c.fileExt) });
      await db.update(resumes).set({ blobUrl }).where(eq(resumes.id, row.id));
    } catch (e) {
      await db.delete(resumes).where(eq(resumes.id, row.id));
      throw e;
    }
    return row.id;
  } catch (e) {
    console.error("[ats] couldn't save the resume from the public check:", e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * At the first sign-in: turns the newest waiting check into a resume and a
 * report. Deleting the rows is what claims them, so two tabs can't both do it.
 * Returns the report to run, a reason it can't, or null when nothing was waiting.
 */
export async function pickUpPublicCheck(userId: string): Promise<{ id: string } | { error: string } | null> {
  const rows = await db.delete(atsPublicChecks).where(await waitingFor(userId)).returning();
  if (await cookieToken()) (await cookies()).delete(ATS_TOKEN_COOKIE);
  const c = rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  if (!c) return null;
  const label = c.fileName.replace(/\.[^.]+$/, "").slice(0, 120) || "My resume";
  const r = await reserveAtsReport(userId, {
    origin: "public",
    resumeId: await keepResume(userId, c, label),
    resumeLabel: label,
    resumeText: c.resumeText,
    kind: c.kind === "jd" ? "jd" : "role",
    role: c.role,
    company: "",
    leadId: null,
    jobText: c.jobText,
  });
  return r.ok ? { id: r.id } : { error: r.error };
}

/** Everything whose time is up. Runs every 5 minutes (cron "ai") and before each new upload. */
export async function deleteExpiredPublicChecks(): Promise<number> {
  const rows = await db.delete(atsPublicChecks).where(lt(atsPublicChecks.expiresAt, new Date())).returning({ id: atsPublicChecks.id });
  return rows.length;
}
