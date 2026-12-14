// How many ATS reports a plan gives, in words. Set per plan in admin → Plans &
// Pricing; the pricing page, plan cards, Settings → Plan and the ATS page all
// word it from here, so a new number shows everywhere. Client-safe.

export const ATS_PERIODS = ["day", "month", "total"] as const;
export type AtsPeriod = (typeof ATS_PERIODS)[number];

/** The plan editor's dropdown. */
export const ATS_PERIOD_LABELS: Record<AtsPeriod, string> = {
  day: "per day",
  month: "per month",
  total: "in total, for the whole plan",
};

export const ATS_LIMIT_MAX = 1000;

export interface AtsPlanLimit {
  /** null = unlimited, 0 = not included. */
  limit: number | null;
  period: AtsPeriod;
}

export const atsPeriodOf = (v: string): AtsPeriod => ((ATS_PERIODS as readonly string[]).includes(v) ? (v as AtsPeriod) : "day");

const n = (v: number) => v.toLocaleString("en-IN");
const AFTER: Record<AtsPeriod, string> = { day: "a day", month: "a month", total: "in total" };

/** "10 a day", "2 in total", "Unlimited"; null when not included. */
export function atsLimitShort({ limit, period }: AtsPlanLimit): string | null {
  if (limit === null) return "Unlimited";
  return limit > 0 ? `${n(limit)} ${AFTER[period]}` : null;
}

/** "10 ATS reports a day", for a plan's list of features. */
export function atsLimitText({ limit, period }: AtsPlanLimit): string | null {
  if (limit === null) return "Unlimited ATS reports";
  return limit > 0 ? `${n(limit)} ATS ${limit === 1 ? "report" : "reports"} ${AFTER[period]}` : null;
}

/** Which of two limits gives more, counted over a month. -1 / 0 / 1 for a against b. */
export function compareAtsLimits(a: AtsPlanLimit, b: AtsPlanLimit): number {
  const worth = (x: AtsPlanLimit) => (x.limit === null ? Infinity : x.limit * (x.period === "day" ? 30 : 1));
  const [x, y] = [worth(a), worth(b)];
  return x === y ? 0 : x > y ? 1 : -1;
}

/** Where a person stands against their plan. */
export interface AtsUsage extends AtsPlanLimit {
  used: number;
  /** null = unlimited. */
  left: number | null;
}

/** "8 of 10 left today"; null when there's no limit. */
export function atsLeftText(u: AtsUsage): string | null {
  if (u.limit === null || u.left === null || u.limit === 0) return null;
  const when = u.period === "day" ? " today" : u.period === "month" ? " this month" : "";
  return `${n(u.left)} of ${n(u.limit)} ${u.limit === 1 ? "report" : "reports"} left${when}`;
}

/** Why another check can't run now. */
export function atsUsedUpText(u: AtsPlanLimit): string {
  if (u.limit === 0) return "ATS reports aren't included in your plan. Upgrade your plan to use them.";
  const many = `${n(u.limit ?? 0)} ATS ${u.limit === 1 ? "report" : "reports"}`;
  if (u.period === "day") return `You've used today's ${many}. You get more after midnight.`;
  if (u.period === "month") return `You've used this month's ${many}. You get more on the 1st.`;
  return `You've used the ${many} your plan includes. Upgrade your plan to check more.`;
}
