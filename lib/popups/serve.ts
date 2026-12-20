import "server-only";

// Popups on the site (docs/popups/plan.md, step 4): which ones this person may
// get on this page, and counting what happens to them. Plan, payments and
// account age are looked at here and never sent to the browser.

import { createHmac, timingSafeEqual } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiInterviews, couponRedemptions, coupons, paymentOrders, plans, popupCounts, popups, popupSeen, popupSettings, user } from "@/db/schema";
import { tourDue } from "@/lib/tour";
import { getPopup, popupNames } from "./data";
import { isFor, mayShow, openNow, showsOn, type Account } from "./match";
import { statusOf, type Popup, type PopupArea, type PopupState, type SitePopup } from "./model";
import { pageOf } from "./pages";
import { POPUPS_PREVIEW } from "./preview";
import type { RuleNames } from "./rules";

type Live = Pick<Popup, "id" | "area" | "startsAt" | "endsAt" | "code" | "design" | "content" | "rules"> & { couponId: string | null; state: PopupState };
interface Snapshot {
  at: number;
  popups: Live[];
  names: RuleNames;
  allOff: boolean;
  perVisit: number;
}

// Every page view asks, so the live popups are kept in memory for a moment. On
// globalThis because pages and routes are bundled apart; saving clears it.
const FRESH_MS = 30_000;
const store = globalThis as unknown as { popupsLive?: Promise<Snapshot> | null; popupsLiveAt?: number };

async function load(): Promise<Snapshot> {
  const [rows, names, [settings]] = await Promise.all([
    db.select({ p: popups, code: coupons.code }).from(popups).leftJoin(coupons, eq(coupons.id, popups.couponId)).where(eq(popups.state, "live")).orderBy(asc(popups.priority), asc(popups.createdAt)),
    popupNames(),
    db.select().from(popupSettings),
  ]);
  return {
    at: Date.now(),
    names,
    allOff: settings?.allOff ?? false,
    perVisit: settings?.perVisit ?? 1,
    popups: rows.map(({ p, code }) => ({
      id: p.id,
      area: p.area as PopupArea,
      state: p.state as PopupState,
      startsAt: p.startsAt?.toISOString() ?? null,
      endsAt: p.endsAt?.toISOString() ?? null,
      code: code ?? "",
      couponId: p.couponId,
      design: p.design,
      content: p.content,
      rules: p.rules,
    })),
  };
}

function snapshot(): Promise<Snapshot> {
  if (!store.popupsLive || Date.now() - (store.popupsLiveAt ?? 0) > FRESH_MS) {
    store.popupsLiveAt = Date.now();
    const next = load();
    store.popupsLive = next;
    // A failed read isn't kept.
    next.catch(() => {
      if (store.popupsLive === next) store.popupsLive = null;
    });
  }
  return store.popupsLive;
}

/** After any change in admin. */
export const forgetLive = () => {
  store.popupsLive = null;
};

const active = (s: Snapshot, p: Live) => statusOf(p.state, p, p.code ? { name: p.code, info: s.names.codes[p.code] } : null).status === "active";

/** Whether any popup could open right now, so every other page load does nothing at all. */
export async function popupsRunning(): Promise<boolean> {
  if (!POPUPS_PREVIEW) return false;
  try {
    const s = await snapshot();
    return !s.allOff && s.popups.some((p) => active(s, p));
  } catch {
    return false; // no database (a build), or a hiccup: the page matters more
  }
}

/* ---------------- what the browser gets ---------------- */

/** Whichever comes first: the popup's own end or its code's. */
const endOf = (p: Pick<Popup, "endsAt" | "code">, names: RuleNames) => [p.endsAt, p.code ? (names.codes[p.code]?.endsAt ?? null) : null].filter((x): x is string => !!x).sort()[0] ?? null;

function forSite(p: Pick<Popup, "id" | "code" | "endsAt" | "design" | "content" | "rules">, names: RuleNames, me: { firstName: string; planName: string | null } | null): SitePopup {
  const own = p.content.mode === "html";
  return {
    id: p.id,
    design: p.design,
    content: { ...p.content, body: own ? "" : p.content.body, html: own ? p.content.html : "", css: own ? p.content.css : "" },
    open: p.rules.open,
    often: p.rules.often,
    close: p.rules.close,
    data: { firstName: me?.firstName || null, planName: me?.planName ?? null, code: p.code, endsAt: endOf(p, names) },
  };
}

async function person(userId: string) {
  const [r] = await db
    .select({
      name: user.name,
      joinedAt: user.createdAt,
      planEndsAt: user.planExpiresAt,
      planId: plans.id,
      planName: plans.name,
      free: plans.isFree,
      paid: sql<boolean>`exists (select 1 from ${paymentOrders} where ${paymentOrders.userId} = ${user.id} and ${paymentOrders.status} = 'paid')`,
      interview: sql<boolean>`exists (select 1 from ${aiInterviews} where ${aiInterviews.userId} = ${user.id} and ${aiInterviews.startedAt} is not null)`,
    })
    .from(user)
    .leftJoin(plans, sql`${plans.id}::text = ${user.planId}`)
    .where(eq(user.id, userId));
  if (!r) return null;
  const account: Account = { plan: r.planId ? { id: r.planId, free: !!r.free } : null, planEndsAt: r.planEndsAt, joinedAt: r.joinedAt, paid: r.paid, interview: r.interview };
  return { account, firstName: r.name.trim().split(/\s+/)[0] ?? "", planName: r.planName };
}

