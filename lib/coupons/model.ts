// Coupons and discounts (docs/coupons/spec.md): the shared rules, used by the
// admin screens, the checkout code boxes and, later, the server. Pure functions,
// no I/O. Money is in paise.

import type { Difficulty } from "@/lib/mock-interviews/model";

/** "referral": a partner's referral code (docs/referrals/spec.md), priced per target from referralTerms. */
export type CouponKind = "percent" | "amount" | "free_interview" | "referral";
export type CouponTarget = "plans" | "ai_interviews" | "packages";
export type PlanPaymentType = "new" | "renew" | "upgrade";
export type BillingPeriod = "monthly" | "yearly";
export type Audience = "anyone" | "emails" | "new_users";
export type CouponStatus = "active" | "scheduled" | "paused" | "ended" | "used_up";

export const KIND_LABELS: Record<CouponKind, string> = { percent: "Percentage off", amount: "Fixed amount off", free_interview: "Free AI interview", referral: "Referral code" };

/** One target's terms on a referral code (docs/referrals/spec.md F4, F5); lib/referrals/model.ts TargetTerms has the same shape. */
export interface ReferralTerms {
  on: boolean;
  discountKind: "percent" | "amount";
  discountValue: number;
  capPaise: number | null;
  commissionPercent: number;
}
export const TARGET_LABELS: Record<CouponTarget, string> = { plans: "Plans", ai_interviews: "AI mock interviews", packages: "AI interview packages" };
/** The same, inside a sentence ("doesn't work on plans"). */
const TARGET_IN_TEXT: Record<CouponTarget, string> = { plans: "plans", ai_interviews: "AI mock interviews", packages: "AI interview packages" };
export const PAYMENT_TYPE_LABELS: Record<PlanPaymentType, string> = { new: "New plan", renew: "Renewal", upgrade: "Upgrade" };
export const AUDIENCE_LABELS: Record<Audience, string> = { anyone: "Anyone with the code", emails: "Specific people", new_users: "New users only" };
export const STATUS_LABELS: Record<CouponStatus, string> = { active: "Active", scheduled: "Scheduled", paused: "Paused", ended: "Ended", used_up: "Used up" };
export const COUPON_STATUSES: CouponStatus[] = ["active", "scheduled", "paused", "ended", "used_up"];

export interface Coupon {
  id: string;
  code: string;
  note: string;
  kind: CouponKind;
  /** percent: 1–100; amount: paise. Unused for a free interview. */
  value: number;
  /** percent only: the most it takes off, paise. null = no cap. */
  capPaise: number | null;
  targets: CouponTarget[];
  /** Plans: which plans (empty = any), which billing, which payments, first payment only (C9, C10). */
  planIds: string[];
  billing: BillingPeriod[];
  paymentTypes: PlanPaymentType[];
  firstPaymentOnly: boolean;
  /** free_interview only: the level and length it books (C4). */
  freeInterview: { difficulty: Difficulty; durationMin: number } | null;
  audience: Audience;
  emails: string[];
  totalLimit: number | null;
  perPersonLimit: number | null;
  startsAt: string | null;
  endsAt: string | null;
  minOrderPaise: number | null;
  paused: boolean;
  /** Referral codes only: each target's discount and commission. */
  referralTerms?: Record<CouponTarget, ReferralTerms> | null;
  createdAt: string;
  /** Admin list: uses so far, what people paid with it and what it took off. */
  uses: number;
  revenuePaise: number;
  discountPaise: number;
}

export const COUPON_LIMITS = { codeMin: 3, codeMax: 30, noteMax: 200, percentMax: 99, emailsMax: 500, wrongTriesPerHour: 10 } as const;
/** Razorpay's smallest charge (C7). */
export const MIN_CHARGE_PAISE = 100;

/** Codes are case-insensitive: stored and compared in capitals. */
export const normalizeCode = (s: string) => s.trim().toUpperCase();
export const codeError = (s: string) =>
  /^[A-Z0-9-]{3,30}$/.test(normalizeCode(s)) ? null : `Use ${COUPON_LIMITS.codeMin} to ${COUPON_LIMITS.codeMax} letters, digits or hyphens, with no spaces.`;

/** A readable code admin can use as is, e.g. "JT-7QK4M2". */
export function randomCode(prefix = "JT"): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return `${prefix}-${out}`;
}

