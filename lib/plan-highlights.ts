// What each plan includes, worded from its stored limits and switches (never
// hand-typed), so the pricing cards, the homepage FAQ and llms.txt always match
// what lib/entitlements.ts enforces. Pure functions: safe on server and client.

import type { PublicPlan } from "@/lib/pricing";
import { atsLimitShort, atsLimitText, compareAtsLimits } from "@/lib/ats-reports/limits";

type Caps = Pick<
  PublicPlan,
  | "name"
  | "limitActiveLeads"
  | "limitResumes"
  | "isFree"
  | "aiActions"
  | "allowAiDrafts"
  | "allowAiEmailReading"
  | "allowNotes"
  | "allowSalaryInsight"
  | "atsReportsLimit"
  | "atsReportsPeriod"
  | "allowCustomPrompts"
  | "prioritySupport"
> &
  Partial<Pick<PublicPlan, "aiInterviewsIncluded" | "aiInterviewsIncludedYearly">>;

/**
 * "app": the words used inside the app and in reminder emails (leads, résumés,
 * AI actions). "public": the public site's words (jobs, resumes, plain feature
 * names), without AI actions, and with practice interviews when `interviews` is
 * on. A plan whose value is 0 or off never gets that line (owner, December 17, 2026).
 */
export interface HighlightOptions {
  words?: "app" | "public";
  /** Public only: AI mock interviews are open, so plans that include them say so. */
  interviews?: boolean;
  /** Public only: the card shows the yearly price, so included interviews count per year. */
  yearly?: boolean;
}

interface Capability {
  /** Short name for the comparison table (public words). */
  label: string;
  /** Bullet text, or null when the plan doesn't include it. */
  bullet: (p: Caps, o: HighlightOptions) => string | null;
  /** Table cell: true / false for a switch, text for a number; false when not included. */
  cell: (p: Caps, o: HighlightOptions) => string | boolean;
  /** -1 / 0 / 1: is `a` worse, equal or better than `b` on this capability? */
  compare: (a: Caps, b: Caps, o: HighlightOptions) => number;
  /** Only for one set of words. */
  only?: "app" | "public";
}

const n = (v: number) => v.toLocaleString("en-IN");
const atsOf = (p: Caps) => ({ limit: p.atsReportsLimit, period: p.atsReportsPeriod });
/** null = unlimited, which beats any number. */
const cmpLimit = (a: number | null, b: number | null) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : Math.sign(a - b);
const cmpFlag = (a: boolean, b: boolean) => Number(a) - Number(b);
const pub = (o: HighlightOptions) => o.words === "public";
const plural = (v: number, one: string, many: string) => (v === 1 ? one : many);

function limit(
  label: string,
  get: (p: Caps) => number | null,
  text: (v: number | null, o: HighlightOptions) => string,
): Capability {
  return {
    label,
    bullet: (p, o) => {
      const v = get(p);
      return v === null || v > 0 ? text(v, o) : null;
    },
    cell: (p) => {
      const v = get(p);
      return v === null ? "Unlimited" : v > 0 ? n(v) : false;
    },
    compare: (a, b) => cmpLimit(get(a), get(b)),
  };
}

function flag(label: string, get: (p: Caps) => boolean, text: (o: HighlightOptions) => string): Capability {
  return {
    label,
    bullet: (p, o) => (get(p) ? text(o) : null),
    cell: (p) => get(p),
    compare: (a, b) => cmpFlag(get(a), get(b)),
  };
}

/** Included practice interviews for the period a card shows: Free counts once, paid per month or year. */
function interviewsOf(p: Caps, o: HighlightOptions): number {
  if (p.isFree) return p.aiInterviewsIncluded ?? 0;
  return (o.yearly ? p.aiInterviewsIncludedYearly : p.aiInterviewsIncluded) ?? 0;
}
const interviewsPer = (p: Caps, o: HighlightOptions) => (p.isFree ? "to try it" : o.yearly ? "a year" : "a month");

const AFTER: Record<string, string> = { day: "a day", month: "a month", total: "in total" };

