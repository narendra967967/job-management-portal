import "server-only";

// Referrals on the server (docs/referrals/spec.md): reading partners, codes,
// sales with commission and payouts for the admin pages and the partner
// dashboard, the settings, and the private link's token.

import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { couponRedemptions, coupons, paymentOrders, referralCommissions, referralConfig, referralPartners, referralPayouts } from "@/db/schema";
import { PERIOD_LABELS } from "@/lib/billing-model";
import {
  allocatePayouts,
  forPartner,
  shortName,
  type Partner,
  type Payout,
  type PayoutMethod,
  type ReferralCode,
  type ReferralConfig,
  type Sale,
  type Target,
} from "@/lib/referrals/model";
import type { BillingPeriod, PlanPaymentType } from "@/lib/coupons/model";

type PartnerRow = typeof referralPartners.$inferSelect;
type CodeRow = typeof coupons.$inferSelect;

export const DEFAULT_REFERRAL_CONFIG: ReferralConfig = { defaultHoldDays: 7, linkLifetimeDays: 180 };

export async function getReferralConfig(): Promise<ReferralConfig> {
  const [r] = await db.select().from(referralConfig).where(eq(referralConfig.id, "app"));
  return r ? { defaultHoldDays: r.defaultHoldDays, linkLifetimeDays: r.linkLifetimeDays } : DEFAULT_REFERRAL_CONFIG;
}

export function toPartner(r: PartnerRow): Partner {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone,
    links: r.links,
    note: r.note,
    status: r.status as Partner["status"],
    holdDays: r.holdDays,
    // "Active" only if a link exists: a partner with no token yet has nothing to open.
    linkActive: r.linkActive && !!r.linkTokenHash,
    linkExpiresAt: r.linkExpiresAt?.toISOString() ?? null,
    invitedAt: r.invitedAt?.toISOString() ?? null,
    lastSignInAt: r.lastSignInAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}

export function toReferralCode(r: CodeRow): ReferralCode {
  return {
    id: r.id,
    partnerId: r.partnerId ?? "",
    code: r.code,
    note: r.note,
    terms: r.referralTerms!,
    planIds: r.planIds,
    billing: r.billing as BillingPeriod[],
    paymentTypes: r.paymentTypes as PlanPaymentType[],
    firstPaymentOnly: r.firstPaymentOnly,
    audience: r.audience === "new_users" ? "new_users" : "anyone",
    totalLimit: r.totalLimit,
    perPersonLimit: r.perPersonLimit,
    startsAt: r.startsAt?.toISOString() ?? null,
    endsAt: r.endsAt?.toISOString() ?? null,
    minOrderPaise: r.minOrderPaise,
    paused: r.paused,
    createdAt: r.createdAt.toISOString(),
  };
}

/** "Pro plan, yearly", the package's name, or "Medium · 30 min". */
function itemOf(o: { kind: string; planName: string; period: BillingPeriod | null; packageSnapshot: { name: string } | null }): string {
  if (o.kind === "ai_interview_package") return o.packageSnapshot?.name ?? o.planName.replace(/^AI interview package: /, "");
  if (o.kind === "ai_interview") {
    // "AI mock interview: 30 min, Medium" → "Medium · 30 min"
    const m = /:\s*(\d+) min, (\w+)/.exec(o.planName);
    return m ? `${m[2]} · ${m[1]} min` : o.planName;
  }
  return `${o.planName} plan${o.period ? `, ${PERIOD_LABELS[o.period].toLowerCase()}` : ""}`;
}

