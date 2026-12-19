import "server-only";

// Guides on the public site (/help), from admin How-to guides with "Show on the
// public site" on (docs/website/guides-copy.md), and the ones inside the app
// (/guides). A guide about a part that's still Coming soon, or switched off,
// stays hidden in both places until it opens.

import { loadActiveGuides, loadPublicGuide, loadPublicGuides } from "@/lib/guides-data";
import { candidateTalk, publicAiInterviewsOpen } from "@/lib/mock-interviews/config";
import type { GuideTopic } from "@/lib/guides-model";

export const HELP_PATH = "/help";

/** Guides that describe AI mock interviews: shown only while they're open. */
const NEEDS_AI_INTERVIEWS = new Set([
  "ai-mock-interviews",
  "interview-report",
  "practice-for-a-job",
  "spoken-interviews",
  "interview-packages",
  "interview-progress",
]);

/** Also needs Conversation mode on (Interview settings). */
const NEEDS_SPOKEN = new Set(["spoken-interviews"]);

/** The guides inside the app, for anyone logged in. */
export async function memberGuides(): Promise<GuideTopic[]> {
  const [all, ai, talk] = await Promise.all([loadActiveGuides(), publicAiInterviewsOpen(), candidateTalk().catch(() => null)]);
  return all.filter((g) => (ai || !NEEDS_AI_INTERVIEWS.has(g.slug)) && (talk || !NEEDS_SPOKEN.has(g.slug)));
}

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