export function statusOf(c: Pick<Coupon, "paused" | "startsAt" | "endsAt" | "totalLimit" | "uses">, now = Date.now()): CouponStatus {
  if (c.endsAt && new Date(c.endsAt).getTime() <= now) return "ended";
  if (c.totalLimit !== null && c.uses >= c.totalLimit) return "used_up";
  if (c.paused) return "paused";
  if (c.startsAt && new Date(c.startsAt).getTime() > now) return "scheduled";
  return "active";
}

const rupeesOf = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** What the code takes off, in a few words: "20% off, up to ₹200". */
export function valueLabel(c: Pick<Coupon, "kind" | "value" | "capPaise" | "freeInterview">): string {
  if (c.kind === "free_interview") return c.freeInterview ? `Free ${c.freeInterview.difficulty} · ${c.freeInterview.durationMin} min AI interview` : "Free AI interview";
  if (c.kind === "amount") return `${rupeesOf(c.value)} off`;
  return `${c.value}% off${c.capPaise ? `, up to ${rupeesOf(c.capPaise)}` : ""}`;
}

/** The live summary in the code modal (C26), in plain words. */
export function describeCoupon(c: Omit<Coupon, "id" | "createdAt" | "uses" | "revenuePaise" | "discountPaise">, planNames: Record<string, string> = {}): string {
  const parts: string[] = [];
  let what = valueLabel(c);
  if (c.kind !== "free_interview") {
    const on = c.targets.map((t) => {
      if (t !== "plans") return TARGET_LABELS[t];
      const plans = c.planIds.length ? list(c.planIds.map((id) => planNames[id] ?? "a plan")) : "any plan";
      const billing = c.billing.length === 1 ? ` (${c.billing[0]} only)` : "";
      const pays = c.paymentTypes.length && c.paymentTypes.length < 3 ? `, ${list(c.paymentTypes.map((p) => PAYMENT_TYPE_LABELS[p].toLowerCase()))} only` : "";
      return `${plans}${billing}${pays}`;
    });
    what += on.length ? ` ${on.length === 1 && c.targets[0] === "plans" ? "" : "on "}${list(on)}` : "";
  }
  parts.push(what);
  if (c.targets.includes("plans") && c.firstPaymentOnly && c.kind !== "free_interview") parts.push("first plan payment only");
  if (c.audience === "emails") parts.push(`for ${c.emails.length} ${c.emails.length === 1 ? "person" : "people"}`);
  if (c.audience === "new_users") parts.push("for people who have never paid");
  if (c.minOrderPaise) parts.push(`on orders of ${rupeesOf(c.minOrderPaise)} or more`);
  if (c.totalLimit) parts.push(`${c.totalLimit} ${c.totalLimit === 1 ? "use" : "uses"} in all`);
  if (c.perPersonLimit) parts.push(c.perPersonLimit === 1 ? "once per person" : `${c.perPersonLimit} times per person`);
  if (c.startsAt) parts.push(`from ${day(c.startsAt)}`);
  if (c.endsAt) parts.push(`until ${day(c.endsAt)}`);
  return parts.join(", ") + ".";
}

export type CouponField =
  | "code"
  | "note"
  | "percent"
  | "cap"
  | "amount"
  | "targets"
  | "billing"
  | "paymentTypes"
  | "firstPaymentOnly"
  | "emails"
  | "totalLimit"
  | "perPersonLimit"
  | "minOrder"
  | "starts"
  | "ends";

/** yyyy-mm-dd in the viewer's time zone, for comparing whole days. */
const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Largest money value a code field takes (₹1,00,000) and largest count. */
export const COUPON_MAX = { paise: 10_000_000, count: 1_000_000 } as const;

const okInt = (n: number | null) => n === null || (Number.isInteger(n) && n >= 1 && n <= COUPON_MAX.count);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Problems that stop a code being saved, per field, in plain words. The admin
 * modal shows them under each field; the server runs the same check on save.
 */
