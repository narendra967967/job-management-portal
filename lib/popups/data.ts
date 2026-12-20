import "server-only";

// Popups in the database (docs/popups/plan.md, step 3): read, saved, copied and
// counted here. The actions (actions/admin-popups.ts) check who's asking.

import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { couponRedemptions, coupons, paymentOrders, plans, popupCounts, popupImages, popups, popupSeen, popupSettings } from "@/db/schema";
import { getCouponConfig } from "@/lib/coupons/config";
import { NOT_REFERRAL, toCoupon } from "@/lib/coupons/data";
import { statusOf as couponStatus, TARGET_LABELS, valueLabel } from "@/lib/coupons/model";
import { imageType } from "@/lib/image-type";
import { cleanBody, cleanCss, cleanOwn } from "./clean";
import { statusOf, type CodeInfo, type Popup, type PopupArea, type PopupResults, type PopupRow, type PopupState } from "./model";
import { problems, type RuleNames } from "./rules";
import type { PopupInput } from "./schema";

export const IMAGE_MAX = 1024 * 1024;
export const imageUrl = (id: string) => `/api/popup-image/${id}`;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Done = { ok: true } | { ok: false; error: string };
export const GONE = "This popup no longer exists. Reload the page.";
const ENDED = "This popup has ended. Duplicate it to run it again.";

/* ---------------- codes and plans ---------------- */

/** Every discount code an admin could choose (not partners' referral codes), and every paid plan. */
export async function popupNames(): Promise<RuleNames> {
  const [config, codes, uses, paid] = await Promise.all([
    getCouponConfig(),
    db.select().from(coupons).where(NOT_REFERRAL).orderBy(asc(coupons.code)),
    db
      .select({ id: couponRedemptions.couponId, n: sql<number>`count(*)::int` })
      .from(couponRedemptions)
      .where(eq(couponRedemptions.status, "used"))
      .groupBy(couponRedemptions.couponId),
    db.select({ id: plans.id, name: plans.name }).from(plans).where(eq(plans.isFree, false)).orderBy(asc(plans.name)),
  ]);
  const used = new Map(uses.map((u) => [u.id, u.n]));
  const info = (row: (typeof codes)[number]): CodeInfo => {
    const c = toCoupon(row, { uses: used.get(row.id) ?? 0, revenuePaise: 0, discountPaise: 0 });
    const status = couponStatus(c);
    // With all codes off in Settings, none works, so none can be promised.
    return { status: !config.couponsEnabled && status === "active" ? "paused" : status, startsAt: c.startsAt, endsAt: c.endsAt, about: c.kind === "free_interview" ? valueLabel(c) : `${valueLabel(c)} on ${c.targets.map((t) => TARGET_LABELS[t]).join(", ")}` };
  };
  return { plans: Object.fromEntries(paid.map((p) => [p.id, p.name])), codes: Object.fromEntries(codes.map((c) => [c.code, info(c)])), linksOff: !config.linksEnabled };
}

/* ---------------- reading ---------------- */

const TOTALS = {
  shown: sql<number>`coalesce((select sum(c.shown) from popup_counts c where c.popup_id = popups.id), 0)::int`,
  clicked: sql<number>`coalesce((select sum(c.clicked) from popup_counts c where c.popup_id = popups.id), 0)::int`,
};
const HEAD = {
  id: popups.id,
  name: popups.name,
  state: popups.state,
  area: popups.area,
  priority: popups.priority,
  startsAt: popups.startsAt,
  endsAt: popups.endsAt,
  code: coupons.code,
  ...TOTALS,
};

function head(r: { id: string; name: string; state: string; area: string; priority: number; startsAt: Date | null; endsAt: Date | null; code: string | null; shown: number; clicked: number }, names: RuleNames) {
  const dates = { startsAt: r.startsAt?.toISOString() ?? null, endsAt: r.endsAt?.toISOString() ?? null };
  const state = r.state as PopupState;
  return {
    id: r.id,
    name: r.name,
    area: r.area as PopupArea,
    priority: r.priority,
    ...dates,
    code: r.code ?? "",
    shown: r.shown,
    clicked: r.clicked,
    final: state === "ended",
    ...statusOf(state, dates, r.code ? { name: r.code, info: names.codes[r.code] } : null),
  };
}

export async function listPopups(): Promise<{ rows: PopupRow[]; allOff: boolean; perVisit: number }> {
  const [rows, names, [settings]] = await Promise.all([
    db
      .select({ ...HEAD, type: sql<PopupRow["type"]>`${popups.design}->>'type'` })
      .from(popups)
      .leftJoin(coupons, eq(coupons.id, popups.couponId))
      .orderBy(asc(popups.priority), asc(popups.createdAt)),
    popupNames(),
    db.select().from(popupSettings),
  ]);
  return { rows: rows.map((r) => ({ ...head(r, names), type: r.type })), allOff: settings?.allOff ?? false, perVisit: settings?.perVisit ?? 1 };
}

