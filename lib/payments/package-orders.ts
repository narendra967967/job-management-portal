import "server-only";

// Buying an AI interview package (docs/interview-packs/spec.md P6, P15, P23,
// P25–P27). The price is worked out here from the package and today's rates,
// never taken from the browser, and frozen on the order (package_snapshot).
// Confirmation is idempotent (Checkout handler or webhook): one purchase per
// paid order, enforced by a unique index.

import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { paymentOrders, user } from "@/db/schema";
import { getBillingProfile } from "@/lib/billing-data";
import { billingReady, billingSnapshot, formatPaise, taxSplit } from "@/lib/billing-model";
import { activeGateway } from "@/lib/payments/gateways";
import { RazorpayError, capturePayment, createOrder, type RazorpayCreds, type RazorpayPayment } from "@/lib/payments/razorpay";
import { sendTemplateEmail } from "@/lib/email-templates";
import { greetingName } from "@/lib/email-templates-model";
import { absoluteUrl } from "@/lib/site-url";
import { getAppName } from "@/lib/branding";
import { BILLING_NEEDED, afterPaid, receiptOf, taxOf, type ConfirmResult } from "@/lib/payments/orders";
import { getUserBilling } from "@/lib/invoices/billing-profile";
import { isBillingComplete } from "@/lib/invoices/billing-details";
import { splitTax } from "@/lib/invoices/tax";
import { invoiceFile } from "@/lib/invoices/attachment";
import type { AiCheckoutStart } from "@/lib/payments/ai-interview-orders";
import { aiInterviewsOpen, getModuleSettings } from "@/lib/mock-interviews/config";
import { getPackageForAdmin } from "@/lib/mock-interviews/packages-data";
import { grantPackage } from "@/lib/mock-interviews/package-purchases";
import { contentsLabel, packagePrices, type PackageSnapshot } from "@/lib/mock-interviews/packages-model";
import { aiInterviewQuote } from "@/lib/mock-interviews/model";
import { attachHold, holdCoupon, releaseForOrder, releaseHold, useForOrder, type Hold } from "@/lib/coupons/data";

type Order = typeof paymentOrders.$inferSelect;
const ORDERS_PER_HOUR = 10;

export const packageOrderLabel = (name: string) => `AI interview package: ${name}`;

