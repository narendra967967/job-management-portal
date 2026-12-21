"use server";

// Settings → Account → Interview archive, and the page an archived report's link
// opens (docs/interview-archive/spec.md). Each action works only on the signed-in
// user's own interviews. Open in limited mode too, like the rest of Mock interviews.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getEnabledUserId } from "@/lib/current-user";
import { archiveContents, archiveInterviews, archiveScreen, restoreArchives } from "@/lib/interview-archive/data";
import type { ArchivedInterview, ArchiveScreen } from "@/lib/interview-archive/model";

const FAILED = "Something went wrong. Nothing was changed. Please try again.";
const uuid = z.string().uuid();

type Changed = { ok: true; interviews: number; screen: ArchiveScreen } | { ok: false; error: string };

export async function getInterviewArchivesAction(): Promise<ArchiveScreen> {
  return archiveScreen(await getEnabledUserId());
}

/** What's in one of the user's archives. */
export async function interviewArchiveContentsAction(id: unknown): Promise<ArchivedInterview[] | null> {
  const userId = await getEnabledUserId();
  const p = uuid.safeParse(id);
  return p.success ? archiveContents(p.data, userId) : null;
}

export async function archiveInterviewsAction(name: unknown): Promise<Changed> {
  const userId = await getEnabledUserId();
  const p = z.string().max(500).safeParse(name);
  if (!p.success) return { ok: false, error: "Check the name and try again." };
  try {
    const r = await archiveInterviews(userId, p.data);
    if (!r.ok) return r;
    revalidatePath("/mock-interviews", "layout");
    return { ok: true, interviews: r.archive.count, screen: await archiveScreen(userId) };
  } catch (e) {
    console.error("[interview-archive] archive failed:", e instanceof Error ? e.message : e);
    return { ok: false, error: FAILED };
  }
}

export async function restoreInterviewArchivesAction(ids: unknown): Promise<Changed> {
  const userId = await getEnabledUserId();
  const p = z.array(uuid).min(1).max(200).safeParse(ids);
  if (!p.success) return { ok: false, error: "Choose an archive to restore." };
  try {
    const r = await restoreArchives(userId, p.data);
    if (!r.archives) return { ok: false, error: "That's already been restored. Reload the page to see it." };
    revalidatePath("/mock-interviews", "layout");
    return { ok: true, interviews: r.interviews, screen: await archiveScreen(userId) };
  } catch (e) {
    console.error("[interview-archive] restore failed:", e instanceof Error ? e.message : e);
    return { ok: false, error: FAILED };
  }
}