export async function getPopup(id: string, names: RuleNames): Promise<Popup | null> {
  const [r] = await db
    .select({ ...HEAD, design: popups.design, content: popups.content, rules: popups.rules })
    .from(popups)
    .leftJoin(coupons, eq(coupons.id, popups.couponId))
    .where(eq(popups.id, id));
  return r ? { ...head(r, names), design: r.design, content: r.content, rules: r.rules } : null;
}

/* ---------------- saving ---------------- */

/** New ones go after every other, so they never jump ahead. */
const lastPriority = async (tx: Tx) => (await tx.select({ n: sql<number>`coalesce(max(${popups.priority}), 0)::int + 1` }).from(popups))[0].n;

/**
 * "keep" leaves it running, paused or a draft as it was. A popup whose dates or
 * code are over never starts again from a plain save, only from "live".
 */
export type SaveAs = "keep" | "live" | "paused";

export async function savePopup(id: string | null, input: PopupInput, as: SaveAs, file: File | null, adminId: string): Promise<{ ok: true; popup: Popup } | { ok: false; error: string; issue?: boolean }> {
  let picture: { contentType: string; data: Buffer } | null = null;
  if (file) {
    if (file.size > IMAGE_MAX) return { ok: false, error: "That picture is too large. Use one of 1 MB or less." };
    const data = Buffer.from(await file.arrayBuffer());
    const contentType = imageType(data);
    if (!contentType) return { ok: false, error: "Use a JPG, PNG or WebP picture." };
    picture = { contentType, data };
  }
  const names = await popupNames();
  const code = input.code;
  if (code && !names.codes[code]) return { ok: false, error: "That discount code no longer exists. Choose another." };
  const content = { ...input.content, body: cleanBody(input.content.body), html: cleanOwn(input.content.html), css: cleanCss(input.content.css) };

  const saved = await db.transaction(async (tx) => {
    const [old] = id ? await tx.select().from(popups).where(eq(popups.id, id)).for("update") : [];
    if (id && !old) return { ok: false, error: GONE } as const;
    const was = (old?.state ?? "draft") as PopupState;
    if (was === "ended" && as !== "keep") return { ok: false, error: ENDED } as const;

    const about = code ? { name: code, info: names.codes[code] } : null;
    let state: PopupState = as === "keep" ? was : as;
    if (as === "keep" && was === "live") {
      const [c] = old.couponId ? await tx.select({ code: coupons.code }).from(coupons).where(eq(coupons.id, old.couponId)) : [];
      const before = statusOf(was, { startsAt: old.startsAt?.toISOString() ?? null, endsAt: old.endsAt?.toISOString() ?? null }, c ? { name: c.code, info: names.codes[c.code] } : null);
      if (before.status === "ended") state = "paused";
    }
    if (state === "live") {
      const found = problems({ ...input, content }, names);
      if (found.length) return { ok: false, error: found[0].text, issue: true } as const;
    }

    const [coupon] = about ? await tx.select({ id: coupons.id }).from(coupons).where(eq(coupons.code, about.name)) : [];
    const values = {
      name: input.name,
      state,
      area: input.area,
      startsAt: input.startsAt ? new Date(input.startsAt) : null,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
      couponId: coupon?.id ?? null,
      content,
      rules: input.rules,
      updatedBy: adminId,
    };
    const popupId = old?.id ?? (await tx.insert(popups).values({ ...values, design: input.design, priority: await lastPriority(tx), createdBy: adminId }).returning({ id: popups.id }))[0].id;

    // The address comes from the picture we hold, never from what was sent.
    const has = !!picture || !!input.design.image.url;
    if (picture || !has) await tx.delete(popupImages).where(eq(popupImages.popupId, popupId));
    const [image] = picture
      ? await tx.insert(popupImages).values({ popupId, ...picture }).returning({ id: popupImages.id })
      : await tx.select({ id: popupImages.id }).from(popupImages).where(eq(popupImages.popupId, popupId));
    const design = { ...input.design, image: { ...input.design.image, url: image ? imageUrl(image.id) : "" } };
    await tx.update(popups).set({ ...values, design }).where(eq(popups.id, popupId));
    return { ok: true, id: popupId } as const;
  });
  if (!saved.ok) return saved;
  const popup = await getPopup(saved.id, names);
  return popup ? { ok: true, popup } : { ok: false, error: GONE };
}

/** A draft with the same look, words and rules, and its own copy of the picture. No dates and no results. */
export async function duplicatePopup(id: string, name: (from: string) => string, adminId: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(popups).where(eq(popups.id, id));
    if (!p) return { ok: false, error: GONE } as const;
    const [copy] = await tx
      .insert(popups)
      .values({ name: name(p.name), state: "draft", area: p.area, priority: await lastPriority(tx), couponId: p.couponId, design: p.design, content: p.content, rules: p.rules, createdBy: adminId, updatedBy: adminId })
      .returning({ id: popups.id });
    const [image] = await tx.select().from(popupImages).where(eq(popupImages.popupId, id));
    if (image) {
      const [own] = await tx.insert(popupImages).values({ popupId: copy.id, contentType: image.contentType, data: image.data }).returning({ id: popupImages.id });
      await tx
        .update(popups)
        .set({ design: { ...p.design, image: { ...p.design.image, url: imageUrl(own.id) } } })
        .where(eq(popups.id, copy.id));
    }
    return { ok: true, id: copy.id } as const;
  });
}

