"use server";

// Admin How-to guides (Operations). Admin-guarded and Zod-validated; the HTML
// body is sanitized (lib/guide-html.ts) before it's stored. Every change
// revalidates the admin list and the user /guides page, so edits are live.

import { asc, eq, inArray, max, ne, and, sql } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/current-user";
import { guideTopics } from "@/db/schema";
import { guideTopicSchema } from "@/lib/guides-schema";
import { sanitizeGuideHtml } from "@/lib/guide-html";
import { loadAllGuides } from "@/lib/guides-data";
import { guidesToXlsx, planImport } from "@/lib/guides-excel";
import type { ExcelFile, ExcelImportResult, ExcelPreviewResult } from "@/lib/excel-import-model";
import { excelError, excelFile, uploadedExcel } from "@/lib/excel-upload";

type Result = { ok: true } | { ok: false; error: string };

const zId = z.string().uuid();

function revalidate() {
  revalidatePath("/jmp-admin/guides");
  revalidatePath("/guides");
}

function firstIssue(e: z.ZodError): string {
  return e.issues[0]?.message ?? "Invalid input.";
}

async function slugTaken(slug: string, exceptId?: string): Promise<boolean> {
  const [row] = await db
    .select({ id: guideTopics.id })
    .from(guideTopics)
    .where(exceptId ? and(eq(guideTopics.slug, slug), ne(guideTopics.id, exceptId)) : eq(guideTopics.slug, slug));
  return !!row;
}

export async function createGuideAction(input: unknown): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const adminId = await requireAdmin();
  const p = guideTopicSchema.safeParse(input);
  if (!p.success) return { ok: false, error: firstIssue(p.error) };
  const v = p.data;
  if (await slugTaken(v.slug)) return { ok: false, error: "Another guide already uses that URL id." };

  const [{ top }] = await db.select({ top: max(guideTopics.sortOrder) }).from(guideTopics);
  const [row] = await db
    .insert(guideTopics)
    .values({
      slug: v.slug,
      title: v.title,
      summary: v.summary,
      icon: v.icon,
      status: v.status,
      inProgress: v.inProgress,
      isPublic: v.isPublic ?? false,
      contentHtml: sanitizeGuideHtml(v.contentHtml),
      sortOrder: (top ?? 0) + 10,
      updatedBy: adminId,
    })
    .returning({ id: guideTopics.id });
  revalidate();
  return { ok: true, id: row.id };
}

export async function updateGuideAction(id: unknown, input: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const gid = zId.safeParse(id);
  if (!gid.success) return { ok: false, error: "Invalid guide." };
  const p = guideTopicSchema.safeParse(input);
  if (!p.success) return { ok: false, error: firstIssue(p.error) };
  const v = p.data;
  if (await slugTaken(v.slug, gid.data)) return { ok: false, error: "Another guide already uses that URL id." };

  const [row] = await db
    .update(guideTopics)
    .set({
      slug: v.slug,
      title: v.title,
      summary: v.summary,
      icon: v.icon,
      status: v.status,
      inProgress: v.inProgress,
      ...(v.isPublic === undefined ? {} : { isPublic: v.isPublic }),
      contentHtml: sanitizeGuideHtml(v.contentHtml),
      updatedBy: adminId,
    })
    .where(eq(guideTopics.id, gid.data))
    .returning({ id: guideTopics.id });
  if (!row) return { ok: false, error: "Guide not found." };
  revalidate();
  return { ok: true };
}

export async function setGuideStatusAction(id: unknown, status: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const gid = zId.safeParse(id);
  const s = z.enum(["active", "inactive"]).safeParse(status);
  if (!gid.success || !s.success) return { ok: false, error: "Invalid request." };
  const [row] = await db
    .update(guideTopics)
    .set({ status: s.data, updatedBy: adminId })
    .where(eq(guideTopics.id, gid.data))
    .returning({ id: guideTopics.id });
  if (!row) return { ok: false, error: "Guide not found." };
  revalidate();
  return { ok: true };
}

/**
 * Put guides on the public site (/help), or back to login only, all at once.
 * The date stays: it says when a guide's own text changed, and /help shows it.
 */
