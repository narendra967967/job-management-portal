// Admin → Mock interviews → AI interview sessions: the shapes the screens read,
// and how an interview's money is worked out. Client-safe.

import type { Difficulty, JobFit, MetricScores, ReportWriting } from "./model";

export type AdminSessionStatus = "completed" | "stopped" | "in_progress" | "failed";

/** Words and characters. Characters include spaces, as voice services count them. */
export interface Said {
  words: number;
  chars: number;
}

export interface AdminSession {
  id: string;
  startedAt: string; // ISO
  user: { name: string; email: string };
  role: string;
  category: string;
  difficulty: Difficulty;
  durationMin: number;
  status: AdminSessionStatus;
  questions: number;
  /** Seconds on the interview clock, time away left out. */
  usedSeconds: number;
  /** Overall score out of 100, once the report is written. */
  score: number | null;
  said: { interviewer: Said; candidate: Said };
  /** Some of the answers were given out loud. */
  spoken: boolean;
  tokensIn: number;
  tokensOut: number;
  /** What the AI charged, in paise (fractions allowed). The voice isn't in it. */
  aiPaise: number;
  voice: {
    /** Characters charged. */
    chars: number;
    /** Before GST. */
    paise: number;
    gstPaise: number;
    /** Messages it couldn't say, so the browser's own voice did. */
    missed: number;
  };
  payment: { kind: "paid"; paise: number } | { kind: "plan" } | { kind: "free" } | { kind: "credit" } | { kind: "pack" } | { kind: "coupon" };
  /** Earned before GST, in paise: what was paid, or the package credit's share of its package. Null for plan interviews, which the plan's price covers. */
  incomePaise: number | null;
  /** This interview was given back: the reason on the replacement booking. */
  credited?: { note: string };
  /** Disconnected and waiting to be resumed (shown as In progress). */
  paused?: boolean;
  /** Stopped by a problem (not abandoned or left without answers), as the dashboard counts it. */
  problem?: boolean;
  /** Finished, but every try at writing the report failed. */
  reportFailed?: boolean;
  /** The user archived it (docs/interview-archive/spec.md). Only their own screens leave it out. */
  archived?: boolean;
}

/** Everything the interview cost, the voice's GST included. */
export const costOf = (s: Pick<AdminSession, "aiPaise" | "voice">) => s.aiPaise + s.voice.paise + s.voice.gstPaise;
/** Null when its income can't be told apart from a plan's price. */
export const profitOf = (s: Pick<AdminSession, "aiPaise" | "voice" | "incomePaise">) => (s.incomePaise === null ? null : s.incomePaise - costOf(s));

/** Paise with paisa always shown: costs are small, and rounding hides them. */
export const exact = (paise: number) => `${paise < -0.5 ? "-" : ""}₹${(Math.abs(paise) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface SessionEvent {
  kind: string;
  text: string;
  /** Seconds on the interview clock. */
  clockSeconds: number;
}

/** One part of an interview's cost: the plan, the replies, the report or the voice. */
export interface CostStep {
  feature: string;
  label: string;
  /** For the voice: the company that made it. */
  voiceBy: string | null;
  calls: number;
  failed: number;
  tokensIn: number;
  tokensOut: number;
  chars: number;
  paise: number;
}

export interface SessionMessage {
  id: string;
  from: "interviewer" | "candidate";
  kind: string;
  questionNo: number | null;
  text: string;
  spoken: boolean;
  clockSeconds: number;
}

/** One interview, in full. What was said, the report and the candidate's papers come only once it's over. */
export interface AdminSessionDetail {
  session: AdminSession;
  over: boolean;
  /** How the resume fits the job, from the job brief read before the questions. */
  fit: JobFit | null;
  industry: string;
  company: string | null;
  topics: string[];
  resumeLabel: string;
  leadLabel: string | null;
  endReason: string | null;
  endedAt: string | null;
  awaySeconds: number;
  model: string | null;
  planName: string | null;
  /** Who spoke, at the end if it changed, and the company. Null when typed, or before December 20, 2026. */
  voice: string | null;
  /** Empty when the calls weren't kept by interview yet, or their log has been cleared. */
  steps: CostStep[];
  messages: SessionMessage[];
  resumeText: string;
  jobDescription: string;
  report: { scores: MetricScores; overall: number; writing: ReportWriting; submittedAt: string | null } | null;
  events: SessionEvent[];
}

/** What a voice service was asked for in half an hour, interviews and samples apart. */
export interface VoiceUse {
  at: string; // ISO
  /** The voice company's id. */
  provider: string;
  sample: boolean;
  calls: number;
  failed: number;
  chars: number;
  paise: number;
}

/** "m:ss" on the interview clock. */
export function clockLabel(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
