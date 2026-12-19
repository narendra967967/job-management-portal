"use server";

// Admin Career advice (Masters). Admin-guarded and Zod-validated; the HTML is
// sanitized before it's stored. "Updated" is shown to readers, so it moves only
// when an article's own text changes, not when it's published or unpublished.

import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/current-user";
import { careerArticles } from "@/db/schema";
import { articleSchema, notReady } from "@/lib/career-advice/schema";
import { loadAllArticles } from "@/lib/career-advice/data";
import { articlesToXlsx, planArticlesImport } from "@/lib/career-advice/excel";
import { sanitizeGuideHtml } from "@/lib/guide-html";
import type { ExcelFile, ExcelImportResult, ExcelPreviewResult } from "@/lib/excel-import-model";
import { excelError, excelFile, uploadedExcel } from "@/lib/excel-upload";

type Result = { ok: true } | { ok: false; error: string };

const zId = z.string().uuid();
const zIds = z.array(zId).min(1).max(500);

const revalidate = () => revalidatePath("/jmp-admin/career-advice");
const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid input.";

async function slugTaken(slug: string, exceptId?: string): Promise<boolean> {
  const [row] = await db
    .select({ id: careerArticles.id })
    .from(careerArticles)
    .where(exceptId ? and(eq(careerArticles.slug, slug), ne(careerArticles.id, exceptId)) : eq(careerArticles.slug, slug));
  return !!row;
}

export async function createArticleAction(input: unknown): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const adminId = await requireAdmin();
  const p = articleSchema.safeParse(input);
  if (!p.success) return { ok: false, error: firstIssue(p.error) };
  if (await slugTaken(p.data.slug)) return { ok: false, error: "Another article already uses that URL id." };
  const [row] = await db
    .insert(careerArticles)
    .values({ ...p.data, contentHtml: sanitizeGuideHtml(p.data.contentHtml), publishedAt: p.data.status === "published" ? new Date() : null, updatedBy: adminId })
    .returning({ id: careerArticles.id });
  revalidate();
  return { ok: true, id: row.id };
}

export async function updateArticleAction(id: unknown, input: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const aid = zId.safeParse(id);
  if (!aid.success) return { ok: false, error: "Invalid article." };
  const p = articleSchema.safeParse(input);
  if (!p.success) return { ok: false, error: firstIssue(p.error) };
  const v = { ...p.data, contentHtml: sanitizeGuideHtml(p.data.contentHtml) };
  if (await slugTaken(v.slug, aid.data)) return { ok: false, error: "Another article already uses that URL id." };
  const [now] = await db.select().from(careerArticles).where(eq(careerArticles.id, aid.data));
  if (!now) return { ok: false, error: "Article not found." };
  const textChanged = v.title !== now.title || v.summary !== now.summary || v.contentHtml !== now.contentHtml;
  await db
    .update(careerArticles)
    .set({
      ...v,
      publishedAt: now.publishedAt ?? (v.status === "published" ? new Date() : null),
      updatedAt: textChanged ? new Date() : now.updatedAt,
      updatedBy: adminId,
    })
    .where(eq(careerArticles.id, aid.data));
  revalidate();
  return { ok: true };
}

/** Publish several at once, or take them off the site. All or nothing. */
export async function setArticlesStatusAction(ids: unknown, status: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const aids = zIds.safeParse(ids);
  const s = z.enum(["draft", "published"]).safeParse(status);
  if (!aids.success || !s.success) return { ok: false, error: "Invalid request." };
  const rows = await db.select().from(careerArticles).where(inArray(careerArticles.id, aids.data));
  if (!rows.length) return { ok: false, error: "Article not found." };
  if (s.data === "published") {
    for (const r of rows) {
      const problem = notReady(r);
      if (problem) return { ok: false, error: `“${r.title}”: ${problem}` };
    }
  }
  await db
    .update(careerArticles)
    .set({
      status: s.data,
      ...(s.data === "published" ? { publishedAt: sql`coalesce(${careerArticles.publishedAt}, now())` } : {}),
      updatedAt: sql`${careerArticles.updatedAt}`,
      updatedBy: adminId,
    })
    .where(inArray(careerArticles.id, aids.data));
  revalidate();
  return { ok: true };
}

export async function deleteArticlesAction(ids: unknown): Promise<Result> {
  await requireAdmin();
  const aids = zIds.safeParse(ids);
  if (!aids.success) return { ok: false, error: "Invalid article." };
  const rows = await db.delete(careerArticles).where(inArray(careerArticles.id, aids.data)).returning({ id: careerArticles.id });
  if (!rows.length) return { ok: false, error: "Article not found." };
  revalidate();
  return { ok: true };
}

/* ---------------- Excel: carry articles between environments ---------------- */

/** Every article, or only these ones, as an Excel file (base64). */
export async function exportArticlesAction(ids?: unknown): Promise<({ ok: true } & ExcelFile) | { ok: false; error: string }> {
  await requireAdmin();
  const p = z.array(zId).max(500).optional().safeParse(ids);
  if (!p.success) return { ok: false, error: "Invalid articles." };
  const list = (await loadAllArticles()).filter((a) => !p.data || p.data.includes(a.id));
  if (!list.length) return { ok: false, error: "There are no articles to export." };
  return { ok: true, ...excelFile("career-advice", articlesToXlsx(list)) };
}

/** What importing the file would change. Saves nothing. */
export async function previewArticlesImportAction(form: unknown): Promise<ExcelPreviewResult> {
  await requireAdmin();
  try {
    return { ok: true, preview: planArticlesImport(await uploadedExcel(form), await loadAllArticles()).preview };
  } catch (e) {
    return { ok: false, error: excelError(e, "career advice") };
  }
}

/** Import the file: all of it or nothing, read and checked again here. */
export async function importArticlesAction(form: unknown): Promise<ExcelImportResult> {
  const adminId = await requireAdmin();
  try {
    const existing = await loadAllArticles();
    const { preview, changes } = planArticlesImport(await uploadedExcel(form), existing);
    if (!preview.ready) return { ok: false, error: "Some rows have a problem. Fix them in Excel and choose the file again." };
    await db.transaction(async (tx) => {
      for (const { input, id, publishedAt } of changes) {
        const now = existing.find((a) => a.id === id);
        const row = {
          ...input,
          updatedBy: adminId,
          publishedAt: now?.publishedAt ? new Date(now.publishedAt) : input.status === "published" ? (publishedAt ?? new Date()) : null,
        };
        if (!now) await tx.insert(careerArticles).values(row);
        else {
          const textChanged = input.title !== now.title || input.summary !== now.summary || input.contentHtml !== now.contentHtml;
          await tx.update(careerArticles).set({ ...row, updatedAt: textChanged ? new Date() : new Date(now.updatedAt) }).where(eq(careerArticles.id, now.id));
        }
      }
    });
    revalidate();
    const replaced = existing.filter((a) => changes.some((c) => c.id === a.id));
    return { ok: true, added: changes.filter((c) => !c.id).length, updated: replaced.length, backup: replaced.length ? excelFile("career-advice-before-import", articlesToXlsx(replaced)) : null };
  } catch (e) {
    return { ok: false, error: excelError(e, "career advice") };
  }
}
