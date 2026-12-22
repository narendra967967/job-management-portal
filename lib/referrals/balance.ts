import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { paymentOrders, referralCommissions, referralPayouts } from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Earned, pending and paid for a partner, worked out in SQL (F17). Test-mode payments never count (F15). */
export async function balance(tx: Tx, partnerId: string) {
  const [c] = await tx
    .select({
      earned: sql<number>`coalesce(sum(${referralCommissions.commissionPaise}) filter (where ${referralCommissions.reversedAt} is null), 0)::int`,
      pending: sql<number>`coalesce(sum(${referralCommissions.commissionPaise}) filter (where ${referralCommissions.reversedAt} is null and ${referralCommissions.availableFrom} > now()), 0)::int`,
    })
    .from(referralCommissions)
    .innerJoin(paymentOrders, eq(paymentOrders.id, referralCommissions.paymentOrderId))
    .where(and(eq(referralCommissions.partnerId, partnerId), eq(paymentOrders.mode, "live")));
  const [p] = await tx
    .select({ paid: sql<number>`coalesce(sum(${referralPayouts.amountPaise}), 0)::int` })
    .from(referralPayouts)
    .where(eq(referralPayouts.partnerId, partnerId));
  return { earned: c.earned, pending: c.pending, paid: p.paid, available: Math.max(0, c.earned - c.pending - p.paid) };
}

/** A commission covered by payouts, oldest first, can't be taken back: the wallet would go below zero. */
export function paidOut(c: { availableFrom: Date; commissionPaise: number }, b: { available: number }): boolean {
  return c.availableFrom.getTime() <= Date.now() && c.commissionPaise > b.available;
}
