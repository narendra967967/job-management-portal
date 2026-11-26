import "server-only";

import { eq, getTableColumns } from "drizzle-orm";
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

// Every column but the old encrypted key (central AI keeps keys in ai_keys):
// in development React sends awaited server values to the browser as debug info.
const CONFIG_COLUMNS = Object.fromEntries(
  Object.entries(getTableColumns(mockInterviewConfig)).filter(([name]) => name !== "aiKeyCiphertext"),
) as Omit<ReturnType<typeof getTableColumns<typeof mockInterviewConfig>>, "aiKeyCiphertext">;
type ConfigRow = Omit<typeof mockInterviewConfig.$inferSelect, "aiKeyCiphertext">;

export const MODULE_DEFAULTS: ModuleSettings = {
  aiState: "coming_soon",
  humanState: "coming_soon",
  applicationsOpen: false,
  pauseBookings: false,
  inputCostPerMTokPaise: 0,
  cachedInputCostPerMTokPaise: 0,
  outputCostPerMTokPaise: 0,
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
    inputCostPerMTokPaise: r.aiInputCostPerMTokPaise,
    cachedInputCostPerMTokPaise: r.aiCachedInputCostPerMTokPaise,
    outputCostPerMTokPaise: r.aiOutputCostPerMTokPaise,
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
  const [r] = await db.select(CONFIG_COLUMNS).from(mockInterviewConfig).where(eq(mockInterviewConfig.id, "app"));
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
