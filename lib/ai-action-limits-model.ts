// Limits on individual AI buttons, to stop repeated clicking from burning tokens
// (owner, November 29, 2026). Separate from the plan's token limits: these are
// the same for every Free user and for every paid user, set in admin
// Settings → AI. Client-safe.

export const AI_ACTIONS = {
  prompt_test: { label: "AI prompts: Compare", period: "day", perJob: false, noun: "prompt comparisons" },
  ats_check: { label: "Résumé ATS check", period: "day", perJob: false, noun: "ATS checks" },
  salary_insight: { label: "Salary insight", period: "week", perJob: true, noun: "salary estimates" },
  outreach_draft: { label: "Outreach draft", period: "week", perJob: true, noun: "drafts" },
  fit_score: { label: "Fit score and rescore", period: "week", perJob: true, noun: "fit scores" },
  add_with_ai: { label: "Add with AI (text or screenshot)", period: "day", perJob: false, noun: "Add with AI uses" },
} as const;

export type AiAction = keyof typeof AI_ACTIONS;
export const AI_ACTION_KEYS = Object.keys(AI_ACTIONS) as AiAction[];

export type LimitTier = "free" | "paid";
/** Tries allowed per period (per job where the action is per job); null = no limit. */
export type ActionLimits = Record<LimitTier, Record<AiAction, number | null>>;

export const ACTION_LIMIT_MAX = 1000;

const DEFAULTS: Record<AiAction, number> = {
  prompt_test: 5,
  ats_check: 3,
  salary_insight: 7,
  outreach_draft: 7,
  fit_score: 7,
  add_with_ai: 50,
};

export const DEFAULT_ACTION_LIMITS: ActionLimits = { free: { ...DEFAULTS }, paid: { ...DEFAULTS } };

/** A stored value as complete limits: a missing entry takes the default, null stays "no limit". */
export function normalizeActionLimits(raw: unknown): ActionLimits {
  const tier = (t: LimitTier) => {
    const src = (raw as Partial<Record<LimitTier, Record<string, unknown>>> | null)?.[t] ?? {};
    return Object.fromEntries(
      AI_ACTION_KEYS.map((a) => {
        const v = src[a];
        const ok = v === null || (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= ACTION_LIMIT_MAX);
        return [a, ok ? (v as number | null) : DEFAULTS[a]];
      }),
    ) as Record<AiAction, number | null>;
  };
  return { free: tier("free"), paid: tier("paid") };
}

/** "per job, per week" — how admin and users read a limit's period. */
export function actionPeriodLabel(a: AiAction): string {
  const { period, perJob } = AI_ACTIONS[a];
  return `${perJob ? "per job, " : ""}per ${period}`;
}

/** What a user sees when the tries are used up. */
export function actionLimitMessage(a: AiAction, limit: number): string {
  const { period, perJob, noun } = AI_ACTIONS[a];
  if (limit === 0) return "This AI button isn't available on your plan right now.";
  if (period === "day") return `You've used today's ${limit} ${noun}. Try again tomorrow.`;
  return `You've used this week's ${limit} ${noun}${perJob ? " for this job" : ""}. They reset on Monday.`;
}

/** "3 of 5 left today" beside a button. */
export function actionLeftText(a: AiAction, left: number, limit: number): string {
  const { period, perJob } = AI_ACTIONS[a];
  const when = period === "day" ? "today" : `${perJob ? "for this job " : ""}this week`;
  return left === 0 ? `No tries left ${when}` : `${left} of ${limit} left ${when}`;
}