export function couponErrors(
  c: Omit<Coupon, "id" | "createdAt" | "uses" | "revenuePaise" | "discountPaise" | "paused">,
  /** saved: the code as stored before this edit (none for a new code). */
  opts: { existingCodes?: string[]; usesSoFar?: number; saved?: { startsAt: string | null; endsAt: string | null }; now?: number } = {},
): Partial<Record<CouponField, string>> {
  const e: Partial<Record<CouponField, string>> = {};
  const now = opts.now ?? Date.now();
  const free = c.kind === "free_interview";

  if (!c.code) e.code = "Enter a code.";
  else if (codeError(c.code)) e.code = codeError(c.code)!;
  else if (opts.existingCodes?.some((x) => normalizeCode(x) === c.code)) e.code = "Another code already uses this name.";
  if (c.note.length > COUPON_LIMITS.noteMax) e.note = `Keep it under ${COUPON_LIMITS.noteMax} characters.`;

  if (c.kind === "percent") {
    if (!Number.isInteger(c.value) || c.value < 1 || c.value > COUPON_LIMITS.percentMax)
      e.percent = c.value > COUPON_LIMITS.percentMax
        ? `Up to ${COUPON_LIMITS.percentMax}%. For something free, make a free AI interview code.`
        : `Enter a whole number from 1 to ${COUPON_LIMITS.percentMax}.`;
    if (c.capPaise !== null && (!(c.capPaise >= 100) || c.capPaise > COUPON_MAX.paise)) e.cap = "Use ₹1 to ₹1,00,000, or leave it empty.";
  }
  if (c.kind === "amount" && (!(c.value >= 100) || c.value > COUPON_MAX.paise)) e.amount = "Enter an amount from ₹1 to ₹1,00,000.";

  if (!free) {
    if (c.targets.length === 0) e.targets = "Pick at least one.";
    if (c.targets.includes("plans")) {
      if (c.billing.length === 0) e.billing = "Pick monthly, yearly or both.";
      if (c.paymentTypes.length === 0) e.paymentTypes = "Pick at least one kind of payment.";
      // A first plan payment is always a new plan (a Free user buying one counts as new).
      else if (c.firstPaymentOnly && !c.paymentTypes.includes("new")) e.firstPaymentOnly = "A first payment is always a new plan. Tick New plan, or untick this.";
    }
  }

  if (c.audience === "emails") {
    const bad = c.emails.find((x) => !EMAIL.test(x));
    if (c.emails.length === 0) e.emails = "Add at least one email.";
    else if (bad) e.emails = `"${bad}" doesn't look like an email.`;
    else if (c.emails.length > COUPON_LIMITS.emailsMax) e.emails = `Up to ${COUPON_LIMITS.emailsMax} emails per code.`;
  }

  const used = opts.usesSoFar ?? 0;
  if (!okInt(c.totalLimit)) e.totalLimit = "Use a whole number, 1 or more, or leave it empty.";
  else if (c.totalLimit !== null && c.totalLimit < used) e.totalLimit = `It's been used ${used} times, so this can't be lower than ${used}.`;
  if (!okInt(c.perPersonLimit)) e.perPersonLimit = "Use a whole number, 1 or more, or leave it empty.";
  else if (c.perPersonLimit !== null && c.totalLimit !== null && okInt(c.totalLimit) && c.perPersonLimit > c.totalLimit) e.perPersonLimit = "Can't be more than total uses.";

  if (!free && c.minOrderPaise !== null) {
    if (!(c.minOrderPaise >= 100) || c.minOrderPaise > COUPON_MAX.paise) e.minOrder = "Use ₹1 to ₹1,00,000, or leave it empty.";
    else if (c.kind === "amount" && c.value >= 100 && c.minOrderPaise <= c.value)
      e.minOrder = `Set it above the amount off (${rupeesOf(c.value)}), or an order at the minimum would cost nothing.`;
  }

  // Dates can't be set in the past. A running code keeps its own past start
  // (and an ended code its end) as long as that date isn't changed.
  const today = localDay(new Date(now).toISOString());
  const changed = (iso: string, was: string | null | undefined) => !was || localDay(iso) !== localDay(was);
  if (c.startsAt && localDay(c.startsAt) < today && changed(c.startsAt, opts.saved?.startsAt)) e.starts = "Pick today or a later date, or leave it empty to start right away.";
  if (c.startsAt && c.endsAt && c.endsAt <= c.startsAt) e.ends = "Must be on or after the start date.";
  else if (c.endsAt && localDay(c.endsAt) < today && changed(c.endsAt, opts.saved?.endsAt)) e.ends = "Pick today or a later date.";
  return e;
}

/** What the code is being tried on, at checkout. */
export interface CouponContext {
  target: CouponTarget;
  /** The price the person would pay without the code, as shown (paise). */
  pricePaise: number;
  planId?: string;
  billing?: BillingPeriod;
  paymentType?: PlanPaymentType;
  /** AI interview booking: the chosen level and length (free interview codes). */
  difficulty?: Difficulty;
  durationMin?: number;
  /** Settings' master values; all open when left out. */
  limits?: CodeLimits;
  /** hasPaidBefore: any payment ever (new users only); hasPaidPlanBefore: a plan payment (first plan payment only). */
  user: { email: string; hasPaidBefore: boolean; hasPaidPlanBefore: boolean; usesOfThisCode: number };
  /** Uses so far, counting held ones (C14). */
  usesSoFar: number;
  now?: number;
}

