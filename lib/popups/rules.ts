// When, where and to whom a popup shows (docs/popups/plan.md, Rules tab), the
// sentence that says so in plain words, and what's still missing before it can
// go live. Client-safe and pure, so the server can use the same checks.

import type { CodeInfo, Popup, PopupArea } from "./model";
import { pageLabel, pagesFor } from "./pages";
import { TOKENS } from "./pieces";

export const CONDITIONS = {
  login: { label: "Logged in", account: false },
  plan: { label: "Plan", account: true },
  age: { label: "Account age", account: true },
  planEnds: { label: "Plan ending soon", account: true },
  paid: { label: "Has paid before", account: true },
  interview: { label: "Has taken an AI mock interview", account: true },
  usedCode: { label: "Has used this popup's code", account: true },
  device: { label: "Device", account: false },
  campaign: { label: "Campaign link", account: false },
  from: { label: "Came from a site", account: false },
} as const;
export type ConditionKey = keyof typeof CONDITIONS;

export interface Condition {
  id: string;
  key: ConditionKey;
  /** Turned around: "isn't", "hasn't". */
  not: boolean;
  /** A plan, a device, or text to look for. */
  value: string;
  /** Days, for age and planEnds. */
  n: number;
}

export const DEVICES = { computer: "a computer", tablet: "a tablet", phone: "a phone" } as const;
/** Plan choices that aren't one certain plan; those are added with their names. */
export const PLAN_KINDS = { free: "the free plan", paid: "a paid plan", ended: "a plan that has ended" } as const;

export const OPENS = {
  now: "Right away",
  delay: "After some seconds",
  scroll: "After scrolling",
  exit: "When leaving",
  idle: "After no activity",
  pages: "After some pages",
  click: "On a click",
} as const;
export type OpenKind = keyof typeof OPENS;

export const OFTEN = { always: "Every time", visit: "Once per visit", days: "Once every so many days", once: "Once ever" } as const;
export type OftenKind = keyof typeof OFTEN;

export interface PopupRules {
  pages: { mode: "all" | "some"; list: string[]; contains: string[]; except: string[] };
  /** Any group can match; everything inside a group must. No conditions = everyone. */
  groups: Condition[][];
  open: { kind: OpenKind; seconds: number; percent: number; pages: number; selector: string };
  often: { kind: OftenKind; days: number; max: number | null; stopAfterClick: boolean };
  close: { delay: number; outside: boolean; auto: number | null; onButton: boolean };
  /** India time. No days = every day; empty times = all day. */
  hours: { days: number[]; from: string; to: string };
}

/** [lowest, highest] */
export const RULE_LIMITS = {
  seconds: [1, 300],
  percent: [5, 100],
  pages: [2, 20],
  days: [1, 365],
  max: [1, 100],
  closeDelay: [0, 10],
  auto: [3, 120],
  conditionDays: [1, 365],
} as const satisfies Record<string, readonly [number, number]>;
export const MAX_GROUPS = 5;
export const MAX_CONDITIONS = 6;
export const MAX_CONTAINS = 10;

export const DEFAULT_RULES: PopupRules = {
  pages: { mode: "all", list: [], contains: [], except: [] },
  groups: [],
  open: { kind: "delay", seconds: 5, percent: 50, pages: 3, selector: "" },
  often: { kind: "days", days: 7, max: null, stopAfterClick: true },
  close: { delay: 0, outside: true, auto: null, onButton: true },
  hours: { days: [], from: "", to: "" },
};

/* ---------------- dates, in India time ---------------- */

