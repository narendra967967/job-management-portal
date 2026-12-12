import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { mockInterviewConfig } from "@/db/schema";
import {
  AI_DURATIONS,
  DEFAULT_PRICING,
  DEFAULT_PROMPTS,
  DEFAULT_WEIGHTS,
  INTERVIEW_CATEGORIES,
  type Difficulty,
  type InterviewSettingsSnapshot,
  type ModuleSettings,
} from "./model";

// Admin → Mock interviews → Module settings, read on the server. The single
// "app" row is created on the first save; until then the defaults apply.

// The AI keys live in ai_keys (central AI); this table holds no secrets.
type ConfigRow = typeof mockInterviewConfig.$inferSelect;

export const MODULE_DEFAULTS: ModuleSettings = {
  aiState: "coming_soon",
  humanState: "coming_soon",
  applicationsOpen: false,
  pauseBookings: false,
  categories: [...INTERVIEW_CATEGORIES],
  categoryIcons: {},
  durations: [...AI_DURATIONS],
  minutesPerQuestion: 2,
  wrapUpMinutes: 10,
  resumeWindowMinutes: 15,
  paceGraceMinutes: 5,
  bookingValidDays: 30,
  expiryReminderDays: 3,
  pricing: DEFAULT_PRICING,
  weights: DEFAULT_WEIGHTS,
  prompts: DEFAULT_PROMPTS,
};

function toSettings(r: ConfigRow | undefined): ModuleSettings {
  if (!r) return MODULE_DEFAULTS;
  return {
    aiState: r.aiState === "open" ? "open" : "coming_soon",
    humanState: r.humanState === "open" ? "open" : "coming_soon",
    applicationsOpen: r.applicationsOpen,
    pauseBookings: r.pauseBookings,
    categories: r.categories.length ? r.categories : MODULE_DEFAULTS.categories,
    categoryIcons: r.categoryIcons ?? {},
    durations: r.durations.length ? [...r.durations].sort((a, b) => a - b) : MODULE_DEFAULTS.durations,
    minutesPerQuestion: r.minutesPerQuestion,
    wrapUpMinutes: r.wrapUpMinutes,
    resumeWindowMinutes: r.resumeWindowMinutes,
    paceGraceMinutes: r.paceGraceMinutes,
    bookingValidDays: r.bookingValidDays,
    expiryReminderDays: r.expiryReminderDays,
    pricing: { ...DEFAULT_PRICING, ...r.pricing },
    weights: { ...DEFAULT_WEIGHTS, ...r.weights },
    prompts: {
      questionPlan: r.promptQuestionPlan || DEFAULT_PROMPTS.questionPlan,
      interviewer: r.promptInterviewer || DEFAULT_PROMPTS.interviewer,
      evaluation: r.promptEvaluation || DEFAULT_PROMPTS.evaluation,
    },
  };
}

export async function getModuleSettings(): Promise<ModuleSettings> {
  const [r] = await db.select().from(mockInterviewConfig).where(eq(mockInterviewConfig.id, "app"));
  return toSettings(r);
}

/**
 * Whether candidates see AI interviews: admin's Open / Coming soon switch
 * (Module settings → Availability) alone decides, in every environment. It
 * starts on Coming soon, so a new environment stays closed until admin opens it.
 */
export function aiInterviewsOpen(s: Pick<ModuleSettings, "aiState">): boolean {
  return s.aiState === "open";
}

export async function candidateAiOpen(): Promise<boolean> {
  return aiInterviewsOpen(await getModuleSettings());
}

/**
 * Conversation mode (docs/interview-prep/conversation-mode-plan.md): the
 * interviewer speaks and the candidate talks. Being built, so development only;
 * phase 3 replaces this with the switch in Interview settings.
 */
export function conversationModeOn(): boolean {
  return process.env.NODE_ENV !== "production";
}

/**
 * For the public site: whether the AI mock interviews landing page and its
 * links show (only while the switch is Open). False when the database can't be
 * reached, as during `next build`.
 */
export async function publicAiInterviewsOpen(): Promise<boolean> {
  try {
    return await candidateAiOpen();
  } catch {
    return false;
  }
}

/** The settings a new booking keeps for itself (D36). */
export function settingsSnapshot(s: ModuleSettings, difficulty: Difficulty): InterviewSettingsSnapshot {
  return {
    minutesPerQuestion: s.minutesPerQuestion,
    wrapUpMinutes: s.wrapUpMinutes,
    resumeWindowMinutes: s.resumeWindowMinutes,
    paceGraceMinutes: s.paceGraceMinutes,
    bookingValidDays: s.bookingValidDays,
    pricing: s.pricing[difficulty],
    weights: s.weights,
  };
}