export type RefusalReason =
  | "not_found"
  | "paused"
  | "not_started"
  | "ended"
  | "used_up"
  | "used_by_you"
  | "not_for_you"
  | "new_users_only"
  | "wrong_target"
  | "wrong_plan"
  | "wrong_billing"
  | "wrong_payment"
  | "first_payment_only"
  | "below_minimum"
  | "wrong_interview"
  | "below_charge"
  | "switched_off";

/**
 * The master values over every code, from Settings → Coupons & discounts and
 * Settings → Referrals (docs/settings-coupons-referrals.md). They win over
 * whatever a code itself allows, existing codes included.
 */
export interface CodeLimits {
  couponsOn: boolean;
  couponTargets: CouponTarget[];
  freeInterviewOn: boolean;
  referralsOn: boolean;
  referralTargets: CouponTarget[];
  /** The most any code can take off: % of the price, and ₹ per order (null = no limit). */
  maxPercent: number;
  maxOffPaise: number | null;
}

export const OPEN_LIMITS: CodeLimits = {
  couponsOn: true,
  couponTargets: ["plans", "ai_interviews", "packages"],
  freeInterviewOn: true,
  referralsOn: true,
  referralTargets: ["plans", "ai_interviews", "packages"],
  maxPercent: 99,
  maxOffPaise: null,
};

/** Can any code work on this target under these limits? (The "Have a code?" box shows only then.) */
export function codesWorkOn(l: CodeLimits, target: CouponTarget): boolean {
  return (l.couponsOn && l.couponTargets.includes(target)) || (l.referralsOn && l.referralTargets.includes(target));
}

/** Settings → Coupons & discounts (one row, coupon_config). */
export interface CouponConfig {
  couponsEnabled: boolean;
  targets: CouponTarget[];
  freeInterviewEnabled: boolean;
  maxPercent: number;
  maxOffPaise: number | null;
  linksEnabled: boolean;
  linkDays: number;
  holdMinutes: number;
  wrongTriesPerHour: number;
}

export const DEFAULT_COUPON_CONFIG: CouponConfig = {
  couponsEnabled: true,
  targets: ["plans", "ai_interviews", "packages"],
  freeInterviewEnabled: true,
  maxPercent: 99,
  maxOffPaise: null,
  linksEnabled: true,
  linkDays: 7,
  holdMinutes: 30,
  wrongTriesPerHour: 10,
};

/** The allowed ranges (the database checks the same). */
export const COUPON_CONFIG_RANGES = {
  maxPercent: [1, 99],
  maxOffPaise: [100, 10_000_000],
  linkDays: [1, 30],
  holdMinutes: [10, 120],
  wrongTriesPerHour: [3, 50],
} as const;

export const REFUSAL_LABELS: Record<RefusalReason, string> = {
  not_found: "Not a valid code",
  paused: "Paused",
  not_started: "Not started yet",
  ended: "Ended",
  used_up: "Used up",
  used_by_you: "Already used by this person",
  not_for_you: "Not for this person",
  new_users_only: "New users only",
  wrong_target: "Not for this purchase",
  wrong_plan: "Not for this plan",
  wrong_billing: "Not for this billing",
  wrong_payment: "Not for this kind of payment",
  first_payment_only: "First payment only",
  below_minimum: "Below the minimum order",
  wrong_interview: "Not for this level and length",
  below_charge: "Would bring the price below ₹1",
  switched_off: "Turned off in Settings",
};

export type CouponCheck =
  | { ok: true; discountPaise: number; finalPaise: number; free: boolean; label: string }
  | { ok: false; reason: RefusalReason; message: string };

const no = (reason: RefusalReason, message: string): CouponCheck => ({ ok: false, reason, message });