const INDIA = "Asia/Kolkata";
const INDIA_MS = 5.5 * 3_600_000;
export const indiaDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: INDIA });
/** For a datetime-local box. */
export const toIndiaInput = (iso: string | null) => (iso ? new Date(Date.parse(iso) + INDIA_MS).toISOString().slice(0, 16) : "");
export const fromIndiaInput = (v: string) => (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v) ? new Date(`${v}:00+05:30`).toISOString() : null);

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const clock = (hm: string) => {
  const [h, m] = hm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/* ---------------- in plain words ---------------- */

const list = (xs: string[], word = "and") => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} ${word} ${xs[xs.length - 1]}`);
const some = (xs: string[], word = "and") => (xs.length > 4 ? list([...xs.slice(0, 3), `${xs.length - 3} more`], word) : list(xs, word));
const times = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** One condition, as the end of "people who …". */
export function conditionText(c: Condition, plans: Record<string, string>): string {
  const t = c.value.trim();
  switch (c.key) {
    case "login":
      return c.not ? "aren't logged in" : "are logged in";
    case "plan":
      return `${c.not ? "aren't" : "are"} on ${PLAN_KINDS[t as keyof typeof PLAN_KINDS] ?? plans[t] ?? "a plan you haven't chosen yet"}`;
    case "age":
      return c.not ? `joined more than ${times(c.n, "day")} ago` : `joined in the last ${times(c.n, "day")}`;
    case "planEnds":
      return `${c.not ? "don't have" : "have"} a plan ending within ${times(c.n, "day")}`;
    case "paid":
      return c.not ? "have never paid" : "have paid before";
    case "interview":
      return c.not ? "haven't taken an AI mock interview" : "have taken an AI mock interview";
    case "usedCode":
      return c.not ? "haven't used the code" : "have used the code";
    case "device":
      return `${c.not ? "aren't" : "are"} on ${DEVICES[t as keyof typeof DEVICES] ?? "a device you haven't chosen yet"}`;
    case "campaign":
      return `${c.not ? "didn't come" : "came"} from a link with the campaign “${t || "…"}”`;
    case "from":
      return `${c.not ? "didn't come" : "came"} from a site with “${t || "…"}” in its address`;
  }
}

const inArea = (paths: string[], area: PopupArea) => {
  const known = new Set(pagesFor(area).map((p) => p.path));
  return paths.filter((p) => known.has(p));
};

export interface RuleNames {
  /** Plan id → name. */
  plans: Record<string, string>;
  /** By the code itself. */
  codes: Record<string, CodeInfo>;
  /** Links that carry a code are turned off in Settings, so no button can fill one in. */
  linksOff?: boolean;
}

/** The whole rule set in one sentence. */
export function describe(p: Popup, names: RuleNames): string {
  const r = p.rules;
  const every = { public: "every public page", dashboard: "every dashboard page", both: "every page" }[p.area];
  const chosen = inArea(r.pages.list, p.area).map(pageLabel);
  const contains = r.pages.contains.map((c) => `“${c}”`);
  const where =
    r.pages.mode === "all"
      ? every
      : list([...(chosen.length ? [some(chosen)] : []), ...(contains.length ? [`pages with ${some(contains, "or")} in the address`] : [])]) || "no page yet";
  const except = inArea(r.pages.except, p.area).map(pageLabel);

  const groups = r.groups.filter((g) => g.length);
  const who = groups.length ? `to people who ${groups.map((g) => list(g.map((c) => conditionText(c, names.plans)))).join(", or who ")}` : "to everyone";

  const when = {
    now: "as soon as the page opens",
    delay: `${times(r.open.seconds, "second")} after the page opens`,
    scroll: `after they scroll ${r.open.percent}% of the page`,
    exit: "when they're about to leave",
    idle: `after ${times(r.open.seconds, "second")} without activity`,
    pages: `once they've opened ${times(r.open.pages, "page")}`,
    click: "when they click its link",
  }[r.open.kind];

  const parts = [`Shows on ${where}${except.length && r.pages.mode === "all" ? `, except ${some(except)},` : ""} ${who}`, when];
  if (r.open.kind !== "click") {
    parts.push({ always: "every time", visit: "once per visit", days: r.often.days === 1 ? "once a day" : `once every ${r.often.days} days`, once: "only once" }[r.often.kind]);
    if (r.often.max !== null && r.often.kind !== "once") parts.push(`up to ${times(r.often.max, "time")} in all`);
  }
  const { days, from, to } = r.hours;
  if (days.length && days.length < 7) {
    const sorted = [...days].sort();
    const key = sorted.join("");
    parts.push(key === "12345" ? "on weekdays" : key === "06" ? "on weekends" : `on ${list(sorted.map((d) => WEEKDAYS[d]))}`);
  }
  if (from && to) parts.push(`between ${clock(from)} and ${clock(to)}`);
  if (p.startsAt) parts.push(`from ${indiaDate(p.startsAt)}`);
  if (p.endsAt) parts.push(`until ${indiaDate(p.endsAt)}`);
  let out = parts.join(", ").replace(/,,/g, ",");
  if (r.often.stopAfterClick && r.often.kind !== "once" && r.open.kind !== "click") out += ". It stops for anyone who clicks it";
  if (p.code) out += `. It ends with the code ${p.code}`;
  return `${out}.`;
}

/* ---------------- what's missing ---------------- */

export type ProblemTab = "Content" | "Rules";
export interface Problem {
  tab: ProblemTab;
  text: string;
}

/** A page of ours, or a secure link to another site. */
export const isLink = (href: string) => /^\/(?!\/)/.test(href) || /^https:\/\/[^\s]+\.[^\s]+$/i.test(href);
const words = (html: string) => html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();

