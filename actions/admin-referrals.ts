"use server";

// Admin → Engagement → Referrals (docs/referrals/spec.md F27–F31). Every action
// checks for an admin session, validates with Zod and re-runs the same field
// rules as the screens (partnerErrors, referralCodeErrors). Money rules are
// enforced here, with the partner's row locked: a payout never exceeds what's
// Available, and a commission already paid out can't be reversed.

import { randomUUID } from "node:crypto";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { coupons, couponRedemptions, referralCommissions, referralConfig, referralPartners, referralPayoutProofs, referralPayouts, paymentOrders } from "@/db/schema";
import { requireAdmin } from "@/lib/current-user";
import { authPartner } from "@/lib/auth-partner";
import { sendTemplateEmail } from "@/lib/email-templates";
import { greetingName } from "@/lib/email-templates-model";
import { formatPaise } from "@/lib/billing-model";
import { absoluteUrl } from "@/lib/site-url";
import { normalizeCode } from "@/lib/coupons/model";
import { getReferralConfig, newLinkToken } from "@/lib/referrals/data";
import { readProof } from "@/lib/referrals/payout-proof";
import { removePartnerPhoto, savePartnerPhoto } from "@/lib/referrals/photo";
import { PARTNER_TYPES, PAYOUT_METHOD_LABELS, REFERRAL_CONFIG_RANGES, REFERRAL_LIMITS, TARGETS, partnerErrors, referralCodeErrors, type ReferralConfig } from "@/lib/referrals/model";

/** What a form action answers when it's sent something that isn't a form. */
const NOT_A_FORM = "Something went wrong. Reload the page and try again.";

type Result = { ok: true } | { ok: false; error: string };
const PATH = "/jmp-admin/referrals";
const refresh = () => revalidatePath(PATH, "layout");

/* ---------------- partners ---------------- */

const partnerSchema = z.object({
  id: z.string().min(1).max(64).nullable(),
  name: z.string().trim().max(REFERRAL_LIMITS.nameMax),
  type: z.enum(PARTNER_TYPES, { error: "Pick what they do." }),
  typeOther: z.string().trim().max(REFERRAL_LIMITS.typeOtherMax),
  email: z.string().trim().toLowerCase().max(254),
  phone: z.string().trim().max(20),
  links: z.array(z.string().trim().max(300)).max(REFERRAL_LIMITS.linksMax + 1),
  note: z.string().trim().max(REFERRAL_LIMITS.noteMax),
  holdDays: z.number().int(),
});

export async function savePartnerAction(raw: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const p = partnerSchema.safeParse(raw);
  if (!p.success) return { ok: false, error: "Some details didn't come through. Reload the page and try again." };
  const v = { ...p.data, phone: p.data.phone.replace(/\D/g, "").slice(-10), typeOther: p.data.type === "other" ? p.data.typeOther : "" };
  const others = await db
    .select({ email: referralPartners.email })
    .from(referralPartners)
    .where(v.id ? ne(referralPartners.id, v.id) : sql`true`);
  const first = Object.values(partnerErrors(v, { existingEmails: others.map((o) => o.email) }))[0];
  if (first) return { ok: false, error: first };
  try {
    if (v.id) {
      const r = await db
        .update(referralPartners)
        .set({ name: v.name, partnerType: v.type, partnerTypeOther: v.typeOther, email: v.email, phone: v.phone, links: v.links, note: v.note, holdDays: v.holdDays, updatedBy: adminId })
        .where(eq(referralPartners.id, v.id))
        .returning({ id: referralPartners.id });
      if (!r.length) return { ok: false, error: "That partner no longer exists. Reload the page." };
    } else {
      await db.insert(referralPartners).values({ id: randomUUID(), name: v.name, partnerType: v.type, partnerTypeOther: v.typeOther, email: v.email, phone: v.phone, links: v.links, note: v.note, holdDays: v.holdDays, createdBy: adminId, updatedBy: adminId });
    }
  } catch (err) {
    if (String(err).includes("referral_partners_email_uq")) return { ok: false, error: "Another partner already uses this email." };
    throw err;
  }
  refresh();
  return { ok: true };
}

