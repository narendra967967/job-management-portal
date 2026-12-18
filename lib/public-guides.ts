import "server-only";

// Guides on the public site (/help), from admin How-to guides with "Show on the
// public site" on (docs/website/guides-copy.md). A guide about a part that's
// still Coming soon stays off the public site until it opens.

import { loadPublicGuide, loadPublicGuides } from "@/lib/guides-data";
import { publicAiInterviewsOpen } from "@/lib/mock-interviews/config";
import type { GuideTopic } from "@/lib/guides-model";

export const HELP_PATH = "/help";

/** Guides that describe AI mock interviews: public only while they're open. */
const NEEDS_AI_INTERVIEWS = new Set(["ai-mock-interviews", "interview-report", "practice-for-a-job"]);

export async function publicGuides(): Promise<GuideTopic[]> {
  const [all, ai] = await Promise.all([loadPublicGuides().catch(() => []), publicAiInterviewsOpen()]);
  return all.filter((g) => ai || !NEEDS_AI_INTERVIEWS.has(g.slug));
}

export async function publicGuide(slug: string): Promise<GuideTopic | null> {
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return null;
  const g = await loadPublicGuide(slug);
  if (!g) return null;
  if (NEEDS_AI_INTERVIEWS.has(g.slug) && !(await publicAiInterviewsOpen())) return null;
  return g;
}
