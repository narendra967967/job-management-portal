// Referrals (docs/referrals/spec.md): partners, their codes, sales, commission
// and payouts. Pure and client-safe, shared by the admin screens, the partner
// dashboard and, later, the server. Money is in paise.

import { codeError, normalizeCode, type BillingPeriod, type CouponTarget, type PlanPaymentType } from "@/lib/coupons/model";

export type PartnerStatus = "active" | "paused" | "ended";
export type Target = CouponTarget;
/** "test": paid in the payment gateway's test mode. Shown, but never money owed (F15). */
export type CommissionStatus = "pending" | "available" | "paid" | "reversed" | "test";
export type PayoutMethod = "bank" | "upi" | "other";

export const TARGETS: Target[] = ["plans", "packages", "ai_interviews"];
export const TARGET_LABELS: Record<Target, string> = { plans: "Plans", packages: "AI interview packages", ai_interviews: "Single AI interviews" };
export const PARTNER_STATUS_LABELS: Record<PartnerStatus, string> = { active: "Active", paused: "Paused", ended: "Ended" };
export const COMMISSION_STATUS_LABELS: Record<CommissionStatus, string> = { pending: "Pending", available: "Available", paid: "Paid", reversed: "Reversed", test: "Test payment" };
export const PAYOUT_METHOD_LABELS: Record<PayoutMethod, string> = { bank: "Bank transfer", upi: "UPI", other: "Other" };

export const REFERRAL_LIMITS = {
  nameMax: 80,
  noteMax: 300,
  typeOtherMax: 40,
  linksMax: 5,
  holdMin: 0,
  holdMax: 90,
  commissionMax: 50,
  referenceMax: 60,
  reasonMin: 10,
  linkDaysMin: 7,
  linkDaysMax: 730,
} as const;

/** What a partner does, shown on their profile. "other" asks for their own words. */
export const PARTNER_TYPES = ["influencer", "teacher", "coach", "college", "recruiter", "community", "writer", "student", "agency", "other"] as const;
export type PartnerType = (typeof PARTNER_TYPES)[number];
export const PARTNER_TYPE_LABELS: Record<PartnerType, string> = {
  influencer: "Influencer or creator",
  teacher: "Teacher or trainer",
  coach: "Career coach",
  college: "College or placement cell",
  recruiter: "Recruiter or HR",
  community: "Community or group admin",
  writer: "Blogger or writer",
  student: "Student ambassador",
  agency: "Agency or company",
  other: "Other",
};

/** "Career coach", or what admin typed for Other; "" when it isn't set. */
export const partnerTypeLabel = (p: Pick<Partner, "type" | "typeOther">) => (p.type === "" ? "" : p.type === "other" ? p.typeOther : PARTNER_TYPE_LABELS[p.type]);

export interface Partner {
  id: string;
  name: string;
  /** "" = added before types existed; the form asks for it on the next edit. */
  type: PartnerType | "";
  typeOther: string;
  /** The photo's address, or null. */
  photo: string | null;
  email: string;
  phone: string;
  /** Where they promote (Instagram, YouTube, a blog…). */
  links: string[];
  note: string;
  status: PartnerStatus;
  /** Days a commission stays Pending before it's Available (F13). */
  holdDays: number;
  /** The private dashboard link (F21): on or off, and when it stops working. */
  linkActive: boolean;
  linkExpiresAt: string | null;
  /** Sign-in at /influencer (F22). */
  invitedAt: string | null;
  lastSignInAt: string | null;
  createdAt: string;
}

/** One target's terms on a referral code (F4, F5). */
export interface TargetTerms {
  on: boolean;
  discountKind: "percent" | "amount";
  /** percent: 1–99; amount: paise. */
  discountValue: number;
  /** percent only: the most it takes off. */
  capPaise: number | null;
  /** % of what the buyer paid after the discount, before GST (F10). */
  commissionPercent: number;
}

export interface ReferralCode {
  id: string;
  partnerId: string;
  code: string;
  note: string;
  terms: Record<Target, TargetTerms>;
  /** Plans only (F6): which plans (empty = any), billing, payments, first plan payment only. */
  planIds: string[];
  billing: BillingPeriod[];
  paymentTypes: PlanPaymentType[];
  firstPaymentOnly: boolean;
  audience: "anyone" | "new_users";
  totalLimit: number | null;
  perPersonLimit: number | null;
  startsAt: string | null;
  endsAt: string | null;
  minOrderPaise: number | null;
  paused: boolean;
  createdAt: string;
}