/** Does this code work here, and what does it take off? (C1–C20) */
export function checkCoupon(c: Coupon | null, x: CouponContext): CouponCheck {
  const now = x.now ?? Date.now();
  if (!c) return no("not_found", "That code doesn't exist. Check the spelling.");
  // Settings' master switches come first: they hold for every code, old or new.
  const L = x.limits ?? OPEN_LIMITS;
  if (c.kind === "referral" ? !L.referralsOn : !L.couponsOn) return no("switched_off", "Discount codes aren't available right now.");
  if (!(c.kind === "referral" ? L.referralTargets : L.couponTargets).includes(x.target)) return no("switched_off", `Codes don't work on ${TARGET_IN_TEXT[x.target]} right now.`);
  if (c.kind === "free_interview" && !L.freeInterviewOn) return no("switched_off", "Free interview codes aren't available right now.");
  if (c.endsAt && new Date(c.endsAt).getTime() <= now) return no("ended", "That code has ended.");
  if (c.startsAt && new Date(c.startsAt).getTime() > now) return no("not_started", `That code starts on ${day(c.startsAt)}.`);
  if (c.paused) return no("paused", "That code isn't available right now.");
  if (c.totalLimit !== null && x.usesSoFar >= c.totalLimit) return no("used_up", "That code has been used up.");
  if (c.perPersonLimit !== null && x.user.usesOfThisCode >= c.perPersonLimit) return no("used_by_you", "You've already used that code.");
  if (c.audience === "emails" && !c.emails.some((e) => e.toLowerCase() === x.user.email.toLowerCase())) return no("not_for_you", "That code isn't for this account.");
  if (c.audience === "new_users" && x.user.hasPaidBefore) return no("new_users_only", "That code is only for your first purchase.");

  if (c.kind === "free_interview") {
    if (x.target !== "ai_interviews") return no("wrong_target", "That code is for a free AI mock interview, not this.");
    const f = c.freeInterview;
    if (!f || f.difficulty !== x.difficulty || f.durationMin !== x.durationMin)
      return no("wrong_interview", f ? `That code is for ${f.difficulty} · ${f.durationMin} min interviews. Pick that to use it.` : "That code can't be used here.");
    return { ok: true, discountPaise: x.pricePaise, finalPaise: 0, free: true, label: valueLabel(c) };
  }

  if (!c.targets.includes(x.target)) return no("wrong_target", `That code doesn't work on ${TARGET_IN_TEXT[x.target]}.`);
  if (x.target === "plans") {
    if (c.planIds.length && (!x.planId || !c.planIds.includes(x.planId))) return no("wrong_plan", "That code doesn't work on this plan.");
    if (x.billing && !c.billing.includes(x.billing)) return no("wrong_billing", `That code only works on ${c.billing.join(" or ")} billing.`);
    if (x.paymentType && !c.paymentTypes.includes(x.paymentType)) return no("wrong_payment", `That code doesn't work on a ${PAYMENT_TYPE_LABELS[x.paymentType].toLowerCase()}.`);
    if (c.firstPaymentOnly && x.user.hasPaidPlanBefore) return no("first_payment_only", "That code only works on a first plan payment.");
  }
  if (c.minOrderPaise && x.pricePaise < c.minOrderPaise) return no("below_minimum", `That code needs an order of ${rupeesOf(c.minOrderPaise)} or more.`);

  // A referral code has its own discount for each target (referrals spec F4, F5).
  const t = c.kind === "referral" ? c.referralTerms?.[x.target] : null;
  if (c.kind === "referral" && !t?.on) return no("wrong_target", `That code doesn't work on ${TARGET_IN_TEXT[x.target]}.`);
  const kind = t ? t.discountKind : c.kind;
  const value = t ? t.discountValue : c.value;
  const cap = t ? t.capPaise : c.capPaise;
  let off = kind === "percent" ? Math.round((x.pricePaise * value) / 100) : value;
  if (kind === "percent" && cap) off = Math.min(off, cap);
  off = Math.min(off, x.pricePaise);
  // Settings' ceiling: no code takes off more than this share of the price, or this many rupees.
  // 99%, the start value, means no limit: a fixed amount that would leave under ₹1 is refused below (C7), not trimmed.
  const share = L.maxPercent >= COUPON_LIMITS.percentMax ? Infinity : Math.floor((x.pricePaise * L.maxPercent) / 100);
  const ceiling = Math.min(share, L.maxOffPaise ?? Infinity);
  const limited = off > ceiling;
  if (limited) off = ceiling;
  if (off <= 0) return no("switched_off", "That code can't be used on this order.");
  const final = x.pricePaise - off;
  // A paid order must still be at least ₹1 (C7).
  if (final < MIN_CHARGE_PAISE) return no("below_charge", "That code can't be used on this order.");
  const label = limited ? `${rupeesOf(off)} off` : t ? valueLabel({ kind: t.discountKind, value: t.discountValue, capPaise: t.capPaise, freeInterview: null }) : valueLabel(c);
  return { ok: true, discountPaise: off, finalPaise: final, free: false, label };
}

