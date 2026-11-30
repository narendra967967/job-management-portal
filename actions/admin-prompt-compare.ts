"use server";

// Admin Settings → AI → Default user prompts → Compare: run Jobtiva's built-in
// prompt and the one in the box on the same input, side by side, so an admin
// can see whether a new prompt is better before saving it. Each side is built
// exactly as the real feature builds it (lib/ai-contexts.ts) and uses that
// feature's model group. Logged in AI usage as "Prompt comparison"; it never
// counts toward a user's plan.

import { z } from "zod";
import { requireAdmin } from "@/lib/current-user";
import { adminAiComplete } from "@/lib/ai";
import { aiUserMessage, featureGroup } from "@/lib/central-ai-model";
import { DEFAULT_DRAFT_PROMPT, DEFAULT_SCORE_PROMPT, DEFAULT_SUMMARY_PROMPT } from "@/lib/ai-prompts";
import { draftContext, fitScoreContext, fitScoreSystem, parseFitScore } from "@/lib/ai-contexts";
import { CONNECTION_TYPE_LABELS, OUTREACH_KIND_LABELS, type ConnectionType, type OutreachKind } from "@/lib/types";
import type { CompareKind, CompareSide } from "@/lib/prompt-compare-model";

const text = (max: number, msg: string) => z.string().trim().min(1, msg).max(max, `Keep it under ${max.toLocaleString("en-US")} characters.`);
const optional = (max: number) => z.string().trim().max(max).optional().default("");

const schema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("summary"),
    prompt: text(8000, "Write a prompt to compare."),
    jd: text(50000, "Paste a job description."),
  }),
  z.object({
    kind: z.literal("score"),
    prompt: text(8000, "Write a prompt to compare."),
    jd: text(50000, "Paste a job description."),
    title: optional(200),
    company: optional(200),
    resume: text(30000, "Paste a résumé to score against."),
  }),
  z.object({
    kind: z.literal("draft"),
    prompt: text(8000, "Write a prompt to compare."),
    jd: text(50000, "Paste a job description."),
    title: optional(200),
    company: optional(200),
    resume: optional(30000),
    recipientName: text(120, "Add the recipient's name."),
    recipientTitle: optional(200),
    connection: z.enum(Object.keys(CONNECTION_TYPE_LABELS) as [ConnectionType, ...ConnectionType[]]),
    messageType: z.enum(Object.keys(OUTREACH_KIND_LABELS) as [OutreachKind, ...OutreachKind[]]),
  }),
]);

const FEATURE = { summary: "lead_summary", score: "fit_score", draft: "outreach_draft" } as const;
const BUILT_IN = { summary: DEFAULT_SUMMARY_PROMPT, score: DEFAULT_SCORE_PROMPT, draft: DEFAULT_DRAFT_PROMPT } as const;
const MAX_TOKENS = { summary: 300, score: 300, draft: 500 } as const;

export async function comparePromptsAction(
  input: unknown,
): Promise<{ ok: true; builtIn: CompareSide; yours: CompareSide } | { ok: false; error: string }> {
  const adminId = await requireAdmin();
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the inputs." };
  const v = p.data;
  const kind: CompareKind = v.kind;
  const title = "title" in v && v.title ? v.title : "this role";
  const company = "company" in v && v.company ? v.company : "the company";

  const message =
    v.kind === "summary"
      ? v.jd
      : v.kind === "score"
        ? fitScoreContext({ title, company, jd: v.jd, resumeLabel: "Résumé", resumeText: v.resume })
        : draftContext({
            messageType: OUTREACH_KIND_LABELS[v.messageType],
            recipientName: v.recipientName,
            recipientTitle: v.recipientTitle,
            connection: CONNECTION_TYPE_LABELS[v.connection],
            title,
            company,
            jobContext: v.jd,
            resume: v.resume ? { label: "Résumé", text: v.resume } : null,
          });

  const run = async (prompt: string): Promise<CompareSide> => {
    const started = Date.now();
    try {
      const raw = await adminAiComplete(kind === "score" ? fitScoreSystem(prompt) : prompt, message, MAX_TOKENS[kind], {
        feature: "prompt_compare",
        userId: adminId,
        group: featureGroup(FEATURE[kind]),
      });
      const ms = Date.now() - started;
      if (kind !== "score") return { ok: true, text: raw, ms };
      const s = parseFitScore(raw);
      return s ? { ok: true, text: s.rationale, score: s.score, ms } : { ok: false, error: "No score could be read from the reply." };
    } catch (err) {
      return { ok: false, error: aiUserMessage(err) };
    }
  };

  const [builtIn, yours] = await Promise.all([run(BUILT_IN[kind]), run(v.prompt)]);
  return { ok: true, builtIn, yours };
}
