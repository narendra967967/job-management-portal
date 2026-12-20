// What this browser remembers about popups: the current visit, and which popups
// it has seen. Nothing here leaves the browser except the campaign and the site
// someone came from, sent to choose a popup and not stored. Browser only.

import type { Seen } from "./match";

const KEY = "jt_popups";
/** Half an hour away starts a new visit, whatever number of tabs are open. */
const VISIT_MS = 30 * 60_000;
const MOST = 50;

export interface Visit {
  /** When it started, which also names it. */
  id: number;
  at: number;
  /** The different pages opened in it. */
  pages: string[];
  /** The popups that opened by themselves in it. */
  shown: string[];
  campaign: string;
  from: string;
}
interface Memory {
  visit: Visit;
  seen: Record<string, Seen>;
}

// For browsers that refuse storage: at least the page they're on remembers.
let held: Memory | null = null;

function read(now: number): Memory {
  let m = held;
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    const x = raw as Memory | null;
    if (x && typeof x.visit?.id === "number" && typeof x.visit.at === "number" && Array.isArray(x.visit.pages) && Array.isArray(x.visit.shown) && x.seen && typeof x.seen === "object") m = x;
  } catch {}
  const fresh: Visit = { id: now, at: now, pages: [], shown: [], campaign: "", from: "" };
  if (!m) return { visit: fresh, seen: {} };
  return now - m.visit.at > VISIT_MS ? { visit: fresh, seen: m.seen } : m;
}

function write(m: Memory) {
  held = m;
  // The oldest go first, so it can't grow for ever.
  const keep = Object.entries(m.seen)
    .sort(([, a], [, b]) => b.at - a.at)
    .slice(0, MOST);
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...m, seen: Object.fromEntries(keep) }));
  } catch {}
}

/** Someone opened a page. Also notes the campaign link or site that brought them. */
export function notePage(path: string, now = Date.now()): Visit {
  const m = read(now);
  const v = m.visit;
  v.at = now;
  if (!v.pages.includes(path)) v.pages = [...v.pages, path].slice(-MOST);
  const campaign = new URLSearchParams(window.location.search).get("utm_campaign");
  if (campaign) v.campaign = campaign.slice(0, 100);
  try {
    const from = new URL(document.referrer).hostname;
    if (from && from !== window.location.hostname) v.from = from.slice(0, 100);
  } catch {}
  write(m);
  return v;
}

export const recall = (id: string, now = Date.now()) => {
  const m = read(now);
  return { visit: m.visit, seen: m.seen[id] as Seen | undefined };
};

/** `byItself` is false for one opened by a click, which doesn't use up the visit's limit. */
export function noteShown(id: string, byItself: boolean, now = Date.now()) {
  if (!byItself) return;
  const m = read(now);
  const was = m.seen[id];
  m.visit.at = now;
  if (!m.visit.shown.includes(id)) m.visit.shown = [...m.visit.shown, id];
  m.seen[id] = { times: (was?.times ?? 0) + 1, at: now, clicked: was?.clicked ?? false, visit: m.visit.id };
  write(m);
}

export function noteClicked(id: string, now = Date.now()) {
  const m = read(now);
  if (!m.seen[id]) return;
  m.seen[id].clicked = true;
  write(m);
}
