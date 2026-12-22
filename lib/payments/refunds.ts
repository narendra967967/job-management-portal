import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { paymentOrders, referralCommissions, referralPartners } from "@/db/schema";
import { formatPaise } from "@/lib/billing-model";
import { sendTemplateEmail } from "@/lib/email-templates";
import { adminEmails } from "@/lib/ai-alerts";
import { balance, paidOut } from "@/lib/referrals/balance";
import { siteUrl } from "@/lib/site-url";

// Refunds made in Razorpay reach the app (security pentest round 2, R2-I5):
// the refund.processed webhook calls recordRefund. The order keeps "paid" and
// records how much was refunded. On a full refund, a partner commission that
// hasn't been paid out is taken back, as an admin's reversal would. The plan,
// interview or package isn't touched: a refund can be a goodwill gesture, so
// admins are told and decide.

export type RefundOutcome = { recorded: false } | { recorded: true; full: boolean; reversed: number; keptPaidOut: number };

type RefundedOrder = typeof paymentOrders.$inferSelect;

/**
 * `refundedPaise`: the total refunded on the payment so far (Razorpay's
 * amount_refunded), so a repeated webhook changes nothing. `tell` emails the
 * admins; checks pass their own so no real admin is emailed.
 */
export async function recordRefund(orderId: string, refundedPaise: number, tell: (o: RefundedOrder, commissionNote: string) => Promise<void> = tellAdmins): Promise<RefundOutcome> {
  const out = await db.transaction(async (tx): Promise<RefundOutcome & { order?: RefundedOrder }> => {
    const [o] = await tx.select().from(paymentOrders).where(eq(paymentOrders.id, orderId)).for("update");
    if (!o || o.status !== "paid") return { recorded: false };
    const total = Math.min(o.totalAmount, Math.max(o.refundedPaise, Math.round(refundedPaise)));
    if (total === o.refundedPaise) return { recorded: false };
    const now = new Date();
    await tx.update(paymentOrders).set({ refundedPaise: total, refundedAt: now }).where(eq(paymentOrders.id, o.id));
    const full = total >= o.totalAmount;
    let reversed = 0;
    let keptPaidOut = 0;
    if (full) {
      const owed = await tx.select().from(referralCommissions).where(and(eq(referralCommissions.paymentOrderId, o.id), isNull(referralCommissions.reversedAt)));
      for (const c of owed) {
        await tx.select({ id: referralPartners.id }).from(referralPartners).where(eq(referralPartners.id, c.partnerId)).for("update");
        if (paidOut(c, await balance(tx, c.partnerId))) {
          keptPaidOut++;
          continue;
        }
        await tx.update(referralCommissions).set({ reversedAt: now, reversedBy: null, reversedReason: "The payment was refunded in Razorpay" }).where(eq(referralCommissions.id, c.id));
        reversed++;
      }
    }
    return { recorded: true, full, reversed, keptPaidOut, order: { ...o, refundedPaise: total } };
  });
  if (!out.recorded || !out.order) return { recorded: false };
  const o = out.order;
  const commission = out.reversed
    ? "The partner commission on it has been taken back."
    : out.keptPaidOut
      ? "The partner commission on it was already paid out, so it stays. Settle it with the partner."
      : "";
  await tell(o, commission);
  return { recorded: true, full: out.full, reversed: out.reversed, keptPaidOut: out.keptPaidOut };
}

/** Wording: admin Engagement → Email templates ("Payment refunded"). */
async function tellAdmins(o: RefundedOrder, commission: string): Promise<void> {
  for (const to of await adminEmails()) {
    await sendTemplateEmail("payment_refunded", {
      to,
      values: {
        order_number: String(o.number),
        buyer: o.userName ? `${o.userName} (${o.userEmail ?? ""})` : (o.userEmail ?? "A deleted account"),
        item: o.planName,
        refunded: `${formatPaise(o.refundedPaise, o.currency)} of ${formatPaise(o.totalAmount, o.currency)}`,
        commission_note: commission,
      },
      buttonUrl: `${siteUrl()}/jmp-admin/orders?status=refunded&from=${new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10)}`,
    }).catch((e) => console.error("[refunds] couldn't email an admin:", e instanceof Error ? e.message : e));
  }
}