/** Everything that would stop this popup from working. Empty = it can go live. */
export function problems(p: Pick<Popup, "area" | "startsAt" | "endsAt" | "code" | "content" | "rules">, names: RuleNames, now = Date.now()): Problem[] {
  const out: Problem[] = [];
  const add = (tab: ProblemTab, text: string) => out.push({ tab, text });
  const c = p.content;
  const own = c.mode === "html";
  const all = own ? c.html : `${c.heading} ${c.body}`;

  if (own ? !words(c.html) && !/<(img|svg)\b/i.test(c.html) : !c.heading.trim() && !words(c.body)) add("Content", "Write what the popup says.");
  if (own && !c.heading.trim()) add("Content", "Give it a title for screen readers.");
  const usesMain = own ? /href\s*=\s*["']#main["']/i.test(c.html) : !!c.button.label.trim();
  if (usesMain && !isLink(c.button.href)) add("Content", "The main button needs a page to open.");
  if (!own && c.second.label.trim() && c.second.action === "open" && !isLink(c.second.href)) add("Content", "The second button needs a page to open.");
  if (usesMain && c.button.action === "apply" && !p.code) add("Content", "The main button uses a discount code, so choose one.");
  if (usesMain && c.button.action === "apply" && names.linksOff) add("Content", "The main button can't fill in the code while discount links are off in Settings → Coupons & discounts.");
  if (usesMain && c.button.action === "apply" && c.button.href && !c.button.href.startsWith("/")) add("Content", "The main button can fill in the code only on a page of ours.");
  if (all.includes(TOKENS.code) && !p.code) add("Content", "It shows a discount code, so choose one.");
  const code = names.codes[p.code];
  const codeEnds = code?.endsAt ?? null;
  if (all.includes(TOKENS.countdown) && !p.endsAt && !codeEnds) add("Content", "The countdown needs an end. Set an end date, or choose a code that ends.");

  const r = p.rules;
  if (r.pages.mode === "some" && !inArea(r.pages.list, p.area).length && !r.pages.contains.length) add("Rules", "Choose at least one page.");
  for (const x of r.groups.flat()) {
    if (x.key === "plan" && !(x.value in PLAN_KINDS) && !(x.value in names.plans)) add("Rules", "Choose a plan for the Plan condition.");
    if (x.key === "device" && !(x.value in DEVICES)) add("Rules", "Choose a device for the Device condition.");
    if ((x.key === "campaign" || x.key === "from") && !x.value.trim()) add("Rules", `Fill in the “${CONDITIONS[x.key].label}” condition.`);
    if (x.key === "usedCode" && !p.code) add("Rules", "The condition about the code needs a discount code, on the Content tab.");
  }
  const groups = r.groups.filter((g) => g.length);
  const never = (g: Condition[]) => {
    const out = g.some((x) => x.key === "login" && x.not);
    // Logged out people have no account to check, nor a date they joined, and the dashboard needs a login.
    return out && (p.area === "dashboard" || g.some((x) => x.key === "age" || (x.key === "login" && !x.not) || (CONDITIONS[x.key].account && !x.not)));
  };
  if (groups.length && groups.every(never)) add("Rules", p.area === "dashboard" ? "Nobody can match: the dashboard is only for people who are logged in." : "Nobody can match: people who aren't logged in have no account to check.");
  if (r.open.kind === "exit" && groups.length && groups.every((g) => g.some((x) => x.key === "device" && !x.not && x.value !== "computer"))) add("Rules", "“When leaving” works only on computers.");
  if (p.startsAt && p.endsAt && p.startsAt >= p.endsAt) add("Rules", "The end must be after the start.");
  else if (p.endsAt && Date.parse(p.endsAt) <= now) add("Rules", "The end date has passed.");
  if (p.code) {
    if (!code) add("Content", "That discount code no longer exists.");
    else if (code.status === "ended" || (codeEnds && Date.parse(codeEnds) <= now)) add("Content", "That discount code has ended.");
    else if (code.status === "used_up") add("Content", "That discount code is used up.");
    else if (code.status === "paused") add("Content", "That discount code is paused.");
    else if (code.startsAt && Date.parse(code.startsAt) > Math.max(now, p.startsAt ? Date.parse(p.startsAt) : 0)) add("Rules", `That discount code starts on ${indiaDate(code.startsAt)}. Start the popup then, or later.`);
  }
  if (!!r.hours.from !== !!r.hours.to) add("Rules", "Set both times, or neither.");
  else if (r.hours.from && r.hours.from >= r.hours.to) add("Rules", "The closing time must be after the opening time.");
  return out.filter((x, i) => out.findIndex((y) => y.text === x.text) === i);
}
