import "server-only";

// The monthly statement email to partners (docs/referrals/spec.md F26): on the
// first daily run on or after the day set in Settings → Referrals, for the month before, only to partners whose
// codes earned commission that month. Each partner is claimed (statement_sent_for
// = that month) before the email goes, so a second run never sends it twice.
// Runs inside the daily "Renewal reminders" job.

import { and, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { paymentOrders, referralCommissions, referralPartners, referralPayouts } from "@/db/schema";
import { formatPaise } from "@/lib/billing-model";
import { sendTemplateEmail } from "@/lib/email-templates";
import { greetingName } from "@/lib/email-templates-model";
import { absoluteUrl } from "@/lib/site-url";
import { getReferralConfig } from "@/lib/referrals/data";

/** The month before `now` in India time: its key ("2026-11"), name and bounds. */
export function lastMonth(now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const y = ist.getUTCMonth() === 0 ? ist.getUTCFullYear() - 1 : ist.getUTCFullYear();
  const m = ist.getUTCMonth() === 0 ? 11 : ist.getUTCMonth() - 1;
  const start = new Date(Date.UTC(y, m, 1) - 330 * 60_000);
  const end = new Date(Date.UTC(m === 11 ? y + 1 : y, (m + 1) % 12, 1) - 330 * 60_000);
  const key = `${y}-${String(m + 1).padStart(2, "0")}`;
  const name = new Date(Date.UTC(y, m, 15)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  return { key, name, start, end };
}

export async function sendMonthlyStatements(now = new Date()): Promise<{ statements: number }> {
  // Settings → Referrals: statements on or off, and from which day of the month (R9).
  const cfg = await getReferralConfig();
  const istDay = new Date(now.getTime() + 330 * 60_000).getUTCDate();
  if (!cfg.statementsEnabled || istDay < cfg.statementDay) return { statements: 0 };
  const month = lastMonth(now);
  const earners = await db
    .select({
      partnerId: referralCommissions.partnerId,
      sales: sql<number>`count(*)::int`,
      earned: sql<number>`sum(${referralCommissions.commissionPaise})::int`,
    })
    .from(referralCommissions)
    .innerJoin(paymentOrders, eq(paymentOrders.id, referralCommissions.paymentOrderId))
    .where(and(eq(paymentOrders.mode, "live"), isNull(referralCommissions.reversedAt), gte(referralCommissions.createdAt, month.start), lt(referralCommissions.createdAt, month.end)))
    .groupBy(referralCommissions.partnerId);
  let sent = 0;
  for (const e of earners) {
    if (e.earned <= 0) continue;
    // Claim first: only one run gets this partner for this month.
    const [p] = await db
      .update(referralPartners)
      .set({ statementSentFor: month.key })
      .where(and(eq(referralPartners.id, e.partnerId), or(isNull(referralPartners.statementSentFor), sql`${referralPartners.statementSentFor} <> ${month.key}`)))
      .returning({ name: referralPartners.name, email: referralPartners.email });
    if (!p) continue;
    const [c] = await db
      .select({
        earned: sql<number>`coalesce(sum(${referralCommissions.commissionPaise}) filter (where ${referralCommissions.reversedAt} is null), 0)::int`,
        pending: sql<number>`coalesce(sum(${referralCommissions.commissionPaise}) filter (where ${referralCommissions.reversedAt} is null and ${referralCommissions.availableFrom} > now()), 0)::int`,
      })
      .from(referralCommissions)
      .innerJoin(paymentOrders, eq(paymentOrders.id, referralCommissions.paymentOrderId))
      .where(and(eq(paymentOrders.mode, "live"), eq(referralCommissions.partnerId, e.partnerId)));
    const [paid] = await db
      .select({ paid: sql<number>`coalesce(sum(${referralPayouts.amountPaise}), 0)::int` })
      .from(referralPayouts)
      .where(eq(referralPayouts.partnerId, e.partnerId));
    try {
      // Wording: admin Email templates ("Partner: monthly statement").
      await sendTemplateEmail("partner_statement", {
        to: p.email,
        values: {
          user_name: greetingName(p.name),
          month: month.name,
          sales: String(e.sales),
          earned: formatPaise(e.earned, "INR"),
          available: formatPaise(Math.max(0, c.earned - c.pending - paid.paid), "INR"),
          pending: formatPaise(c.pending, "INR"),
        },
        buttonUrl: absoluteUrl("/influencer"),
      });
      sent++;
    } catch (err) {
      console.error("[referrals] statement email failed:", err instanceof Error ? err.message : err);
    }
  }
  return { statements: sent };
}