/** Set or replace a partner's photo (form fields: id, photo). */
export async function savePartnerPhotoAction(form: FormData): Promise<Result> {
  await requireAdmin();
  // A form action sent anything but a form is refused before it's read (pentest R2-L3).
  if (!(form instanceof FormData)) return { ok: false, error: NOT_A_FORM };
  const id = z.string().min(1).max(64).safeParse(form.get("id"));
  if (!id.success) return { ok: false, error: "That partner no longer exists." };
  const r = await savePartnerPhoto(id.data, form.get("photo"));
  if (r.ok) refresh();
  return r;
}

export async function removePartnerPhotoAction(rawId: unknown): Promise<Result> {
  await requireAdmin();
  const id = z.string().min(1).max(64).safeParse(rawId);
  if (!id.success) return { ok: false, error: "That partner no longer exists." };
  await removePartnerPhoto(id.data);
  refresh();
  return { ok: true };
}

const idsSchema = z.array(z.string().min(1).max(64)).min(1).max(500);

export async function setPartnersStatusAction(rawIds: unknown, rawStatus: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const ids = idsSchema.safeParse(rawIds);
  const status = z.enum(["active", "paused", "ended"]).safeParse(rawStatus);
  if (!ids.success || !status.success) return { ok: false, error: "Nothing to change." };
  await db.update(referralPartners).set({ status: status.data, updatedBy: adminId }).where(inArray(referralPartners.id, ids.data));
  refresh();
  return { ok: true };
}

/** Make (or remake) the private link (F21). The link is shown once: only its hash is kept. */
export async function reissueLinkAction(rawId: unknown): Promise<{ ok: true; url: string; expiresAt: string } | { ok: false; error: string }> {
  const adminId = await requireAdmin();
  const id = z.string().min(1).max(64).safeParse(rawId);
  if (!id.success) return { ok: false, error: "That partner no longer exists." };
  const { linkLifetimeDays } = await getReferralConfig();
  const { token, hash } = newLinkToken();
  const expiresAt = new Date(Date.now() + linkLifetimeDays * 86_400_000);
  const r = await db
    .update(referralPartners)
    .set({ linkTokenHash: hash, linkActive: true, linkExpiresAt: expiresAt, updatedBy: adminId })
    .where(eq(referralPartners.id, id.data))
    .returning({ id: referralPartners.id });
  if (!r.length) return { ok: false, error: "That partner no longer exists." };
  refresh();
  return { ok: true, url: absoluteUrl(`/influencer/r/${token}`), expiresAt: expiresAt.toISOString() };
}

export async function turnOffLinkAction(rawId: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const id = z.string().min(1).max(64).safeParse(rawId);
  if (!id.success) return { ok: false, error: "That partner no longer exists." };
  await db.update(referralPartners).set({ linkActive: false, updatedBy: adminId }).where(eq(referralPartners.id, id.data));
  refresh();
  return { ok: true };
}

/** Email the partner a link to set their password for /influencer (F22). */
export async function sendPartnerInviteAction(rawId: unknown): Promise<Result> {
  await requireAdmin();
  const id = z.string().min(1).max(64).safeParse(rawId);
  if (!id.success) return { ok: false, error: "That partner no longer exists." };
  const [p] = await db.select({ email: referralPartners.email, status: referralPartners.status }).from(referralPartners).where(eq(referralPartners.id, id.data));
  if (!p) return { ok: false, error: "That partner no longer exists." };
  if (!(await getReferralConfig()).signInEnabled) return { ok: false, error: "Partner sign-in is turned off in Settings → Referrals." };
  try {
    await authPartner.api.requestPasswordReset({ body: { email: p.email, redirectTo: "/influencer/set-password" } });
  } catch (err) {
    console.error("[referrals] invite email failed:", err instanceof Error ? err.message : err);
    return { ok: false, error: "The email couldn't be sent. Check Settings → Email delivery." };
  }
  await db.update(referralPartners).set({ invitedAt: new Date() }).where(eq(referralPartners.id, id.data));
  refresh();
  return { ok: true };
}

/* ---------------- codes ---------------- */

