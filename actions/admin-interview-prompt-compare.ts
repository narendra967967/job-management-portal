"use server";

// Mock interviews → Module settings → Prompts → Compare. Runs the built-in
// prompt and the one in the box (saved or not) on a fictional sample
// interview, side by side, each request built exactly like the real interview
// (lib/mock-interviews/prompts.ts) on the Mock interviews key. Nothing is
// saved; calls are logged in AI usage as "Interview prompt comparison".

import { z } from "zod";
import { requireAdmin } from "@/lib/current-user";
import { moduleAiChat, type ChatTurn } from "@/lib/ai";
import { getModuleSettings } from "@/lib/mock-interviews/config";
import { COMPARE_SAMPLES, type CompareSample } from "@/lib/mock-interviews/compare-samples";
import { DEFAULT_PROMPTS, overallScore, type MetricWeights } from "@/lib/mock-interviews/model";
import {
  INTERVIEW_CALLS,
  isRoomy,
  NO_COMPANY,
  NO_TOPICS,
  evaluationSchema,
  evaluationSystem,
  evaluationUser,
  materialBlock,
  parseJsonObject,
  planMaxTokens,
  planSchema,
  planSystem,
  toPlan,
  toWriting,
  transcriptText,
  turnNote,
  turnSchema,
  turnSystem,
  turnText,
  MAX_FOLLOW_UPS,
  type PromptValues,
} from "@/lib/mock-interviews/prompts";
import type { InterviewCompareKind, InterviewCompareOutput, InterviewCompareSide } from "@/lib/mock-interviews/prompt-compare-model";

const inputSchema = z.object({
  kind: z.enum(["questionPlan", "interviewer", "evaluation"]),
  prompt: z.string().trim().min(20, "Write at least 20 characters in the box first.").max(4000),
  sampleId: z.string().max(40),
  answerNo: z.number().int().min(1).max(40).optional(),
});

type Result = { ok: true; builtIn: InterviewCompareSide; yours: InterviewCompareSide } | { ok: false; error: string };

const FEATURE = "interview_prompt_compare" as const;

function valuesOf(s: CompareSample): PromptValues {
  return {
    ...s.values,
    company: s.values.company || NO_COMPANY,
    topics: s.topics.join(", ") || NO_TOPICS,
    question_count: s.plan.length,
  };
}

/** The interviewer's turn right after the sample's answer number `answerNo`, as submitAnswer builds it. */
function turnInput(s: CompareSample, answerNo: number): { turns: ChatTurn[] } | null {
  let seen = 0;
  const end = s.messages.findIndex((m) => m.sender === "candidate" && ++seen === answerNo);
  if (end < 0) return null;
  const msgs = s.messages.slice(0, end + 1);
  const questionNo = msgs.reduce((n, m) => Math.max(n, m.questionNo ?? 0), 0);
  const lastQuestionAt = msgs.findLastIndex((m) => m.kind === "question");
  const followUps = msgs.slice(lastQuestionAt + 1).filter((m) => m.kind === "follow_up").length;
  const next = s.plan[questionNo] ?? null;
  // The sample has no clock: time left is shared out evenly across the plan.
  const minutesLeft = Math.max(0, Math.round((s.durationMin * (s.plan.length - questionNo)) / s.plan.length));
  const turns: ChatTurn[] = msgs.map((m) => ({ role: m.sender === "ai" ? "assistant" : "user", content: m.text }));
  const note = turnNote({
    stage: "questions",
    durationMin: s.durationMin,
    questionNo,
    totalQuestions: s.plan.length,
    followUpsOnQuestion: followUps,
    maxFollowUps: MAX_FOLLOW_UPS,
    nextQuestion: next?.question ?? null,
    wrappingUp: false,
    // The last answer is where the interviewer asks if they have questions.
    closeDue: false,
    minutesLeft,
    roomy: isRoomy(minutesLeft, s.plan.length - questionNo),
    closes: 0,
  });
  turns[turns.length - 1] = { ...turns[turns.length - 1], content: `${turns[turns.length - 1].content}\n\n${note}` };
  return { turns };
}

async function runOne(kind: InterviewCompareKind, prompt: string, s: CompareSample, answerNo: number, weights: MetricWeights): Promise<InterviewCompareSide> {
  const started = Date.now();
  const v = valuesOf(s);
  try {
    let out: InterviewCompareOutput;
    if (kind === "questionPlan") {
      const count = s.plan.length;
      const r = await moduleAiChat(planSystem(prompt, v, count, s.topics), [{ role: "user", content: materialBlock(v) }], planMaxTokens(count), {
        json: true,
        ...INTERVIEW_CALLS.plan,
        feature: FEATURE,
      });
      const p = planSchema.parse(parseJsonObject(r.text));
      out = { kind, opening: p.opening, questions: toPlan(p.questions, count, s.topics).map((q) => ({ question: q.question, tip: q.tip, topic: q.topics?.join(" and ") ?? null })) };
    } else if (kind === "interviewer") {
      const input = turnInput(s, answerNo);
      if (!input) return { ok: false, error: "That answer isn't in the sample." };
      const { maxTokens, ...call } = INTERVIEW_CALLS.turn;
      const r = await moduleAiChat(turnSystem(prompt, v, s.plan), input.turns, maxTokens, { json: true, ...call, feature: FEATURE });
      const t = turnSchema.parse(parseJsonObject(r.text));
      out = { kind, action: t.action, message: turnText(t) };
    } else {
      const { maxTokens, ...call } = INTERVIEW_CALLS.report;
      const r = await moduleAiChat(evaluationSystem(prompt, v), [{ role: "user", content: evaluationUser(v, transcriptText(s.messages)) }], maxTokens, {
        json: true,
        ...call,
        feature: FEATURE,
      });
      const e = evaluationSchema.parse(parseJsonObject(r.text));
      const w = toWriting(e);
      out = { kind, overall: overallScore(e.scores, weights), scores: e.scores, strengths: w.strengths, improvements: w.improvements, missed: w.missed.length };
    }
    return { ok: true, ms: Date.now() - started, out };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/MODULE_AI_NOT_CONFIGURED|no ai key/i.test(msg)) return { ok: false, error: "The Mock interviews AI key isn't set up (AI service)." };
    if (err instanceof z.ZodError || /JSON/i.test(msg)) return { ok: false, error: "The reply didn't fit the format the interview needs, so a real interview would retry it." };
    return { ok: false, error: "The AI didn't answer. Try again in a moment." };
  }
}

export async function compareInterviewPromptsAction(input: unknown): Promise<Result> {
  await requireAdmin();
  const p = inputSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the comparison and try again." };
  const sample = COMPARE_SAMPLES.find((s) => s.id === p.data.sampleId);
  if (!sample) return { ok: false, error: "Pick a sample interview." };
  const { kind, prompt } = p.data;
  const answerNo = p.data.answerNo ?? 1;
  const { weights } = await getModuleSettings();
  const [builtIn, yours] = await Promise.all([runOne(kind, DEFAULT_PROMPTS[kind], sample, answerNo, weights), runOne(kind, prompt, sample, answerNo, weights)]);
  return { ok: true, builtIn, yours };
}