/** Sales with commission, newest first, with paid / available / pending worked out from the payouts. */
async function salesFor(partnerIds: string[] | null): Promise<{ sales: Sale[]; payouts: Payout[] }> {
  const where = partnerIds ? inArray(referralCommissions.partnerId, partnerIds.length ? partnerIds : ["-"]) : undefined;
  const [rows, payoutRows] = await Promise.all([
    db
      .select({ c: referralCommissions, code: coupons.code, r: couponRedemptions, o: paymentOrders })
      .from(referralCommissions)
      .innerJoin(coupons, eq(coupons.id, referralCommissions.couponId))
      .innerJoin(couponRedemptions, eq(couponRedemptions.id, referralCommissions.redemptionId))
      .innerJoin(paymentOrders, eq(paymentOrders.id, referralCommissions.paymentOrderId))
      .where(where)
      .orderBy(desc(referralCommissions.createdAt)),
    db
      .select()
      .from(referralPayouts)
      .where(partnerIds ? inArray(referralPayouts.partnerId, partnerIds.length ? partnerIds : ["-"]) : undefined)
      .orderBy(desc(referralPayouts.paidOn)),
  ]);
  const raw: Sale[] = rows.map(({ c, code, r, o }) => ({
    id: c.id,
    at: c.createdAt.toISOString(),
    partnerId: c.partnerId,
    codeId: c.couponId,
    code,
    target: c.target as Target,
    item: itemOf({ kind: o.kind, planName: o.planName, period: o.period, packageSnapshot: o.packageSnapshot }),
    buyer: shortName(r.userName || "A buyer"),
    buyerFull: { name: r.userName, email: r.userEmail },
    priceBeforePaise: r.pricePaise,
    discountPaise: r.discountPaise,
    paidPaise: r.paidPaise,
    taxablePaise: c.basePaise,
    commissionPercent: c.percentTenths / 10,
    commissionPaise: c.commissionPaise,
    status: c.reversedAt ? "reversed" : o.mode === "live" ? "available" : "test",
    availableOn: c.availableFrom.toISOString(),
    reversedReason: c.reversedReason,
  }));
  const payouts: Payout[] = payoutRows.map((p) => ({
    id: p.id,
    partnerId: p.partnerId,
    amountPaise: p.amountPaise,
    paidOn: p.paidOn.toISOString(),
    method: p.method as PayoutMethod,
    reference: p.reference,
    note: p.note,
  }));
  const ids = [...new Set([...raw.map((s) => s.partnerId), ...payouts.map((p) => p.partnerId)])];
  const sales = ids
    .flatMap((id) =>
      allocatePayouts(
        raw.filter((s) => s.partnerId === id),
        payouts.filter((p) => p.partnerId === id),
      ),
    )
    .sort((a, b) => b.at.localeCompare(a.at));
  return { sales, payouts };
}

/** Everything the admin Referrals pages show. */
export async function loadReferralAdminData() {
  const [partnerRows, codeRows, { sales, payouts }] = await Promise.all([
    db.select().from(referralPartners).orderBy(desc(referralPartners.createdAt)),
    db.select().from(coupons).where(and(eq(coupons.kind, "referral"), isNotNull(coupons.partnerId))).orderBy(desc(coupons.createdAt)),
    salesFor(null),
  ]);
  return { partners: partnerRows.map(toPartner), codes: codeRows.map(toReferralCode), sales, payouts };
}

/** One partner's dashboard: their codes, sales (no buyer contact details) and payouts. */
export async function partnerView(partnerId: string) {
  const [p] = await db.select().from(referralPartners).where(eq(referralPartners.id, partnerId));
  if (!p) return null;
  const [codeRows, { sales, payouts }] = await Promise.all([
    db.select().from(coupons).where(and(eq(coupons.kind, "referral"), eq(coupons.partnerId, partnerId))).orderBy(desc(coupons.createdAt)),
    salesFor([partnerId]),
  ]);
  return { partner: toPartner(p), codes: codeRows.map(toReferralCode), sales: forPartner(sales), payouts };
}

/* ---------------- the private link (F21) ---------------- */

export const hashLinkToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** A new random token; only its hash is stored. */
export function newLinkToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashLinkToken(token) };
}

/** The partner behind a private link, if it's on and hasn't expired. Notes the visit. */
export async function partnerIdByLink(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const [p] = await db
    .select({ id: referralPartners.id })
    .from(referralPartners)
    .where(and(eq(referralPartners.linkTokenHash, hashLinkToken(token)), eq(referralPartners.linkActive, true), sql`(${referralPartners.linkExpiresAt} is null or ${referralPartners.linkExpiresAt} > now())`));
  if (!p) return null;
  await db.update(referralPartners).set({ lastLinkVisitAt: new Date() }).where(eq(referralPartners.id, p.id));
  return p.id;
}