/**
 * A price after the code, with GST worked out on the discounted amount (C8).
 * The code comes off the price as the buyer sees it: the GST-inclusive price
 * when prices include GST, the price before GST when GST is added on top.
 */
export function applyDiscount(
  q: { base: number; tax: number; total: number; taxRate: number; pricesIncludeTax: boolean },
  offPaise: number,
): { base: number; tax: number; total: number } {
  if (q.taxRate <= 0) {
    const total = Math.max(0, q.total - offPaise);
    return { base: total, tax: 0, total };
  }
  if (q.pricesIncludeTax) {
    const total = Math.max(0, q.total - offPaise);
    const base = Math.round((total * 100) / (100 + q.taxRate));
    return { base, tax: total - base, total };
  }
  const base = Math.max(0, q.base - offPaise);
  const tax = Math.round((base * q.taxRate) / 100);
  return { base, tax, total: base + tax };
}

/** The price shown before a code, which the code comes off (see applyDiscount). */
export const shownPrice = (q: { base: number; total: number; taxRate: number; pricesIncludeTax: boolean }) =>
  q.taxRate <= 0 || q.pricesIncludeTax ? q.total : q.base;

/** One use of a code, as admin Analytics lists it (C33). */
export interface CouponUse {
  id: string;
  at: string;
  couponId: string;
  code: string;
  kind: CouponKind;
  target: CouponTarget;
  audience: Audience;
  user: { name: string; email: string };
  /** Price before the code, what it took off, and what was paid (GST included). */
  pricePaise: number;
  discountPaise: number;
  paidPaise: number;
  status: "used" | "held" | "released";
  mode: "live" | "test";
  invoiceNo: string | null;
  /** Their first payment ever was this one. */
  firstTime: boolean;
}

export interface CouponAttempt {
  at: string;
  code: string;
  accepted: boolean;
  reason: RefusalReason | null;
}

/* ---------------- admin notes: what Settings does to a code ---------------- */

/** Settings' master values as the admin code lists need them (referral commission ceiling included). */
export type AdminCodeLimits = CodeLimits & { maxCommissionPercent: number };

const TARGET_SHORT: Record<CouponTarget, string> = { plans: "plans", ai_interviews: "single interviews", packages: "packages" };

/** A banner over a code list when Settings switches that kind of code off, fully or in places. */
export function codesOffBanner(l: CodeLimits, which: "coupons" | "referrals"): string | null {
  const on = which === "coupons" ? l.couponsOn : l.referralsOn;
  const where = which === "coupons" ? l.couponTargets : l.referralTargets;
  const page = which === "coupons" ? "Settings → Coupons & discounts" : "Settings → Referrals";
  const name = which === "coupons" ? "Coupon codes" : "Referral codes";
  if (!on) return `${name} are turned off in ${page}, so none of these work at checkout.`;
  const off = (["plans", "ai_interviews", "packages"] as const).filter((t) => !where.includes(t));
  if (off.length) return `${name} are turned off for ${off.map((t) => TARGET_SHORT[t]).join(" and ")} in ${page}.`;
  return null;
}

/** A short note on a coupon that Settings cuts down (null = it works as set). */
export function couponSettingsNote(c: Pick<Coupon, "kind" | "value" | "capPaise">, l: CodeLimits): string | null {
  if (c.kind === "free_interview") return l.freeInterviewOn ? null : "Free interview codes are off in Settings";
  return discountNote(c.kind, c.value, c.capPaise, l);
}

function discountNote(kind: string, value: number, capPaise: number | null, l: CodeLimits): string | null {
  if (kind === "percent" && value > l.maxPercent) return `Cut to ${l.maxPercent}% by Settings`;
  if (l.maxOffPaise !== null && ((kind === "amount" && value > l.maxOffPaise) || (kind === "percent" && (capPaise === null || capPaise > l.maxOffPaise))))
    return `At most ${rupeesOf(l.maxOffPaise)} off per order (Settings)`;
  return null;
}

/** The same for one target of a referral code: its discount and its commission. */
export function referralTermsNote(t: { on: boolean; discountKind: string; discountValue: number; capPaise: number | null; commissionPercent: number }, l: AdminCodeLimits): string | null {
  if (!t.on) return null;
  const notes = [discountNote(t.discountKind, t.discountValue, t.capPaise, l), t.commissionPercent > l.maxCommissionPercent ? `Commission cut to ${l.maxCommissionPercent}% by Settings` : null].filter(Boolean);
  return notes.length ? notes.join("; ") : null;
}