const terms = z.object({
  on: z.boolean(),
  discountKind: z.enum(["percent", "amount"]),
  discountValue: z.number().min(0).max(10_000_000),
  capPaise: z.number().int().nullable(),
  commissionPercent: z.number().min(0).max(REFERRAL_LIMITS.commissionMax),
});
const iso = z.string().datetime({ offset: true }).nullable();
const int = z.number().int().nullable();
const codeSchema = z.object({
  id: z.string().uuid().nullable(),
  partnerId: z.string().min(1).max(64),
  code: z.string().trim().max(40),
  note: z.string().trim().max(REFERRAL_LIMITS.noteMax),
  terms: z.object({ plans: terms, packages: terms, ai_interviews: terms }),
  planIds: z.array(z.string().uuid()).max(50),
  billing: z.array(z.enum(["monthly", "yearly"])).max(2),
  paymentTypes: z.array(z.enum(["new", "renew", "upgrade"])).max(3),
  firstPaymentOnly: z.boolean(),
  audience: z.enum(["anyone", "new_users"]),
  totalLimit: int,
  perPersonLimit: int,
  minOrderPaise: int,
  startsAt: iso,
  endsAt: iso,
});

export async function saveReferralCodeAction(raw: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const p = codeSchema.safeParse(raw);
  if (!p.success) return { ok: false, error: "Some details didn't come through. Reload the page and try again." };
  const v = { ...p.data, code: normalizeCode(p.data.code) };
  // A percentage has no amount-style value, and only a percentage has a cap.
  for (const t of TARGETS) if (v.terms[t].discountKind === "amount") v.terms[t].capPaise = null;
  return db.transaction(async (tx) => {
    const [partner] = await tx.select({ status: referralPartners.status }).from(referralPartners).where(eq(referralPartners.id, v.partnerId));
    if (!partner || partner.status === "ended") return { ok: false, error: "Pick an active or paused partner." } as const;
    const [saved] = v.id ? await tx.select().from(coupons).where(and(eq(coupons.id, v.id), eq(coupons.kind, "referral"))).for("update") : [];
    if (v.id && !saved) return { ok: false, error: "That code no longer exists. Reload the page." } as const;
    const others = await tx
      .select({ code: coupons.code })
      .from(coupons)
      .where(v.id ? ne(coupons.id, v.id) : sql`true`);
    const first = Object.values(
      referralCodeErrors(v, { existingCodes: others.map((o) => o.code), saved: saved ? { startsAt: saved.startsAt?.toISOString() ?? null, endsAt: saved.endsAt?.toISOString() ?? null } : undefined }),
    )[0];
    if (first) return { ok: false, error: first } as const;
    if (saved) {
      if (saved.partnerId !== v.partnerId) return { ok: false, error: "A code stays with the partner it was made for." } as const;
      const [{ n }] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(couponRedemptions)
        .where(and(eq(couponRedemptions.couponId, saved.id), inArray(couponRedemptions.status, ["held", "used"])));
      if (n > 0 && (saved.code !== v.code || JSON.stringify(saved.referralTerms) !== JSON.stringify(v.terms)))
        return { ok: false, error: "This code has sales, so its name, discounts and commission can't change. End it and make a new one." } as const;
    }
    const values = {
      code: v.code,
      note: v.note,
      kind: "referral",
      value: 0,
      capPaise: null,
      targets: TARGETS.filter((t) => v.terms[t].on),
      planIds: v.planIds,
      billing: v.billing,
      paymentTypes: v.paymentTypes,
      firstPaymentOnly: v.terms.plans.on && v.firstPaymentOnly,
      freeDifficulty: null,
      freeDurationMin: null,
      audience: v.audience,
      emails: [] as string[],
      totalLimit: v.totalLimit,
      perPersonLimit: v.perPersonLimit,
      startsAt: v.startsAt ? new Date(v.startsAt) : null,
      endsAt: v.endsAt ? new Date(v.endsAt) : null,
      minOrderPaise: v.minOrderPaise,
      partnerId: v.partnerId,
      referralTerms: v.terms,
      updatedBy: adminId,
    };
    try {
      if (saved) await tx.update(coupons).set(values).where(eq(coupons.id, saved.id));
      else await tx.insert(coupons).values({ ...values, createdBy: adminId });
    } catch (err) {
      if (String(err).includes("coupons_code_uq")) return { ok: false, error: "A coupon or referral code already uses this name." } as const;
      throw err;
    }
    refresh();
    return { ok: true } as const;
  });
}

export async function setReferralCodesPausedAction(rawIds: unknown, rawPaused: unknown): Promise<Result> {
  await requireAdmin();
  const ids = z.array(z.string().uuid()).min(1).max(500).safeParse(rawIds);
  const paused = z.boolean().safeParse(rawPaused);
  if (!ids.success || !paused.success) return { ok: false, error: "Nothing to change." };
  await db.update(coupons).set({ paused: paused.data }).where(and(inArray(coupons.id, ids.data), eq(coupons.kind, "referral")));
  refresh();
  return { ok: true };
}