// Display order on the cards and in the table.
const CAPABILITIES: Capability[] = [
  limit("Jobs", (p) => p.limitActiveLeads, (v, o) =>
    pub(o) ? (v === null ? "Unlimited jobs" : `Up to ${n(v)} jobs`) : v === null ? "Unlimited active leads" : `Up to ${n(v)} active leads`,
  ),
  limit("Resumes", (p) => p.limitResumes, (v, o) => {
    const word = pub(o) ? ["resume", "resumes"] : ["résumé", "résumés"];
    return v === null ? `Unlimited ${word[1]}` : v === 1 ? `1 ${word[0]}` : `Up to ${n(v)} ${word[1]}`;
  }),
  // AI as an estimate of actions, never tokens (central AI D20). In-app only.
  {
    label: "AI actions",
    only: "app",
    bullet: (p) =>
      p.aiActions === null ? "Unlimited AI" : p.aiActions > 0 ? `About ${n(p.aiActions)} AI actions ${p.isFree ? "included" : "a month"}` : null,
    cell: (p) => (p.aiActions === null ? "Unlimited" : p.aiActions > 0 ? `About ${n(p.aiActions)}` : false),
    compare: (a, b) => cmpLimit(a.aiActions, b.aiActions),
  },
  flag("AI-written messages to recruiters", (p) => p.allowAiDrafts, (o) => (pub(o) ? "AI-written messages to recruiters" : "AI outreach drafts")),
  flag("Job alerts from many more job sites", (p) => p.allowAiEmailReading, (o) =>
    pub(o) ? "Job alerts from many more job sites" : "AI reading of alerts from more job sites",
  ),
  flag("A private notepad", (p) => p.allowNotes, (o) => (pub(o) ? "A private notepad" : "Personal notes")),
  flag("Salary estimate", (p) => p.allowSalaryInsight, (o) => (pub(o) ? "Salary estimate for every job" : "Salary insight for every job")),
  {
    label: "Resume checks",
    bullet: (p, o) => {
      if (!pub(o)) return atsLimitText(atsOf(p));
      const { limit: v, period } = atsOf(p);
      return v === null ? "Unlimited resume checks" : v > 0 ? `${n(v)} resume ${plural(v, "check", "checks")} ${AFTER[period] ?? ""}`.trim() : null;
    },
    cell: (p) => atsLimitShort(atsOf(p)) ?? false,
    compare: (a, b) => compareAtsLimits(atsOf(a), atsOf(b)),
  },
  flag("Set how the AI writes for you", (p) => p.allowCustomPrompts, (o) => (pub(o) ? "Set how the AI writes for you" : "Custom AI prompts")),
  flag("Priority support", (p) => p.prioritySupport, () => "Priority support"),
  {
    label: "Practice interviews included",
    only: "public",
    bullet: (p, o) => {
      if (!o.interviews) return null;
      const v = interviewsOf(p, o);
      return v > 0 ? `${n(v)} practice ${plural(v, "interview", "interviews")} ${interviewsPer(p, o)}` : null;
    },
    cell: (p, o) => {
      if (!o.interviews) return false;
      const v = interviewsOf(p, o);
      return v > 0 ? `${n(v)} ${interviewsPer(p, o)}` : false;
    },
    compare: (a, b, o) => (o.interviews ? Math.sign(interviewsOf(a, o) - interviewsOf(b, o)) : 0),
  },
];

const capsFor = (o: HighlightOptions) => CAPABILITIES.filter((c) => !c.only || c.only === (o.words ?? "app"));

export interface PlanHighlights {
  /** "Everything in Premium, plus:" when this plan includes all of the previous one. */
  intro: string | null;
  items: string[];
}

/** Card bullets. With the previous (cheaper) plan, a plan that includes all of it
 *  lists only what it adds; otherwise every capability is listed. Anything a plan
 *  doesn't include (0 or off) is left out. */
export function planHighlights(plan: Caps, prev?: Caps, o: HighlightOptions = {}): PlanHighlights {
  const caps = capsFor(o);
  const coversPrev = !!prev && caps.every((c) => c.compare(plan, prev, o) >= 0);
  const items = caps
    .filter((c) => !coversPrev || c.compare(plan, prev!, o) > 0)
    .map((c) => c.bullet(plan, o))
    .filter((b): b is string => !!b);
  return { intro: coversPrev ? `Everything in ${prev!.name}, plus:` : null, items };
}

/** The public comparison table: rows where the plans differ, worded from each plan's values. */
export function planCompareRows<P extends Caps>(plans: P[], o: HighlightOptions): { label: string; cells: (string | boolean)[] }[] {
  return capsFor({ ...o, words: "public" })
    .map((c) => ({ label: c.label, cells: plans.map((p) => c.cell(p, { ...o, words: "public" })) }))
    .filter((r) => r.cells.some((v) => v !== false) && new Set(r.cells.map(String)).size > 1);
}

/** Mid-sentence form: "Unlimited résumés" → "unlimited résumés"; keeps "AI …". */
const lower = (s: string) => (/^[A-Z](?:[a-zé]| )/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

function andList(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** "Premium adds unlimited active leads, … Pro adds …" for paid plans, or "". */
export function upgradeSentence(plans: Caps[], maxPerPlan = 4, o: HighlightOptions = {}): string {
  const parts: string[] = [];
  plans.forEach((p, i) => {
    if (i === 0) return; // the entry plan
    const { intro, items } = planHighlights(p, plans[i - 1], o);
    if (items.length === 0) return;
    const shown = items.slice(0, maxPerPlan).map(lower);
    const more = items.length > maxPerPlan;
    const list = more ? `${shown.join(", ")} and more` : andList(shown);
    parts.push(intro ? `${p.name} adds ${list}` : `${p.name} includes ${list}`);
  });
  return parts.map((s) => `${s}.`).join(" ");
}

/** "Premium or Pro". */
export function orList(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`;
}

/**
 * Which plans include a feature, for public copy: "" when every plan does,
 * "on every paid plan" when all paid plans do and Free doesn't, otherwise
 * "on Premium and Pro"; null when no plan has it.
 */
export function plansScope<P extends Pick<PublicPlan, "name" | "isFree">>(plans: P[], has: (p: P) => boolean): string | null {
  const yes = plans.filter(has);
  if (!yes.length) return null;
  if (yes.length === plans.length) return "";
  const paid = plans.filter((p) => !p.isFree);
  if (paid.length > 1 && paid.every(has) && yes.every((p) => !p.isFree)) return "on every paid plan";
  const names = yes.map((p) => p.name);
  return `on ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]}`;
}

/** The public answer to "Which job sites does it work with?" (Home and the Job tracker page). */
export function jobSitesAnswer<P extends Pick<PublicPlan, "name" | "isFree" | "allowAiEmailReading">>(sites: string, plans: P[]): string {
  const ai = plansScope(plans, (p) => p.allowAiEmailReading);
  return [
    `Job alerts from many sites, for example ${sites}.`,
    ai !== null ? `Alerts from many other job sites work too: AI picks the jobs out of the email for you${ai ? `, ${ai}` : ""}.` : null,
    "If a site isn't on our list yet, ask us to add it from your Email log.",
    "And you can always paste in any other job you find.",
  ]
    .filter(Boolean)
    .join(" ");
}