/** One sale made with a referral code, with its commission (F24). */
export interface Sale {
  id: string;
  at: string;
  partnerId: string;
  codeId: string;
  code: string;
  target: Target;
  /** "Pro plan, yearly", "Job switch pack", "Medium · 30 min". */
  item: string;
  /** First name + last initial (F25). */
  buyer: string;
  /** Admin only: the full name and email. Never sent to the partner's screens. */
  buyerFull?: { name: string; email: string };
  /** GST included, as the buyer saw: the price before the code, what it took off, what was paid. */
  priceBeforePaise: number;
  discountPaise: number;
  paidPaise: number;
  /** What was paid before GST: the commission's base (F10). */
  taxablePaise: number;
  commissionPercent: number;
  commissionPaise: number;
  status: CommissionStatus;
  /** When a pending commission becomes available. */
  availableOn: string;
  reversedReason?: string | null;
}

/** Transfer proof on a payout: the same limit in the dialog, the action and the database. */
export const PROOF_MAX_BYTES = 1024 * 1024;
export const PROOF_MAX_LABEL = "1 MB";

export interface Payout {
  id: string;
  /** Admin only: a transfer proof is attached. Left out of what partners get. */
  hasProof?: boolean;
  partnerId: string;
  amountPaise: number;
  paidOn: string;
  method: PayoutMethod;
  reference: string;
  note: string;
}

export interface Balances {
  sales: number;
  revenuePaise: number;
  earnedPaise: number;
  pendingPaise: number;
  availablePaise: number;
  paidPaise: number;
}

/** F10: commission on the taxable value, rounded down to the paisa. */
export const commissionFor = (taxablePaise: number, percent: number) => Math.floor((taxablePaise * percent) / 100);