export async function setGuidesPublicAction(ids: unknown, isPublic: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const gids = z.array(zId).min(1).max(500).safeParse(ids);
  const on = z.boolean().safeParse(isPublic);
  if (!gids.success || !on.success) return { ok: false, error: "Invalid request." };
  const rows = await db
    .update(guideTopics)
    .set({ isPublic: on.data, updatedBy: adminId, updatedAt: sql`${guideTopics.updatedAt}` })
    .where(inArray(guideTopics.id, gids.data))
    .returning({ id: guideTopics.id });
  if (!rows.length) return { ok: false, error: "Guide not found." };
  revalidate();
  return { ok: true };
}

export async function deleteGuideAction(id: unknown): Promise<Result> {
  await requireAdmin();
  const gid = zId.safeParse(id);
  if (!gid.success) return { ok: false, error: "Invalid guide." };
  const [row] = await db.delete(guideTopics).where(eq(guideTopics.id, gid.data)).returning({ id: guideTopics.id });
  if (!row) return { ok: false, error: "Guide not found." };
  revalidate();
  return { ok: true };
}

/** Move a topic one place up/down in the menu, then renumber 10, 20, 30… */
export async function moveGuideAction(id: unknown, direction: unknown): Promise<Result> {
  await requireAdmin();
  const gid = zId.safeParse(id);
  const dir = z.enum(["up", "down"]).safeParse(direction);
  if (!gid.success || !dir.success) return { ok: false, error: "Invalid request." };

  await db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: guideTopics.id })
      .from(guideTopics)
      .orderBy(asc(guideTopics.sortOrder), asc(guideTopics.title));
    const order = rows.map((r) => r.id);
    const i = order.indexOf(gid.data);
    const j = dir.data === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    for (let k = 0; k < order.length; k++) {
      await tx.update(guideTopics).set({ sortOrder: (k + 1) * 10 }).where(eq(guideTopics.id, order[k]));
    }
  });
  revalidate();
  return { ok: true };
}

/* ---------------- Excel: carry guides between environments ---------------- */

/** Every guide, or only these ones, as an Excel file (base64). */
export async function exportGuidesAction(ids?: unknown): Promise<({ ok: true } & ExcelFile) | { ok: false; error: string }> {
  await requireAdmin();
  const p = z.array(zId).max(500).optional().safeParse(ids);
  if (!p.success) return { ok: false, error: "Invalid guides." };
  const guides = (await loadAllGuides()).filter((g) => !p.data || p.data.includes(g.id));
  if (!guides.length) return { ok: false, error: "There are no guides to export." };
  return { ok: true, ...excelFile("how-to-guides", guidesToXlsx(guides)) };
}

/** What importing the file would change. Saves nothing. */
export async function previewGuidesImportAction(form: unknown): Promise<ExcelPreviewResult> {
  await requireAdmin();
  try {
    return { ok: true, preview: planImport(await uploadedExcel(form), await loadAllGuides()).preview };
  } catch (e) {
    return { ok: false, error: excelError(e, "guides") };
  }
}

/**
 * Import the file: all of it or nothing. It's read and checked again here,
 * whatever the preview said. Sends back the versions it replaced, as a file that
 * can be imported to undo it.
 */
export async function importGuidesAction(form: unknown): Promise<ExcelImportResult> {
  const adminId = await requireAdmin();
  try {
    const existing = await loadAllGuides();
    const { preview, changes, order } = planImport(await uploadedExcel(form), existing);
    if (!preview.ready) return { ok: false, error: "Some rows have a problem. Fix them in Excel and choose the file again." };
    await db.transaction(async (tx) => {
      for (const { input, id } of changes) {
        const row = { ...input, updatedBy: adminId };
        if (id) await tx.update(guideTopics).set(row).where(eq(guideTopics.id, id));
        else await tx.insert(guideTopics).values(row);
      }
      // updated_at is when a guide's own text changed, so moving it keeps the date.
      const rows = await tx.select({ id: guideTopics.id, slug: guideTopics.slug, at: guideTopics.updatedAt, sortOrder: guideTopics.sortOrder }).from(guideTopics);
      for (const r of rows) {
        const place = (order.indexOf(r.slug) + 1 || order.length + 1) * 10;
        if (place !== r.sortOrder) await tx.update(guideTopics).set({ sortOrder: place, updatedAt: r.at }).where(eq(guideTopics.id, r.id));
      }
    });
    revalidate();
    const replaced = existing.filter((g) => changes.some((c) => c.id === g.id));
    return { ok: true, added: changes.filter((c) => !c.id).length, updated: replaced.length, backup: replaced.length ? excelFile("how-to-guides-before-import", guidesToXlsx(replaced)) : null };
  } catch (e) {
    return { ok: false, error: excelError(e, "guides") };
  }
}
