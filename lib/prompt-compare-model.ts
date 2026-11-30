// Shapes for prompt comparison: admin (actions/admin-prompt-compare.ts) and
// users in Settings → AI prompts (comparePromptAction in actions/ai.ts). Client-safe.

export type CompareKind = "summary" | "draft" | "score";

/** One side's answer: the text (for a score, its one-sentence reason) and how long it took. */
export type CompareSide = { ok: true; text: string; score?: number; ms: number } | { ok: false; error: string };

export const COMPARE_TITLES: Record<CompareKind, string> = {
  summary: "Compare: job summary",
  draft: "Compare: outreach draft",
  score: "Compare: fit score",
};