/** Create our order and the gateway's for one AI interview package. */
export async function startPackageCheckout(
  userId: string,
  packageId: string,
  couponCode?: string,
): Promise<{ ok: true; checkout: AiCheckoutStart } | { ok: false; error: string; needsBilling?: boolean; couponError?: boolean }> {
  const [u] = await db.select().from(user).where(eq(user.id, userId));
  if (!u || u.status === "inactive") return { ok: false, error: "Your account can't make payments right now." };

  const [moduleSettings, pk] = await Promise.all([getModuleSettings(), getPackageForAdmin(packageId)]);
  // Packages are on sale only while AI interviews are open (P6).
  if (!aiInterviewsOpen(moduleSettings) || !pk || pk.status !== "active" || pk.items.length === 0)
    return { ok: false, error: "That AI interview package isn't on sale right now." };

  const [billing, gw] = await Promise.all([getBillingProfile(), activeGateway()]);
  if (!gw || !billingReady(billing)) return { ok: false, error: "Online payment isn't available right now. Please try again later." };

  const [{ recent }] = await db
    .select({ recent: sql<number>`count(*)::int` })
    .from(paymentOrders)
    .where(and(eq(paymentOrders.userId, userId), gte(paymentOrders.createdAt, new Date(Date.now() - 3_600_000))));
  if (recent >= ORDERS_PER_HOUR) return { ok: false, error: "Too many payment attempts in the last hour. Please try again a little later." };

  // No payment without complete billing details (invoices spec I4).
  const buyer = await getUserBilling(userId);
  if (!isBillingComplete(buyer)) return { ok: false, needsBilling: true, error: BILLING_NEEDED };

  const prices = packagePrices(pk.items, moduleSettings.pricing, pk.discountPercent);
  const snapshot: PackageSnapshot = {
    packageId: pk.id,
    name: pk.name,
    items: pk.items,
    itemListPaise: pk.items.map((it) => aiInterviewQuote(it.durationMin, moduleSettings.pricing[it.difficulty]).full),
    actualPaise: prices.actual,
    oneByOnePaise: prices.oneByOne,
    pricePaise: prices.package,
    validityDays: pk.validityDays,
  };
  // Every price shown is the final price, GST included (as for single interviews, D34).
  // A discount code comes off it, on top of the package discount (coupons spec C5, C8).
  let hold: Extract<Hold, { ok: true }> | null = null;
  if (couponCode) {
    const h = await holdCoupon({
      userId,
      code: couponCode,
      ctx: { target: "packages", pricePaise: prices.package },
      totals: (off) => ({ before: prices.package, after: prices.package - off }),
      mode: gw.row.mode,
    });
    if (!h.ok) return { ok: false, couponError: true, error: h.error };
    hold = h;
  }
  const split = taxSplit((prices.package - (hold?.discountPaise ?? 0)) / 100, { ...taxOf(billing), pricesIncludeTax: true });
  if (split.total < 100) {
    if (hold) await releaseHold(hold.redemptionId);
    return { ok: false, error: "That amount is too small to charge online." };
  }
  const gst = splitTax(split.tax, { registered: billing.gstRegistered === true, sellerState: billing.businessState || null, buyerState: buyer.stateCode });
  const currency = "INR";
  const label = packageOrderLabel(pk.name);
  const [order] = await db
    .insert(paymentOrders)
    .values({
      receiptPrefix: billing.invoicePrefix.trim(),
      userId,
      userName: u.name,
      userEmail: u.email,
      planName: label,
      period: null,
      kind: "ai_interview_package",
      interviewPackageId: pk.id,
      packageSnapshot: snapshot,
      currency,
      baseAmount: split.base,
      taxAmount: split.tax,
      totalAmount: split.total,
      taxRate: taxOf(billing).gstRegistered ? billing.taxRate : 0,
      pricesIncludeTax: true,
      gateway: gw.id,
      mode: gw.row.mode,
      billingSnapshot: billingSnapshot(billing),
      buyerSnapshot: buyer,
      cgstAmount: gst.cgst,
      sgstAmount: gst.sgst,
      igstAmount: gst.igst,
      placeOfSupply: gst.placeOfSupply,
      ...(hold
        ? {
            couponId: hold.couponId,
            couponCode: hold.code,
            priceBeforeCouponPaise: prices.package,
            couponDiscountPaise: hold.discountPaise,
            taxableBeforeCouponPaise: taxSplit(prices.package / 100, { ...taxOf(billing), pricesIncludeTax: true }).base,
          }
        : {}),
    })
    .returning()
    .catch(async (err) => {
      if (hold) await releaseHold(hold.redemptionId);
      throw err;
    });
  if (hold) await attachHold(hold.redemptionId, order.id);

  try {
    const rz = await createOrder(gw.creds, {
      amount: split.total,
      currency,
      receipt: receiptOf(order).slice(0, 40),
      notes: { order_id: order.id, user_id: userId, interview_package_id: pk.id },
    });
    await db.update(paymentOrders).set({ gatewayOrderId: rz.id }).where(eq(paymentOrders.id, order.id));
    return {
      ok: true,
      checkout: {
        orderId: order.id,
        keyId: gw.creds.keyId,
        gatewayOrderId: rz.id,
        amount: split.total,
        currency,
        merchantName: await getAppName(),
        description: label,
        prefill: { name: u.name, email: u.email, contact: u.mobile ?? "" },
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[payments] create package order failed:", msg);
    await db
      .update(paymentOrders)
      .set({ status: "failed", failedAt: new Date(), failureReason: `Couldn't start the payment: ${msg}`.slice(0, 500) })
      .where(eq(paymentOrders.id, order.id));
    await releaseForOrder(order.id);
    return { ok: false, error: "We couldn't start the payment. Please try again in a moment." };
  }
}

/**
 * Confirm a package order against the gateway's payment and, when it's paid in
 * full, give the buyer their credits from the order's frozen copy (P23). The
 * credits' validity starts at payment.
 */
export async function confirmPackagePayment(order: Order, payment: RazorpayPayment, creds: RazorpayCreds): Promise<ConfirmResult> {
  if (payment.order_id !== order.gatewayOrderId) return { ok: false, error: "That payment belongs to another order." };
  if (payment.amount !== order.totalAmount || payment.currency !== order.currency) {
    console.error(`[payments] amount mismatch on order ${order.id}: got ${payment.amount} ${payment.currency}`);
    return { ok: false, error: "The amount paid doesn't match this order. Contact support and we'll sort it out." };
  }
  let p = payment;
  if (p.status === "authorized") {
    try {
      p = await capturePayment(creds, p.id, order.totalAmount, order.currency);
    } catch (err) {
      if (!(err instanceof RazorpayError)) throw err;
      console.warn("[payments] capture:", err.message);
    }
  }
  if (p.status !== "captured") return { ok: false, error: "The payment hasn't completed yet." };
  const pricing = (await getModuleSettings()).pricing;

  const result = await db.transaction(async (tx) => {
    const [o] = await tx.select().from(paymentOrders).where(eq(paymentOrders.id, order.id)).for("update");
    if (!o) return null;
    if (o.status === "paid") return { expiresAt: o.termEndsAt ?? new Date(), label: o.planName, alreadyPaid: true };
    const snap = o.packageSnapshot;
    if (!snap) throw new Error(`package order ${o.id} has no package snapshot`);

    const now = new Date();
    let expiresAt = new Date(now.getTime() + snap.validityDays * 86_400_000);
    if (o.userId) {
      // Earned before GST, spread over the credits for the unused-credit report (P28).
      const g = await grantPackage(tx, {
        userId: o.userId,
        userName: o.userName,
        userEmail: o.userEmail,
        snapshot: snap,
        pricing,
        source: "paid",
        paymentOrderId: o.id,
        earnedPaise: o.baseAmount,
        now,
      });
      expiresAt = g.expiresAt;
    } else {
      // Paid after the account was deleted: keep the money record and say so.
      console.error(`[payments] package order ${o.id} paid but its account is gone; needs a refund`);
    }
    await tx
      .update(paymentOrders)
      .set({ status: "paid", paidAt: now, gatewayPaymentId: p.id, method: p.method, termStartsAt: now, termEndsAt: expiresAt, failureReason: null })
      .where(eq(paymentOrders.id, o.id));
    if (o.couponId) await useForOrder(tx, o);
    return { expiresAt, label: o.planName, alreadyPaid: false };
  });
  if (!result) return { ok: false, error: "Order not found." };
  if (!result.alreadyPaid) afterPaid(order.id, sendPackageReceipt);
  return { ok: true, expiresAt: result.expiresAt.toISOString(), planName: result.label, alreadyPaid: result.alreadyPaid };
}

const dateOnly = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Kolkata" });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Email the receipt for a paid package order (also admin "Resend receipt"). */
export async function sendPackageReceipt(orderId: string): Promise<void> {
  const [o] = await db.select().from(paymentOrders).where(eq(paymentOrders.id, orderId));
  if (!o || o.status !== "paid" || !o.userEmail) throw new Error("Only a paid order with an email has a receipt.");
  const snap = o.packageSnapshot;
  const file = await invoiceFile(o.id).catch((err) => {
    console.error("[invoices] couldn't attach the invoice:", err instanceof Error ? err.message : err);
    return null;
  });
  const money = (paise: number) => formatPaise(paise, o.currency);
  const validUntil = o.termEndsAt ? dateOnly(o.termEndsAt) : "";
  const rows: [string, string][] = [
    file ? ["Invoice number", file.number] : ["Order number", String(o.number)],
    ["Date", dateOnly(o.paidAt ?? o.createdAt)],
    ["Item", o.planName],
    ...(snap ? ([["Includes", contentsLabel(snap.items)]] as [string, string][]) : []),
    ...(validUntil ? ([["Use by", validUntil]] as [string, string][]) : []),
    // A discount code, as the buyer saw it at checkout (coupons spec C22).
    ...(o.couponCode ? ([[`Discount (${o.couponCode})`, `−${money(o.couponDiscountPaise)}`]] as [string, string][]) : []),
    ...(o.taxAmount > 0
      ? ([
          ["Price", money(o.baseAmount)],
          [`GST (${o.taxRate}%)`, money(o.taxAmount)],
        ] as [string, string][])
      : []),
    ["Total paid", money(o.totalAmount)],
    ...(o.method ? ([["Paid by", o.method.toUpperCase() === "UPI" ? "UPI" : o.method[0].toUpperCase() + o.method.slice(1)]] as [string, string][]) : []),
    ["Payment ID", o.gatewayPaymentId ?? ""],
  ];
  const table = `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin:8px 0 18px;font-family:Arial,Helvetica,sans-serif;font-size:14px;">${rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:7px 0;border-bottom:1px solid #E5E7EB;color:#6B7280;">${esc(k)}</td><td style="padding:7px 0;border-bottom:1px solid #E5E7EB;color:#111827;text-align:right;font-weight:${k === "Total paid" ? "bold" : "normal"};">${esc(v)}</td></tr>`,
    )
    .join("")}</table>`;
  // Wording: admin Engagement → Email templates ("AI interview package bought").
  await sendTemplateEmail("interview_package_receipt", {
    to: o.userEmail,
    values: {
      user_name: greetingName(o.userName),
      package_name: snap?.name ?? o.planName,
      package_contents: snap ? contentsLabel(snap.items) : o.planName,
      valid_until: validUntil || "their expiry date",
      total_paid: money(o.totalAmount),
      receipt_details: table,
    },
    buttonUrl: absoluteUrl("/mock-interviews/ai"),
    attachments: file ? [file.attachment] : undefined,
  });
}
