// Who a popup is for, where, at what hour, and how often (docs/popups/plan.md,
// Rules tab). Pure: the server decides with these, the browser adds what only it
// remembers, and the checks run them directly.

import type { Popup } from "./model";
import { pageOf } from "./pages";
import { DEVICES, type Condition, type PopupRules } from "./rules";

const DAY = 86_400_000;
const INDIA_MS = 5.5 * 3_600_000;

/* ---------------- where ---------------- */

/** Choosing a page includes the pages under it; Home is only Home. */
const under = (path: string, page: string) => path === page || (page !== "/" && path.startsWith(`${page}/`));

export function showsOn(p: Pick<Popup, "area" | "rules">, path: string): boolean {
  const at = pageOf(path);
  if (!at || (p.area !== "both" && p.area !== at.area)) return false;
  const r = p.rules.pages;
  if (r.mode === "all") return !r.except.some((x) => under(path, x));
  return r.list.some((x) => under(path, x)) || r.contains.some((x) => path.toLowerCase().includes(x.toLowerCase()));
}

/* ---------------- when ---------------- */

/** Days and hours, in India time. */
export function openNow(h: PopupRules["hours"], now = Date.now()): boolean {
  const t = new Date(now + INDIA_MS);
  if (h.days.length && !h.days.includes(t.getUTCDay())) return false;
  const clock = t.toISOString().slice(11, 16);
  return !h.from || !h.to || (clock >= h.from && clock < h.to);
}

/* ---------------- who ---------------- */

export interface Account {
  /** Null = no plan at all. */
  plan: { id: string; free: boolean } | null;
  planEndsAt: Date | null;
  joinedAt: Date;
  paid: boolean;
  interview: boolean;
}

export interface Visitor {
  device: string;
  /** From the link they arrived by, "" = none. */
  campaign: string;
  /** The site they came from, "" = none. */
  from: string;
  /** Null when they aren't logged in. */
  account: Account | null;
  /** Has this account used the popup's own discount code? */
  usedCode: boolean;
}

function holds(c: Condition, v: Visitor, now: number): boolean {
  const a = v.account;
  const value = c.value.trim().toLowerCase();
  const ended = !!a?.planEndsAt && a.planEndsAt.getTime() <= now;
  switch (c.key) {
    case "login":
      return !!a;
    case "plan":
      if (!a) return false;
      if (value === "ended") return ended;
      if (ended || !a.plan) return false;
      return value === "free" ? a.plan.free : value === "paid" ? !a.plan.free : a.plan.id === c.value;
    case "age":
      return !!a && now - a.joinedAt.getTime() <= c.n * DAY;
    case "planEnds":
      return !!a?.planEndsAt && !ended && a.planEndsAt.getTime() - now <= c.n * DAY;
    case "paid":
      return !!a?.paid;
    case "interview":
      return !!a?.interview;
    case "usedCode":
      return v.usedCode;
    case "device":
      return v.device in DEVICES && v.device === value;
    case "campaign":
      return !!value && v.campaign.trim().toLowerCase() === value;
    case "from":
      return !!value && v.from.toLowerCase().includes(value);
  }
}

/** One matching group is enough; everything in it must match. No conditions = everyone. */
export function isFor(groups: Condition[][], v: Visitor, now = Date.now()): boolean {
  const real = groups.filter((g) => g.length);
  return (
    !real.length ||
    real.some((g) =>
      g.every((c) => {
        // "Joined more than 30 days ago" isn't true of someone who never joined.
        if (c.key === "age" && !v.account) return false;
        return holds(c, v, now) !== c.not;
      }),
    )
  );
}

/* ---------------- how often ---------------- */

export interface Seen {
  times: number;
  /** When it last opened, in ms. */
  at: number;
  clicked: boolean;
  /** The visit it last opened in; only the browser knows visits. */
  visit?: number;
}

/** Whether it may open again for someone who has seen it. `visit` is null on the server. */
export function mayShow(o: PopupRules["often"], seen: Seen | undefined, visit: number | null, now = Date.now()): boolean {
  if (!seen || seen.times < 1) return true;
  if (o.kind === "once" || (o.stopAfterClick && seen.clicked)) return false;
  if (o.max !== null && seen.times >= o.max) return false;
  if (o.kind === "visit") return visit === null || seen.visit !== visit;
  return o.kind !== "days" || now - seen.at >= o.days * DAY;
}