export async function endReferralCodeAction(rawId: unknown): Promise<Result> {
  await requireAdmin();
  const id = z.string().uuid().safeParse(rawId);
  if (!id.success) return { ok: false, error: "That code no longer exists." };
  const now = new Date();
  await db
    .update(coupons)
    .set({ endsAt: now, startsAt: sql`case when ${coupons.startsAt} > ${now} then null else ${coupons.startsAt} end` })
    .where(and(eq(coupons.id, id.data), eq(coupons.kind, "referral"), sql`(${coupons.endsAt} is null or ${coupons.endsAt} > ${now})`));
  refresh();
  return { ok: true };
}

/* ---------------- money ---------------- */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Earned, pending and paid for a partner, worked out in SQL (F17). Test-mode payments never count (F15). */
async function balance(tx: Tx, partnerId: string) {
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

const payoutSchema = z.object({
  partnerId: z.string().min(1).max(64),
  amountPaise: z.number().int().min(100).max(1_000_000_000),
  paidOn: z.string().datetime({ offset: true }),
  method: z.enum(["bank", "upi", "other"]),
  reference: z.string().trim().min(4).max(REFERRAL_LIMITS.referenceMax),
  note: z.string().trim().max(REFERRAL_LIMITS.noteMax),
});

/** Form fields: payout (the details as JSON) and, if there is one, proof (an image). */
export async function recordPayoutAction(form: FormData): Promise<Result> {
  const adminId = await requireAdmin();
  // A form action sent anything but a form is refused before it's read (pentest R2-L3).
  if (!(form instanceof FormData)) return { ok: false, error: NOT_A_FORM };
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("payout") ?? ""));
  } catch {
    raw = null;
  }
  const p = payoutSchema.safeParse(raw);
  if (!p.success) return { ok: false, error: "Check the amount, date and reference." };
  const v = p.data;
  const proof = form.has("proof") ? await readProof(form.get("proof")) : null;
  if (proof && !proof.ok) return proof;
  if (new Date(v.paidOn).getTime() > Date.now() + 86_400_000) return { ok: false, error: "The payout date can't be in the future." };
  const r = await db.transaction(async (tx) => {
    const [partner] = await tx.select().from(referralPartners).where(eq(referralPartners.id, v.partnerId)).for("update");
    if (!partner) return { ok: false, error: "That partner no longer exists." } as const;
    const b = await balance(tx, v.partnerId);
    const { minPayoutPaise } = await getReferralConfig();
    if (v.amountPaise < minPayoutPaise) return { ok: false, error: `The smallest payout is ${formatPaise(minPayoutPaise, "INR")} (Settings → Referrals).` } as const;
    if (v.amountPaise > b.available) return { ok: false, error: `That's more than they have available (${formatPaise(b.available, "INR")}).` } as const;
    const [payout] = await tx
      .insert(referralPayouts)
      .values({ partnerId: v.partnerId, amountPaise: v.amountPaise, paidOn: new Date(v.paidOn), method: v.method, reference: v.reference, note: v.note, recordedBy: adminId })
      .returning({ id: referralPayouts.id });
    if (proof) await tx.insert(referralPayoutProofs).values({ payoutId: payout.id, contentType: proof.contentType, data: proof.data, uploadedBy: adminId });
    return { ok: true, partner } as const;
  });
  if (!r.ok) return r;
  // Tell the partner (best effort: the payout is recorded either way). Wording: Email templates.
  try {
    await sendTemplateEmail("partner_payout", {
      to: r.partner.email,
      values: {
        user_name: greetingName(r.partner.name),
        amount: formatPaise(v.amountPaise, "INR"),
        paid_on: new Date(v.paidOn).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Kolkata" }),
        method: PAYOUT_METHOD_LABELS[v.method],
        reference: v.reference,
      },
      buttonUrl: absoluteUrl("/influencer"),
    });
  } catch (err) {
    console.error("[referrals] payout email failed:", err instanceof Error ? err.message : err);
  }
  refresh();
  return { ok: true };
}

