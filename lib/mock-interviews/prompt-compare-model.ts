// Shapes for Module settings → Prompts → Compare (actions/admin-interview-prompt-compare.ts). Client-safe.

import type { MetricScores } from "./model";

export type InterviewCompareKind = "questionPlan" | "interviewer" | "evaluation";

export const INTERVIEW_COMPARE_TITLES: Record<InterviewCompareKind, string> = {
  questionPlan: "Compare: question plan",
  interviewer: "Compare: interviewer",
  evaluation: "Compare: evaluation",
};

type Point = { headline: string; detail: string };

export type InterviewCompareOutput =
  | { kind: "questionPlan"; opening: string; questions: { question: string; tip: string; topic: string | null }[] }
  | { kind: "interviewer"; action: "follow_up" | "next_question" | "close" | "end"; message: string }
  | { kind: "evaluation"; overall: number; scores: MetricScores; strengths: Point[]; improvements: Point[]; missed: number };

export type InterviewCompareSide = { ok: true; ms: number; out: InterviewCompareOutput } | { ok: false; error: string };

export const TURN_ACTION_LABELS = { follow_up: "Follow-up", next_question: "Next question", close: "Asks for their questions", end: "Ends the interview" } as const;
