// Coupons and discounts (docs/coupons/spec.md): the shared rules, used by the
// admin screens, the checkout code boxes and, later, the server. Pure functions,
// no I/O. Money is in paise.

import type { Difficulty } from "@/lib/mock-interviews/model";

export type CouponKind = "percent" | "amount" | "free_interview";
export type CouponTarget = "plans" | "ai_interviews" | "packages";
export type PlanPaymentType = "new" | "renew" | "upgrade";
export type BillingPeriod = "monthly" | "yearly";
export type Audience = "anyone" | "emails" | "new_users";
export type CouponStatus = "active" | "scheduled" | "paused" | "ended" | "used_up";

export const KIND_LABELS: Record<CouponKind, string> = { percent: "Percentage off", amount: "Fixed amount off", free_interview: "Free AI interview" };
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
  /^[A-Z0-9-]{3,30}$/.test(normalizeCode(s)) ? null : `Use ${COUPON_LIMITS.codeMin} to ${COUPON_LIMITS.codeMax} letters, digits or hyphens.`;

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

/** Problems that stop a code being saved, in plain words. */
export function couponErrors(c: Omit<Coupon, "id" | "createdAt" | "uses" | "revenuePaise" | "discountPaise" | "paused">): string[] {
  const out: string[] = [];
  const codeProblem = codeError(c.code);
  if (codeProblem) out.push(`Code: ${codeProblem}`);
  if (c.note.length > COUPON_LIMITS.noteMax) out.push(`Keep the note under ${COUPON_LIMITS.noteMax} characters.`);
  if (c.kind === "percent" && !(Number.isInteger(c.value) && c.value >= 1 && c.value <= COUPON_LIMITS.percentMax)) out.push(`A percentage must be 1 to ${COUPON_LIMITS.percentMax}. For something free, use a free AI interview code.`);
  if (c.kind === "amount" && !(Number.isInteger(c.value) && c.value >= 100)) out.push("A fixed amount must be at least ₹1.");
  if (c.kind === "free_interview" && !c.freeInterview) out.push("Pick the level and length of the free interview.");
  if (c.kind !== "free_interview" && c.targets.length === 0) out.push("Pick at least one thing the code works on.");
  if (c.kind !== "free_interview" && c.targets.includes("plans") && (c.billing.length === 0 || c.paymentTypes.length === 0)) out.push("For plans, pick at least one billing period and one kind of payment.");
  if (c.audience === "emails" && c.emails.length === 0) out.push("Add the emails of the people who can use it.");
  if (c.audience === "emails" && c.emails.some((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))) out.push("One of the emails doesn't look right.");
  if (c.totalLimit !== null && !(Number.isInteger(c.totalLimit) && c.totalLimit >= 1)) out.push("Total uses must be 1 or more, or empty for no limit.");
  if (c.perPersonLimit !== null && !(Number.isInteger(c.perPersonLimit) && c.perPersonLimit >= 1)) out.push("Uses per person must be 1 or more, or empty for no limit.");
  if (c.startsAt && c.endsAt && c.startsAt >= c.endsAt) out.push("The end date must be after the start date.");
  if (c.minOrderPaise !== null && !(c.minOrderPaise >= 100)) out.push("A minimum order must be at least ₹1, or empty.");
  return [...new Set(out)];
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
  user: { email: string; hasPaidBefore: boolean; usesOfThisCode: number };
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
  | "below_charge";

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
};

export type CouponCheck =
  | { ok: true; discountPaise: number; finalPaise: number; free: boolean; label: string }
  | { ok: false; reason: RefusalReason; message: string };

const no = (reason: RefusalReason, message: string): CouponCheck => ({ ok: false, reason, message });

/** Does this code work here, and what does it take off? (C1–C20) */
export function checkCoupon(c: Coupon | null, x: CouponContext): CouponCheck {
  const now = x.now ?? Date.now();
  if (!c) return no("not_found", "That code doesn't exist. Check the spelling.");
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
    if (c.firstPaymentOnly && x.user.hasPaidBefore) return no("first_payment_only", "That code only works on a first plan payment.");
  }
  if (c.minOrderPaise && x.pricePaise < c.minOrderPaise) return no("below_minimum", `That code needs an order of ${rupeesOf(c.minOrderPaise)} or more.`);

  let off = c.kind === "percent" ? Math.round((x.pricePaise * c.value) / 100) : c.value;
  if (c.kind === "percent" && c.capPaise) off = Math.min(off, c.capPaise);
  off = Math.min(off, x.pricePaise);
  const final = x.pricePaise - off;
  // A paid order must still be at least ₹1 (C7).
  if (final < MIN_CHARGE_PAISE) return no("below_charge", "That code can't be used on this order.");
  return { ok: true, discountPaise: off, finalPaise: final, free: false, label: valueLabel(c) };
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