export async function pausePopups(ids: string[], adminId: string): Promise<number> {
  const done = await db
    .update(popups)
    .set({ state: "paused", updatedBy: adminId })
    .where(and(inArray(popups.id, ids), eq(popups.state, "live")))
    .returning({ id: popups.id });
  return done.length;
}

export async function resumePopup(id: string, adminId: string): Promise<Done> {
  const names = await popupNames();
  const p = await getPopup(id, names);
  if (!p) return { ok: false, error: GONE };
  if (p.final) return { ok: false, error: ENDED };
  const found = problems(p, names);
  if (found.length) return { ok: false, error: found[0].text };
  await db
    .update(popups)
    .set({ state: "live", updatedBy: adminId })
    .where(and(eq(popups.id, id), eq(popups.state, "paused")));
  return { ok: true };
}

/** For good. Who has seen it is of no use after that, so it goes; the totals stay. */
export async function endPopup(id: string, adminId: string): Promise<Done> {
  return db.transaction(async (tx) => {
    const done = await tx
      .update(popups)
      .set({ state: "ended", updatedBy: adminId })
      .where(and(eq(popups.id, id), inArray(popups.state, ["live", "paused"])))
      .returning({ id: popups.id });
    if (!done.length) return { ok: false, error: "This popup isn't running. Reload the page." } as const;
    await tx.delete(popupSeen).where(eq(popupSeen.popupId, id));
    return { ok: true } as const;
  });
}

/** Drafts only: anything that has run keeps its results. */
export async function deleteDraft(id: string): Promise<Done> {
  const done = await db
    .delete(popups)
    .where(and(eq(popups.id, id), eq(popups.state, "draft")))
    .returning({ id: popups.id });
  return done.length ? { ok: true } : { ok: false, error: "Only a draft can be deleted." };
}

/** Put one in another's place. Everything is numbered again, 1 first. */
export async function movePopup(id: string, to: string): Promise<Done> {
  return db.transaction(async (tx) => {
    const rows = await tx.select({ id: popups.id, priority: popups.priority }).from(popups).orderBy(asc(popups.priority), asc(popups.createdAt)).for("update");
    const order = rows.map((r) => r.id);
    const [from, at] = [order.indexOf(id), order.indexOf(to)];
    if (from < 0 || at < 0) return { ok: false, error: GONE } as const;
    order.splice(at, 0, ...order.splice(from, 1));
    const before = new Map(rows.map((r) => [r.id, r.priority]));
    for (const [i, x] of order.entries()) if (before.get(x) !== i + 1) await tx.update(popups).set({ priority: i + 1 }).where(eq(popups.id, x));
    return { ok: true } as const;
  });
}

export async function savePopupSettings(set: { allOff: boolean } | { perVisit: number }, adminId: string): Promise<void> {
  await db.insert(popupSettings).values({ id: "app", ...set, updatedBy: adminId }).onConflictDoUpdate({ target: popupSettings.id, set: { ...set, updatedBy: adminId, updatedAt: new Date() } });
}

/* ---------------- results ---------------- */

/** Both days included, in India time. */
export async function popupResults(id: string, from: string, to: string): Promise<PopupResults | null> {
  const [p] = await db.select({ couponId: popups.couponId }).from(popups).where(eq(popups.id, id));
  if (!p) return null;
  const mine = and(eq(popupCounts.popupId, id), gte(popupCounts.day, from), lte(popupCounts.day, to));
  const sums = { shown: sql<number>`sum(${popupCounts.shown})::int`, closed: sql<number>`sum(${popupCounts.closed})::int`, clicked: sql<number>`sum(${popupCounts.clicked})::int` };
  const [days, pages, sales] = await Promise.all([
    db.select({ day: popupCounts.day, ...sums }).from(popupCounts).where(mine).groupBy(popupCounts.day).orderBy(asc(popupCounts.day)),
    db
      .select({ page: popupCounts.page, shown: sums.shown, clicked: sums.clicked })
      .from(popupCounts)
      .where(mine)
      .groupBy(popupCounts.page)
      .orderBy(sql`sum(${popupCounts.shown}) desc`, asc(popupCounts.page))
      .limit(10),
    p.couponId
      ? db
          .select({ orders: sql<number>`count(*)::int`, paise: sql<number>`coalesce(sum(${paymentOrders.baseAmount}), 0)::int` })
          .from(couponRedemptions)
          .innerJoin(paymentOrders, eq(paymentOrders.id, couponRedemptions.paymentOrderId))
          .where(
            and(
              eq(couponRedemptions.couponId, p.couponId),
              eq(couponRedemptions.status, "used"),
              gte(couponRedemptions.usedAt, new Date(`${from}T00:00:00+05:30`)),
              lte(couponRedemptions.usedAt, new Date(`${to}T23:59:59.999+05:30`)),
            ),
          )
      : [],
  ]);
  return { days, pages, sales: sales[0] ?? null };
}