/** Add or replace the transfer proof of a payout already recorded (form fields: payoutId, proof). */
export async function savePayoutProofAction(form: FormData): Promise<Result> {
  const adminId = await requireAdmin();
  // A form action sent anything but a form is refused before it's read (pentest R2-L3).
  if (!(form instanceof FormData)) return { ok: false, error: NOT_A_FORM };
  const id = z.string().uuid().safeParse(form.get("payoutId"));
  if (!id.success) return { ok: false, error: "That payout no longer exists." };
  const proof = await readProof(form.get("proof"));
  if (!proof.ok) return proof;
  const [payout] = await db.select({ id: referralPayouts.id }).from(referralPayouts).where(eq(referralPayouts.id, id.data));
  if (!payout) return { ok: false, error: "That payout no longer exists." };
  const row = { contentType: proof.contentType, data: proof.data, uploadedBy: adminId, uploadedAt: new Date() };
  await db.insert(referralPayoutProofs).values({ payoutId: payout.id, ...row }).onConflictDoUpdate({ target: referralPayoutProofs.payoutId, set: row });
  refresh();
  return { ok: true };
}

/** Reverse a commission (F14): only while pending or available, never once it's been paid out. */
export async function reverseCommissionAction(rawId: unknown, rawReason: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const id = z.string().uuid().safeParse(rawId);
  const reason = z.string().trim().min(REFERRAL_LIMITS.reasonMin).max(REFERRAL_LIMITS.noteMax).safeParse(rawReason);
  if (!id.success) return { ok: false, error: "That sale no longer exists." };
  if (!reason.success) return { ok: false, error: `Give a reason of at least ${REFERRAL_LIMITS.reasonMin} characters.` };
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(referralCommissions).where(eq(referralCommissions.id, id.data));
    if (!c) return { ok: false, error: "That sale no longer exists." } as const;
    if (c.reversedAt) return { ok: false, error: "It's already reversed." } as const;
    await tx.select({ id: referralPartners.id }).from(referralPartners).where(eq(referralPartners.id, c.partnerId)).for("update");
    // Paid out = covered by payouts, oldest commission first. Reversing it would leave the wallet below zero.
    const b = await balance(tx, c.partnerId);
    if (c.availableFrom.getTime() <= Date.now() && c.commissionPaise > b.available) return { ok: false, error: "This commission has been paid out already, so it can't be reversed." } as const;
    await tx.update(referralCommissions).set({ reversedAt: new Date(), reversedBy: adminId, reversedReason: reason.data }).where(eq(referralCommissions.id, c.id));
    refresh();
    return { ok: true } as const;
  });
}

/* ---------------- settings ---------------- */

export async function getReferralConfigAction(): Promise<ReferralConfig> {
  await requireAdmin();
  return getReferralConfig();
}

export async function saveReferralConfigAction(raw: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const p = z
    .object({
      defaultHoldDays: z.number().int().min(REFERRAL_LIMITS.holdMin).max(REFERRAL_LIMITS.holdMax),
      linkLifetimeDays: z.number().int().min(REFERRAL_LIMITS.linkDaysMin).max(REFERRAL_LIMITS.linkDaysMax),
      programEnabled: z.boolean(),
      targets: z.array(z.enum(TARGETS)).max(3),
      maxCommissionPercent: z.number().min(0).max(REFERRAL_LIMITS.commissionMax).refine((n) => Number.isInteger(Math.round(n * 10)) && Math.abs(n * 10 - Math.round(n * 10)) < 1e-9),
      minPayoutPaise: z.number().int().min(REFERRAL_CONFIG_RANGES.minPayoutPaise[0]).max(REFERRAL_CONFIG_RANGES.minPayoutPaise[1]),
      signInEnabled: z.boolean(),
      linksEnabled: z.boolean(),
      inviteHours: z.number().int().min(REFERRAL_CONFIG_RANGES.inviteHours[0]).max(REFERRAL_CONFIG_RANGES.inviteHours[1]),
      statementsEnabled: z.boolean(),
      statementDay: z.number().int().min(REFERRAL_CONFIG_RANGES.statementDay[0]).max(REFERRAL_CONFIG_RANGES.statementDay[1]),
    })
    .safeParse(raw);
  if (!p.success) return { ok: false, error: "Check the values marked in red." };
  const { maxCommissionPercent, ...rest } = p.data;
  const row = { ...rest, targets: [...new Set(rest.targets)], maxCommissionTenths: Math.round(maxCommissionPercent * 10), updatedBy: adminId };
  await db.insert(referralConfig).values({ id: "app", ...row }).onConflictDoUpdate({ target: referralConfig.id, set: row });
  revalidatePath("/jmp-admin/referrals", "layout");
  return { ok: true };
}
