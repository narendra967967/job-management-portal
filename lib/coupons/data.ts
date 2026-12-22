import "server-only";

// Discount codes on the server (docs/coupons/spec.md): reading codes, holding a
// use while someone is in checkout (C14), turning it into a use when the
// payment lands or releasing it when it doesn't, free AI interview codes (C4,
// C19), the typed-code log and guessing limit (C20, C35), and admin's lists.
// The rules themselves are lib/coupons/model.ts checkCoupon, shared with the UI.

import { and, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { getCodeLimits, getCouponConfig } from "@/lib/coupons/config";
import { couponAttempts, couponRedemptions, coupons, invoices, paymentOrders, referralCommissions, referralConfig, referralPartners, user } from "@/db/schema";
import {
  checkCoupon,
  normalizeCode,
  type Audience,
  type BillingPeriod,
  type Coupon,
  type CouponAttempt,
  type CouponCheck,
  type CouponContext,
  type CouponKind,
  type CouponTarget,
  type CouponUse,
  type PlanPaymentType,
  type RefusalReason,
} from "@/lib/coupons/model";
import type { Difficulty } from "@/lib/mock-interviews/model";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = typeof db | Tx;
type Row = typeof coupons.$inferSelect;

/** How long a use is held while the buyer is in checkout (C14). */

/** Referral codes share the coupons table (docs/referrals/spec.md F7) but have their own screens and rules. */
export const NOT_REFERRAL = ne(coupons.kind, "referral");

/**
 * Whether two addresses reach the same inbox, as far as can be told: case
 * doesn't matter, "+anything" before the @ is an alias, and Gmail ignores dots
 * and treats googlemail.com as gmail.com (security pentest round 2, R2-L8).
 */
export function sameInbox(a: string, b: string): boolean {
  const key = (email: string) => {
    const at = email.trim().toLowerCase().lastIndexOf("@");
    if (at < 1) return email.trim().toLowerCase();
    let local = email.trim().toLowerCase().slice(0, at).split("+")[0];
    let domain = email.trim().toLowerCase().slice(at + 1);
    if (domain === "googlemail.com") domain = "gmail.com";
    if (domain === "gmail.com") local = local.replace(/\./g, "");
    return `${local}@${domain}`;
  };
  return key(a) === key(b);
}

/**
 * A referral code also needs its partner to be active, and a partner can't use
 * their own code, from this account or any other address reaching their inbox
 * (sameInbox; referrals spec F8).
 */
async function referralBlock(x: Exec, row: Row, buyerEmail: string): Promise<CouponCheck | null> {
  if (row.kind !== "referral" || !row.partnerId) return null;
  const [p] = await x.select({ status: referralPartners.status, email: referralPartners.email }).from(referralPartners).where(eq(referralPartners.id, row.partnerId));
  if (!p || p.status !== "active") return { ok: false, reason: "paused", message: "That code isn't available right now." };
  if (sameInbox(p.email, buyerEmail)) return { ok: false, reason: "not_for_you", message: "That's your own referral code, so it can't be used on your account." };
  return null;
}

/** A use counts against the limits when it's used, or held and the hold hasn't run out. */
const countsSql = sql`(${couponRedemptions.status} = 'used' or (${couponRedemptions.status} = 'held' and ${couponRedemptions.heldUntil} > now()))`;

export function toCoupon(r: Row, stats?: { uses: number; revenuePaise: number; discountPaise: number }): Coupon {
  return {
    id: r.id,
    code: r.code,
    note: r.note,
    kind: r.kind as CouponKind,
    value: r.value,
    capPaise: r.capPaise,
    targets: r.targets as CouponTarget[],
    planIds: r.planIds,
    billing: r.billing as BillingPeriod[],
    paymentTypes: r.paymentTypes as PlanPaymentType[],
    firstPaymentOnly: r.firstPaymentOnly,
    freeInterview: r.kind === "free_interview" && r.freeDifficulty && r.freeDurationMin ? { difficulty: r.freeDifficulty as Difficulty, durationMin: r.freeDurationMin } : null,
    audience: r.audience as Audience,
    emails: r.emails,
    totalLimit: r.totalLimit,
    perPersonLimit: r.perPersonLimit,
    startsAt: r.startsAt?.toISOString() ?? null,
    endsAt: r.endsAt?.toISOString() ?? null,
    minOrderPaise: r.minOrderPaise,
    paused: r.paused,
    createdAt: r.createdAt.toISOString(),
    uses: stats?.uses ?? 0,
    revenuePaise: stats?.revenuePaise ?? 0,
    discountPaise: stats?.discountPaise ?? 0,
    referralTerms: r.referralTerms ?? null,
  };
}

/** What checkCoupon needs to know about the buyer and the code's use so far. */
async function facts(x: Exec, userId: string, couponId: string | null) {
  const [u] = await x.select({ email: user.email, name: user.name }).from(user).where(eq(user.id, userId));
  const [paid] = await x
    .select({
      any: sql<number>`count(*)::int`,
      plan: sql<number>`count(*) filter (where ${paymentOrders.kind}::text in ('new', 'renew', 'upgrade'))::int`,
    })
    .from(paymentOrders)
    .where(and(eq(paymentOrders.userId, userId), eq(paymentOrders.status, "paid")));
  let total = 0;
  let mine = 0;
  if (couponId) {
    const [n] = await x
      .select({
        total: sql<number>`count(*)::int`,
        mine: sql<number>`count(*) filter (where ${couponRedemptions.userId} = ${userId})::int`,
      })
      .from(couponRedemptions)
      .where(and(eq(couponRedemptions.couponId, couponId), countsSql));
    total = n.total;
    mine = n.mine;
  }
  return {
    name: u?.name ?? "",
    user: { email: u?.email ?? "", hasPaidBefore: paid.any > 0, hasPaidPlanBefore: paid.plan > 0, usesOfThisCode: mine },
    usesSoFar: total,
  };
}

export type CheckCtx = Omit<CouponContext, "user" | "usesSoFar">;

/** Check a code for this buyer and purchase, without holding anything. `x`: the transaction holding lockTries, if any. */
export async function checkCodeFor(userId: string, code: string, ctx: CheckCtx, x: Exec = db): Promise<CouponCheck> {
  const [row] = await x.select().from(coupons).where(eq(coupons.code, normalizeCode(code)));
  // One after the other: inside a transaction they share its one connection.
  const f = await facts(x, userId, row?.id ?? null);
  const limits = await getCodeLimits(x);
  const blocked = row ? await referralBlock(x, row, f.user.email) : null;
  if (blocked) return blocked;
  return checkCoupon(row ? toCoupon(row) : null, { ...ctx, limits, user: f.user, usesSoFar: f.usesSoFar });
}

/* ---------------- typed codes: log + guessing limit (C20, C35) ---------------- */

export const TOO_MANY = "Too many codes that don't exist in the last hour. Try again later.";

/**
 * One person's code tries, one at a time: held until the transaction ends, so a
 * burst sent at once is counted try by try and can't all slip under the limit
 * (security pentest round 1, L1). Every path that checks a typed code takes it.
 */
async function lockTries(tx: Tx, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`coupon-tries:${userId}`}))`);
}

/** Settings → Coupons & discounts sets how many codes that don't exist a person may try in an hour (C8). */
export async function tooManyWrongCodes(userId: string, x: Exec = db): Promise<boolean> {
  const { wrongTriesPerHour } = await getCouponConfig(x);
  const [{ n }] = await x
    .select({ n: sql<number>`count(*)::int` })
    .from(couponAttempts)
    .where(
      and(
        eq(couponAttempts.userId, userId),
        eq(couponAttempts.accepted, false),
        eq(couponAttempts.reason, "not_found"),
        gte(couponAttempts.createdAt, new Date(Date.now() - 3_600_000)),
      ),
    );
  return n >= wrongTriesPerHour;
}

export async function logAttempt(userId: string, code: string, target: CouponTarget, result: CouponCheck, x: Exec = db): Promise<void> {
  await x.insert(couponAttempts).values({
    userId,
    code: normalizeCode(code).slice(0, 40),
    target,
    accepted: result.ok,
    reason: result.ok ? null : result.reason,
  });
}

/**
 * A code typed into "Have a code?" (C16–C20). Every code that doesn't exist is
 * logged and counts towards the guessing limit, whether or not the person
 * pressed Apply: `explicit` only decides whether a code that does exist is logged
 * too (pentest M3). Checked under the per-person lock (L1), with every query on
 * the transaction's own connection: one waiting for a second connection while
 * the others hold the pool would never get it.
 */
export async function checkTypedCode(userId: string, code: string, ctx: CheckCtx, explicit: boolean): Promise<CouponCheck> {
  return db.transaction(async (tx) => {
    await lockTries(tx, userId);
    if (await tooManyWrongCodes(userId, tx)) return { ok: false, reason: "not_found", message: TOO_MANY } as const;
    const result = await checkCodeFor(userId, code, ctx, tx);
    if (explicit || (!result.ok && result.reason === "not_found")) await logAttempt(userId, code, ctx.target, result, tx);
    return result;
  });
}

/* ---------------- holds at checkout (C14) ---------------- */

export type Hold = { ok: true; redemptionId: string; couponId: string; code: string; discountPaise: number } | { ok: false; error: string };

/**
 * Check the code and hold one use of it for this checkout. The code's row is
 * locked while counting, so the last use of a limited code can't be held twice.
 * `totals` turns the discount (as shown) into the GST-inclusive totals before
 * and after, which the use records.
 */
export async function holdCoupon(a: {
  userId: string;
  code: string;
  ctx: CheckCtx;
  totals: (discountPaise: number) => { before: number; after: number };
  mode: "test" | "live";
}): Promise<Hold> {
  const limits = await getCodeLimits();
  return db.transaction(async (tx): Promise<Hold> => {
    // The guessing limit applies here too, so checkout can't be used to try codes (C20), one try at a time (L1).
    await lockTries(tx, a.userId);
    if (await tooManyWrongCodes(a.userId, tx)) return { ok: false, error: TOO_MANY };
    const [row] = await tx.select().from(coupons).where(eq(coupons.code, normalizeCode(a.code))).for("update");
    if (!row) await logWrongCode(tx, a.userId, a.code, a.ctx.target);
    const f = await facts(tx, a.userId, row?.id ?? null);
    const blocked = row ? await referralBlock(tx, row, f.user.email) : null;
    if (blocked && !blocked.ok) return { ok: false, error: blocked.message } as const;
    const r = checkCoupon(row ? toCoupon(row) : null, { ...a.ctx, limits, user: f.user, usesSoFar: f.usesSoFar });
    if (!r.ok) return { ok: false, error: r.message } as const;
    if (r.free || !row) return { ok: false, error: "That code is for a free AI mock interview. Use it when you book one." } as const;
    const t = a.totals(r.discountPaise);
    const [use] = await tx
      .insert(couponRedemptions)
      .values({
        couponId: row.id,
        code: row.code,
        userId: a.userId,
        userName: f.name,
        userEmail: f.user.email,
        target: a.ctx.target,
        pricePaise: t.before,
        discountPaise: t.before - t.after,
        status: "held",
        heldUntil: new Date(Date.now() + limits.holdMinutes * 60_000),
        mode: a.mode,
      })
      .returning({ id: couponRedemptions.id });
    return { ok: true, redemptionId: use.id, couponId: row.id, code: row.code, discountPaise: r.discountPaise } as const;
  });
}

/** Log a code that doesn't exist (only those count towards the guessing limit). Inside the transaction holding lockTries. */
async function logWrongCode(tx: Tx, userId: string, code: string, target: CouponTarget): Promise<void> {
  await tx.insert(couponAttempts).values({ userId, code: normalizeCode(code).slice(0, 40), target, accepted: false, reason: "not_found" });
}

/** Link a held use to the order it's for. */
export async function attachHold(redemptionId: string, orderId: string): Promise<void> {
  await db.update(couponRedemptions).set({ paymentOrderId: orderId }).where(eq(couponRedemptions.id, redemptionId));
}

/** Let go of a held use (checkout didn't start, or the order failed or was closed). */
export async function releaseHold(redemptionId: string): Promise<void> {
  await db
    .update(couponRedemptions)
    .set({ status: "released", releasedAt: new Date() })
    .where(and(eq(couponRedemptions.id, redemptionId), eq(couponRedemptions.status, "held")));
}

export async function releaseForOrder(orderId: string): Promise<void> {
  await db
    .update(couponRedemptions)
    .set({ status: "released", releasedAt: new Date() })
    .where(and(eq(couponRedemptions.paymentOrderId, orderId), eq(couponRedemptions.status, "held")));
}

/**
 * The order is paid: its held (or already released) use becomes a use. Runs
 * inside the payment's own transaction, so the two can't disagree.
 */
export async function useForOrder(
  tx: Tx,
  order: { id: string; userId: string | null; totalAmount: number; baseAmount: number; couponId: string | null; mode: "test" | "live" },
): Promise<void> {
  const [{ before }] = order.userId
    ? await tx
        .select({ before: sql<number>`count(*)::int` })
        .from(paymentOrders)
        .where(and(eq(paymentOrders.userId, order.userId), eq(paymentOrders.status, "paid"), sql`${paymentOrders.id} <> ${order.id}`))
    : [{ before: 1 }];
  await tx
    .update(couponRedemptions)
    .set({ status: "used", usedAt: new Date(), paidPaise: order.totalAmount, firstTime: before === 0, heldUntil: null })
    .where(and(eq(couponRedemptions.paymentOrderId, order.id), inArray(couponRedemptions.status, ["held", "released"])));
  await commissionForOrder(tx, order);
}

/**
 * A paid order with a referral code earns its partner commission (referrals
 * spec F10–F15): the code's percent for that target, of what was paid before
 * GST, rounded down; pending for the partner's hold. A test-mode payment is
 * recorded too, so it shows on both sides, but it never counts as money (F15). Once per order (unique index), so a repeated confirm can't double it.
 */
async function commissionForOrder(tx: Tx, order: { id: string; baseAmount: number; couponId: string | null; mode: "test" | "live" }): Promise<void> {
  if (!order.couponId) return;
  const [c] = await tx.select({ kind: coupons.kind, partnerId: coupons.partnerId, terms: coupons.referralTerms }).from(coupons).where(eq(coupons.id, order.couponId));
  if (!c || c.kind !== "referral" || !c.partnerId || !c.terms) return;
  const [use] = await tx.select({ id: couponRedemptions.id, target: couponRedemptions.target }).from(couponRedemptions).where(eq(couponRedemptions.paymentOrderId, order.id));
  if (!use) return;
  const t = c.terms[use.target as CouponTarget];
  const [p] = await tx.select({ holdDays: referralPartners.holdDays }).from(referralPartners).where(eq(referralPartners.id, c.partnerId));
  if (!t || !p) return;
  // Settings → Referrals' highest commission wins over the code's own (R3).
  const [cfg] = await tx.select({ max: referralConfig.maxCommissionTenths }).from(referralConfig).where(eq(referralConfig.id, "app"));
  const tenths = Math.min(Math.round(t.commissionPercent * 10), cfg?.max ?? 500);
  await tx
    .insert(referralCommissions)
    .values({
      partnerId: c.partnerId,
      couponId: order.couponId,
      redemptionId: use.id,
      paymentOrderId: order.id,
      target: use.target,
      basePaise: order.baseAmount,
      percentTenths: tenths,
      commissionPaise: Math.floor((order.baseAmount * tenths) / 1000),
      availableFrom: new Date(Date.now() + p.holdDays * 86_400_000),
    })
    .onConflictDoNothing();
}

/* ---------------- free AI interview codes (C4, C19, C23) ---------------- */

/**
 * Inside the booking's transaction: check a code typed on the booking form for
 * this level and length. A free AI interview code is returned to record once
 * the booking is made; any other code that applies goes on to checkout.
 */
export async function claimFreeInterviewCode(
  tx: Tx,
  a: { userId: string; code: string; difficulty: Difficulty; durationMin: number; pricePaise: number },
): Promise<{ ok: true; free: true; couponId: string; code: string; name: string; email: string } | { ok: true; free: false } | { ok: false; error: string }> {
  await lockTries(tx, a.userId);
  if (await tooManyWrongCodes(a.userId, tx)) return { ok: false, error: TOO_MANY };
  const [row] = await tx.select().from(coupons).where(eq(coupons.code, normalizeCode(a.code))).for("update");
  if (!row) await logWrongCode(tx, a.userId, a.code, "ai_interviews");
  const f = await facts(tx, a.userId, row?.id ?? null);
  const r = checkCoupon(row ? toCoupon(row) : null, {
    limits: await getCodeLimits(tx),
    target: "ai_interviews",
    pricePaise: a.pricePaise,
    difficulty: a.difficulty,
    durationMin: a.durationMin,
    user: f.user,
    usesSoFar: f.usesSoFar,
  });
  if (!r.ok) return { ok: false, error: r.message };
  // A percentage or amount code: it comes off the price at checkout instead.
  if (!r.free || !row) return { ok: true, free: false };
  return { ok: true, free: true, couponId: row.id, code: row.code, name: f.name, email: f.user.email };
}

export async function recordFreeInterviewUse(
  tx: Tx,
  a: { couponId: string; code: string; userId: string; name: string; email: string; interviewId: string; pricePaise: number },
): Promise<void> {
  await tx.insert(couponRedemptions).values({
    couponId: a.couponId,
    code: a.code,
    userId: a.userId,
    userName: a.name,
    userEmail: a.email,
    target: "ai_interviews",
    aiInterviewId: a.interviewId,
    pricePaise: a.pricePaise,
    discountPaise: a.pricePaise,
    paidPaise: 0,
    status: "used",
    usedAt: new Date(),
    mode: "live",
  });
}

/* ---------------- admin ---------------- */

/** Every code with what it has brought in (used uses only). */
export async function listCouponsForAdmin(): Promise<Coupon[]> {
  const [rows, stats] = await Promise.all([
    db.select().from(coupons).where(NOT_REFERRAL).orderBy(desc(coupons.createdAt)),
    db
      .select({
        couponId: couponRedemptions.couponId,
        uses: sql<number>`count(*)::int`,
        revenue: sql<number>`coalesce(sum(${couponRedemptions.paidPaise}), 0)::int`,
        discount: sql<number>`coalesce(sum(${couponRedemptions.discountPaise}), 0)::int`,
      })
      .from(couponRedemptions)
      .where(eq(couponRedemptions.status, "used"))
      .groupBy(couponRedemptions.couponId),
  ]);
  const by = new Map(stats.map((s) => [s.couponId, s]));
  return rows.map((r) => {
    const s = by.get(r.id);
    return toCoupon(r, { uses: s?.uses ?? 0, revenuePaise: s?.revenue ?? 0, discountPaise: s?.discount ?? 0 });
  });
}

/** Uses of codes (any status) made in a date range, newest first, for Analytics. */
export async function listCouponUses(from: Date, to: Date, cap = 5000): Promise<{ rows: CouponUse[]; capped: boolean }> {
  const rows = await db
    .select({
      r: couponRedemptions,
      kind: coupons.kind,
      audience: coupons.audience,
      invoiceNo: invoices.number,
    })
    .from(couponRedemptions)
    .innerJoin(coupons, eq(coupons.id, couponRedemptions.couponId))
    .leftJoin(invoices, eq(invoices.orderId, couponRedemptions.paymentOrderId))
    .where(and(gte(couponRedemptions.createdAt, from), lte(couponRedemptions.createdAt, to), NOT_REFERRAL))
    .orderBy(desc(couponRedemptions.createdAt))
    .limit(cap + 1);
  const now = Date.now();
  return {
    capped: rows.length > cap,
    rows: rows.slice(0, cap).map(({ r, kind, audience, invoiceNo }) => ({
      id: r.id,
      at: (r.usedAt ?? r.createdAt).toISOString(),
      couponId: r.couponId,
      code: r.code,
      kind: kind as CouponKind,
      target: r.target as CouponTarget,
      audience: audience as Audience,
      user: { name: r.userName, email: r.userEmail },
      pricePaise: r.pricePaise,
      discountPaise: r.discountPaise,
      paidPaise: r.paidPaise,
      // A hold that ran out without a payment reads as released.
      status: r.status === "held" && r.heldUntil && r.heldUntil.getTime() <= now ? "released" : (r.status as CouponUse["status"]),
      mode: r.mode as CouponUse["mode"],
      invoiceNo: invoiceNo ?? null,
      firstTime: r.firstTime,
    })),
  };
}

export async function listCouponAttempts(from: Date, to: Date, cap = 20000): Promise<CouponAttempt[]> {
  const rows = await db
    .select({ at: couponAttempts.createdAt, code: couponAttempts.code, accepted: couponAttempts.accepted, reason: couponAttempts.reason })
    .from(couponAttempts)
    .where(and(gte(couponAttempts.createdAt, from), lte(couponAttempts.createdAt, to)))
    .orderBy(desc(couponAttempts.createdAt))
    .limit(cap);
  return rows.map((r) => ({ at: r.at.toISOString(), code: r.code, accepted: r.accepted, reason: (r.reason as RefusalReason | null) ?? null }));
}

/** Uses that count right now (used + live holds), for the edit rules. */
export async function usesCounted(x: Exec, couponId: string): Promise<number> {
  const [{ n }] = await x
    .select({ n: sql<number>`count(*)::int` })
    .from(couponRedemptions)
    .where(and(eq(couponRedemptions.couponId, couponId), countsSql));
  return n;
}

/** Used, or held in a checkout right now: what the code does is then locked. */
export async function everUsed(x: Exec, couponId: string): Promise<boolean> {
  const [{ n }] = await x
    .select({ n: sql<number>`count(*)::int` })
    .from(couponRedemptions)
    .where(and(eq(couponRedemptions.couponId, couponId), inArray(couponRedemptions.status, ["held", "used"])));
  return n > 0;
}