export interface Asking {
  path: string;
  device: string;
  campaign: string;
  from: string;
}

/** The popups this person could see on this page, the first in line first. The browser decides the moment. */
export async function popupsFor(ask: Asking, getUserId: () => Promise<string | null>): Promise<{ popups: SitePopup[]; perVisit: number }> {
  const none = { popups: [], perVisit: 1 };
  if (!POPUPS_PREVIEW || !pageOf(ask.path)) return none;
  const s = await snapshot();
  const here = s.allOff ? [] : s.popups.filter((p) => active(s, p) && openNow(p.rules.hours) && showsOn(p, ask.path));
  if (!here.length) return none;

  const userId = await getUserId();
  const me = userId ? await person(userId) : null;
  const [seen, used, tour] = me
    ? await Promise.all([
        db.select().from(popupSeen).where(eq(popupSeen.userId, userId!)),
        here.some((p) => p.couponId && p.rules.groups.flat().some((c) => c.key === "usedCode"))
          ? db
              .selectDistinct({ id: couponRedemptions.couponId })
              .from(couponRedemptions)
              .where(and(eq(couponRedemptions.userId, userId!), eq(couponRedemptions.status, "used")))
          : [],
        // The first-time tour comes before any popup.
        pageOf(ask.path)!.area === "dashboard" ? tourDue(userId!) : false,
      ])
    : [[], [], false];
  const mine = here.filter((p) => {
    const onClick = p.rules.open.kind === "click";
    if (tour && !onClick) return false;
    if (!isFor(p.rules.groups, { ...ask, account: me?.account ?? null, usedCode: used.some((u) => u.id === p.couponId) })) return false;
    const was = seen.find((x) => x.popupId === p.id);
    return onClick || mayShow(p.rules.often, was && { times: was.times, at: was.lastAt.getTime(), clicked: !!was.clickedAt }, null);
  });
  return { popups: mine.map((p) => forSite(p, s.names, me)), perVisit: s.perVisit };
}

/* ---------------- counting ---------------- */

export const EVENTS = ["shown", "closed", "clicked"] as const;
export type PopupEvent = (typeof EVENTS)[number];

/** Totals by day and page; for someone logged in, also that they have seen or clicked it. */
export async function countEvent(id: string, event: PopupEvent, path: string, getUserId: () => Promise<string | null>): Promise<void> {
  const at = pageOf(path);
  if (!POPUPS_PREVIEW || !at) return;
  const s = await snapshot();
  const p = s.popups.find((x) => x.id === id);
  if (!p || s.allOff || !showsOn(p, path)) return;
  const day = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  const one = { shown: 0, closed: 0, clicked: 0, [event]: 1 };
  await db
    .insert(popupCounts)
    .values({ popupId: id, day, page: at.page, ...one })
    .onConflictDoUpdate({ target: [popupCounts.popupId, popupCounts.day, popupCounts.page], set: { [event]: sql`${popupCounts[event]} + 1` } });
  // "How often" doesn't apply to one opened by a click, so there's nothing to remember.
  if (event === "closed" || p.rules.open.kind === "click") return;
  const userId = await getUserId();
  if (!userId) return;
  const now = new Date();
  await db
    .insert(popupSeen)
    .values({ userId, popupId: id, lastAt: now, clickedAt: event === "clicked" ? now : null })
    .onConflictDoUpdate({
      target: [popupSeen.userId, popupSeen.popupId],
      set: event === "clicked" ? { clickedAt: now } : { times: sql`${popupSeen.times} + 1`, lastAt: now },
    });
}

/* ---------------- the private preview link ---------------- */

const PREVIEW_DAYS = 7;

function sign(text: string): Buffer {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  // Its own key, so these signatures can't be swapped with any other the app makes.
  const key = createHmac("sha256", secret).update("jobtiva:popup-preview:v1").digest();
  return createHmac("sha256", key).update(text).digest().subarray(0, 24);
}

/** For one popup, good for a week. Whoever has the link can see that popup, even a draft. */
export function previewToken(id: string, now = Date.now()): string {
  const text = `${id}.${Math.floor(now / 1000) + PREVIEW_DAYS * 86_400}`;
  return `${text}.${sign(text).toString("base64url")}`;
}

export function previewId(token: string, now = Date.now()): string | null {
  const m = token.match(/^([0-9a-f-]{36})\.(\d{10})\.([\w-]{32})$/);
  if (!m || Number(m[2]) * 1000 < now) return null;
  const given = Buffer.from(m[3], "base64url");
  const want = sign(`${m[1]}.${m[2]}`);
  return given.length === want.length && timingSafeEqual(given, want) ? m[1] : null;
}

/** The saved popup behind a preview link, whatever its status or rules. */
export async function popupPreview(token: string, getUserId: () => Promise<string | null>): Promise<SitePopup | null> {
  const id = POPUPS_PREVIEW ? previewId(token) : null;
  if (!id) return null;
  const names = await popupNames();
  const p = await getPopup(id, names);
  if (!p) return null;
  const userId = await getUserId();
  return forSite(p, names, userId ? await person(userId) : null);
}