/** F25: "Priya Sharma" → "Priya S." */
export function shortName(full: string): string {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "A buyer";
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

/**
 * Payouts pay the oldest available commission first, so each sale can say
 * whether its commission has been paid (F24). Reversed and pending stay as they are.
 */
export function allocatePayouts(sales: Sale[], payouts: Payout[], now = Date.now()): Sale[] {
  let left = payouts.reduce((n, p) => n + p.amountPaise, 0);
  const byAge = [...sales].sort((a, b) => a.at.localeCompare(b.at));
  const status = new Map<string, CommissionStatus>();
  for (const s of byAge) {
    if (s.status === "reversed" || s.status === "test") status.set(s.id, s.status);
    else if (new Date(s.availableOn).getTime() > now) status.set(s.id, "pending");
    else if (left >= s.commissionPaise) {
      left -= s.commissionPaise;
      status.set(s.id, "paid");
    } else status.set(s.id, "available");
  }
  return sales.map((s) => ({ ...s, status: status.get(s.id) ?? s.status }));
}

/** A sale that counts as money: not reversed, not a test payment. */
export const earns = (s: Pick<Sale, "status">) => s.status !== "reversed" && s.status !== "test";

export function balances(sales: Sale[], payouts: Payout[], now = Date.now()): Balances {
  const live = sales.filter(earns);
  const earned = live.reduce((n, s) => n + s.commissionPaise, 0);
  const pending = live.filter((s) => new Date(s.availableOn).getTime() > now).reduce((n, s) => n + s.commissionPaise, 0);
  const paid = payouts.reduce((n, p) => n + p.amountPaise, 0);
  return {
    sales: live.length,
    revenuePaise: live.reduce((n, s) => n + s.paidPaise, 0),
    earnedPaise: earned,
    pendingPaise: pending,
    availablePaise: Math.max(0, earned - pending - paid),
    paidPaise: paid,
  };
}

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** "20% off (up to ₹200), 10% commission". */
export function termsLabel(t: TargetTerms): string {
  if (!t.on) return "Off";
  const off = t.discountKind === "amount" ? `${rupees(t.discountValue)} off` : `${t.discountValue}% off${t.capPaise ? ` (up to ${rupees(t.capPaise)})` : ""}`;
  return `${off}, ${t.commissionPercent}% commission`;
}

export const defaultTerms = (): Record<Target, TargetTerms> => ({
  plans: { on: true, discountKind: "percent", discountValue: 10, capPaise: null, commissionPercent: 10 },
  packages: { on: true, discountKind: "percent", discountValue: 10, capPaise: null, commissionPercent: 10 },
  ai_interviews: { on: true, discountKind: "percent", discountValue: 10, capPaise: null, commissionPercent: 10 },
});

export type PartnerField = "type" | "typeOther" | "name" | "email" | "phone" | "links" | "note" | "holdDays";

export function partnerErrors(p: Pick<Partner, "type" | "typeOther" | "name" | "email" | "phone" | "links" | "note" | "holdDays">, opts: { existingEmails?: string[] } = {}): Partial<Record<PartnerField, string>> {
  const e: Partial<Record<PartnerField, string>> = {};
  if (p.name.trim().length < 2) e.name = "Enter their name.";
  else if (p.name.length > REFERRAL_LIMITS.nameMax) e.name = `Keep it under ${REFERRAL_LIMITS.nameMax} characters.`;
  if (!p.type) e.type = "Pick what they do.";
  if (p.type === "other" && p.typeOther.trim().length < 2) e.typeOther = "Say what they do.";
  else if (p.typeOther.length > REFERRAL_LIMITS.typeOtherMax) e.typeOther = `Keep it under ${REFERRAL_LIMITS.typeOtherMax} characters.`;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) e.email = "Enter a valid email. It's their sign-in and where statements go.";
  else if (opts.existingEmails?.some((x) => x.toLowerCase() === p.email.trim().toLowerCase())) e.email = "Another partner already uses this email.";
  if (p.phone && !/^\d{10}$/.test(p.phone.replace(/\D/g, "").slice(-10)) ) e.phone = "Enter a 10-digit mobile number, or leave it empty.";
  if (p.links.length > REFERRAL_LIMITS.linksMax) e.links = `Up to ${REFERRAL_LIMITS.linksMax} links.`;
  else if (p.links.some((l) => !/^https?:\/\/\S+\.\S+/.test(l))) e.links = "Each link must start with https://";
  if (p.note.length > REFERRAL_LIMITS.noteMax) e.note = `Keep it under ${REFERRAL_LIMITS.noteMax} characters.`;
  if (!Number.isInteger(p.holdDays) || p.holdDays < REFERRAL_LIMITS.holdMin || p.holdDays > REFERRAL_LIMITS.holdMax) e.holdDays = `Use ${REFERRAL_LIMITS.holdMin} to ${REFERRAL_LIMITS.holdMax} days.`;
  return e;
}

export type ReferralCodeField = "code" | "note" | "targets" | `${Target}.discount` | `${Target}.cap` | `${Target}.commission` | "billing" | "paymentTypes" | "firstPaymentOnly" | "totalLimit" | "perPersonLimit" | "minOrder" | "starts" | "ends";

const okCount = (n: number | null) => n === null || (Number.isInteger(n) && n >= 1 && n <= 1_000_000);

/** Problems that stop a referral code being saved, per field (the server runs the same). */
export function referralCodeErrors(
  c: Omit<ReferralCode, "id" | "createdAt" | "paused" | "partnerId">,
  opts: { existingCodes?: string[]; now?: number; saved?: { startsAt: string | null; endsAt: string | null } } = {},
): Partial<Record<ReferralCodeField, string>> {
  const e: Partial<Record<ReferralCodeField, string>> = {};
  const code = normalizeCode(c.code);
  if (!code) e.code = "Enter a code.";
  else if (codeError(code)) e.code = codeError(code)!;
  else if (opts.existingCodes?.some((x) => normalizeCode(x) === code)) e.code = "A coupon or referral code already uses this name.";
  if (c.note.length > REFERRAL_LIMITS.noteMax) e.note = `Keep it under ${REFERRAL_LIMITS.noteMax} characters.`;
  const on = TARGETS.filter((t) => c.terms[t].on);
  if (on.length === 0) e.targets = "Switch on at least one of the three.";
  for (const t of on) {
    const x = c.terms[t];
    if (x.discountKind === "percent" && !(Number.isInteger(x.discountValue) && x.discountValue >= 1 && x.discountValue <= 99)) e[`${t}.discount`] = "A whole number from 1 to 99.";
    if (x.discountKind === "amount" && !(x.discountValue >= 100 && x.discountValue <= 10_000_000)) e[`${t}.discount`] = "₹1 to ₹1,00,000.";
    if (x.discountKind === "percent" && x.capPaise !== null && !(x.capPaise >= 100 && x.capPaise <= 10_000_000)) e[`${t}.cap`] = "₹1 to ₹1,00,000, or leave it empty.";
    if (!(x.commissionPercent >= 0 && x.commissionPercent <= REFERRAL_LIMITS.commissionMax && Math.round(x.commissionPercent * 10) === x.commissionPercent * 10))
      e[`${t}.commission`] = `0 to ${REFERRAL_LIMITS.commissionMax}, up to one decimal.`;
  }
  if (c.terms.plans.on) {
    if (c.billing.length === 0) e.billing = "Pick monthly, yearly or both.";
    if (c.paymentTypes.length === 0) e.paymentTypes = "Pick at least one kind of payment.";
    else if (c.firstPaymentOnly && !c.paymentTypes.includes("new")) e.firstPaymentOnly = "A first payment is always a new plan. Tick New plan, or untick this.";
  }
  if (!okCount(c.totalLimit)) e.totalLimit = "Use a whole number, 1 or more, or leave it empty.";
  if (!okCount(c.perPersonLimit)) e.perPersonLimit = "Use a whole number, 1 or more, or leave it empty.";
  else if (c.perPersonLimit !== null && c.totalLimit !== null && okCount(c.totalLimit) && c.perPersonLimit > c.totalLimit) e.perPersonLimit = "Can't be more than total uses.";
  if (c.minOrderPaise !== null && !(c.minOrderPaise >= 100 && c.minOrderPaise <= 10_000_000)) e.minOrder = "Use ₹1 to ₹1,00,000, or leave it empty.";
  const day = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const today = day(new Date(opts.now ?? Date.now()).toISOString());
  const changed = (iso: string, was: string | null | undefined) => !was || day(iso) !== day(was);
  if (c.startsAt && day(c.startsAt) < today && changed(c.startsAt, opts.saved?.startsAt)) e.starts = "Pick today or a later date, or leave it empty to start right away.";
  if (c.startsAt && c.endsAt && c.endsAt <= c.startsAt) e.ends = "Must be on or after the start date.";
  else if (c.endsAt && day(c.endsAt) < today && changed(c.endsAt, opts.saved?.endsAt)) e.ends = "Pick today or a later date.";
  return e;
}

/** What a partner sees of their sales: no buyer contact details (F24). */
export const forPartner = (sales: Sale[]): Sale[] =>
  sales.map((s) => {
    const { buyerFull, ...rest } = s;
    void buyerFull;
    return rest;
  });

/** Settings → Referrals (referral_config): F30 plus the master values (docs/settings-coupons-referrals.md). */
export interface ReferralConfig {
  defaultHoldDays: number;
  linkLifetimeDays: number;
  programEnabled: boolean;
  targets: Target[];
  /** Percent; one decimal allowed. */
  maxCommissionPercent: number;
  minPayoutPaise: number;
  signInEnabled: boolean;
  linksEnabled: boolean;
  inviteHours: number;
  statementsEnabled: boolean;
  statementDay: number;
}

export const DEFAULT_REFERRAL_CONFIG: ReferralConfig = {
  defaultHoldDays: 7,
  linkLifetimeDays: 180,
  programEnabled: true,
  targets: ["plans", "ai_interviews", "packages"],
  maxCommissionPercent: 50,
  minPayoutPaise: 0,
  signInEnabled: true,
  linksEnabled: true,
  inviteHours: 24,
  statementsEnabled: true,
  statementDay: 1,
};

/** The allowed ranges (the database checks the same). */
export const REFERRAL_CONFIG_RANGES = {
  inviteHours: [1, 168],
  statementDay: [1, 28],
  minPayoutPaise: [0, 10_000_000],
} as const;
