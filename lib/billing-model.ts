// Billing — shared types and the price/term maths for plan purchases.
// Pure and client-safe: the checkout summary shows exactly what the server will
// charge, because both call quote(). Spec: memory payments-plan.
//
// Prices on plans are whole currency units (₹499); everything charged is in
// paise (the smallest unit Razorpay takes). Tax follows admin Billing:
// GST registered = No → no GST at all; Yes → GST at the set rate, either on
// top of the plan price or already inside it ("prices include tax"). Until
// Billing is complete, online payment stays off (memory invoice-requirements).

import type { PublicPlan } from "@/lib/pricing";

export type BillingPeriod = "monthly" | "yearly";

export const PERIOD_LABELS: Record<BillingPeriod, string> = { monthly: "Monthly", yearly: "Yearly" };

/** A plan a user can buy (the public plan fields + its id). */
export type OfferPlan = PublicPlan;

export interface TaxSettings {
  /** Billing "GST registered". Only a registered seller charges GST. */
  gstRegistered: boolean;
  /** Percent, e.g. 18. */
  taxRate: number;
  pricesIncludeTax: boolean;
}

/** The GST rate actually charged (0 when not registered). */
export function effectiveTaxRate(tax: TaxSettings): number {
  return tax.gstRegistered ? tax.taxRate : 0;
}

/** Admin Settings → Billing: the seller and tax details. gstRegistered null =
 *  not chosen yet. */
export interface BillingProfile {
  gstRegistered: boolean | null;
  companyName: string;
  companyAddress: string;
  /** Not registered: the seller's PAN. */
  pan: string;
  /** Registered: GSTIN, rate, prices-include-tax and SAC code. */
  gstin: string;
  taxRate: number;
  pricesIncludeTax: boolean;
  sacCode: string;
  invoicePrefix: string;
  /** GST state code of the business (lib/india-states), e.g. "06". */
  businessState: string;
  /** Terms printed under each kind of sale's invoices; null = the defaults. */
  invoiceTerms: { plan: string[]; ai_interview: string[]; package?: string[] } | null;
}

const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** A GSTIN: 2-digit state code, PAN, entity number, "Z", and a check character
 *  (official mod-36 checksum), e.g. 27AAPFU0939F1ZV. */
export function isValidGstin(raw: string): boolean {
  const g = raw.trim().toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = GSTIN_CHARS.indexOf(g[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36] === g[14];
}

/** A PAN: five letters, four digits, one letter (e.g. ABCDE1234F). */
export function isValidPan(raw: string): boolean {
  return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(raw.trim().toUpperCase());
}

/** A services SAC code: six digits starting 99. */
export function isValidSac(raw: string): boolean {
  return /^99[0-9]{4}$/.test(raw.trim());
}

/** What Billing still needs before online payment can run (empty = ready). */
export function billingMissing(b: BillingProfile): string[] {
  if (b.gstRegistered === null) return ["whether you're GST registered"];
  const out: string[] = [];
  if (!b.companyName.trim()) out.push("the business name");
  if (!b.companyAddress.trim()) out.push("the business address");
  // The state goes on every invoice and decides CGST + SGST or IGST.
  if (!/^[0-9]{2}$/.test(b.businessState)) out.push("the business state");
  if (b.gstRegistered) {
    if (!isValidGstin(b.gstin)) out.push(b.gstin.trim() ? "a valid GSTIN" : "the GSTIN");
    if (!(b.taxRate > 0 && b.taxRate <= 100)) out.push("a GST rate above 0");
    if (!isValidSac(b.sacCode)) out.push(b.sacCode.trim() ? "a valid SAC code" : "the SAC code");
  } else if (!isValidPan(b.pan)) {
    out.push(b.pan.trim() ? "a valid PAN" : "the PAN");
  }
  if (!b.invoicePrefix.trim()) out.push("the invoice number prefix");
  return out;
}

export function billingReady(b: BillingProfile): boolean {
  return billingMissing(b).length === 0;
}

/** The seller and tax details copied onto a payment when it's made, so later
 *  Billing changes never alter an existing payment or its invoice. */
export interface BillingSnapshot {
  gstRegistered: boolean;
  companyName: string;
  companyAddress: string;
  pan: string | null;
  gstin: string | null;
  sacCode: string | null;
  taxRate: number;
  pricesIncludeTax: boolean;
  invoicePrefix: string;
  /** Missing on orders from before invoices (November 2026). */
  businessState?: string;
}

export function billingSnapshot(b: BillingProfile): BillingSnapshot {
  const reg = !!b.gstRegistered;
  return {
    gstRegistered: reg,
    companyName: b.companyName.trim(),
    companyAddress: b.companyAddress.trim(),
    pan: reg ? null : b.pan.trim().toUpperCase(),
    gstin: reg ? b.gstin.trim().toUpperCase() : null,
    sacCode: reg ? b.sacCode.trim() : null,
    taxRate: reg ? b.taxRate : 0,
    pricesIncludeTax: reg && b.pricesIncludeTax,
    invoicePrefix: b.invoicePrefix.trim(),
    businessState: b.businessState,
  };
}

/** The user's plan as checkout needs it. */
export interface CurrentPlanInfo {
  planId: string | null;
  name: string;
  isFree: boolean;
  monthlyPrice: number;
  yearlyPrice: number;
  /** ISO, or null when the plan never expires. */
  expiresAt: string | null;
  /** The paid orders behind the plan's days, for the switch credit (paidTermValue). */
  paidTerms: PaidTerm[];
}

/** One paid order for a plan: the days it covers and what was paid for them. */
export interface PaidTerm {
  /** ISO: the order's term, credit days carried in included. */
  startsAt: string;
  endsAt: string;
  /** Paid before GST, after any discount code, in paise. */
  paidPaise: number;
  period: BillingPeriod;
}

/** A user's paid plan order, any plan, as currentStretch needs it. */
export interface PaidPlanOrder extends PaidTerm {
  /** Null when the plan was deleted since. */
  planId: string | null;
  /** ISO. */
  paidAt: string;
}

/**
 * The paid terms that still count for `planId` (security pentest round 2, R2-L9):
 * only its orders since the user last switched into it, that is, paid at or after
 * the latest paid order for a different plan. An older order's days were carried
 * out of the plan at that switch, so they never count again.
 */
export function currentStretch(orders: PaidPlanOrder[], planId: string): PaidTerm[] {
  const switchedIn = orders.reduce((t, o) => (o.planId !== planId ? Math.max(t, new Date(o.paidAt).getTime()) : t), -Infinity);
  return orders
    .filter((o) => o.planId === planId && new Date(o.paidAt).getTime() >= switchedIn)
    .map(({ startsAt, endsAt, paidPaise, period }) => ({ startsAt, endsAt, paidPaise, period }));
}

/**
 * The paid terms that still count for `planId`, from when the account moved onto it
 * (R2-L11). `planSince` is stamped at every plan change, including an admin's (which
 * makes no order) and a payment's (its own paid time, so the order that made the
 * switch always counts, even when two payments land in the same instant). Null for
 * an account that hasn't changed plan since this existed: currentStretch infers it.
 */
export function stretchSince(orders: PaidPlanOrder[], planId: string, planSince: string | null): PaidTerm[] {
  if (!planSince) return currentStretch(orders, planId);
  const since = new Date(planSince).getTime();
  return orders
    .filter((o) => o.planId === planId && new Date(o.paidAt).getTime() >= since)
    .map(({ startsAt, endsAt, paidPaise, period }) => ({ startsAt, endsAt, paidPaise, period }));
}

/** Days a period is worth when converting unused time into credit. */
const VALUE_DAYS: Record<BillingPeriod, number> = { monthly: 30, yearly: 365 };
const DAY_MS = 86_400_000;

/**
 * What the days left on a plan are worth, in paise before GST (security pentest
 * round 2, R2-L7). Each day is worth what was paid for it: its order's amount
 * before GST and after any code, divided by the days that order bought (30 or
 * 365), credit days carried in with it at the same rate. A day two orders cover
 * counts once, at the lower value. A day no paid order covers (given or extended
 * by an admin, a free trial) is worth nothing.
 */
export function paidTermValue(terms: PaidTerm[], now: Date, expiresAt: Date): number {
  const from = now.getTime();
  const to = expiresAt.getTime();
  if (to <= from) return 0;
  const parts = terms
    .map((t) => ({ s: Math.max(from, new Date(t.startsAt).getTime()), e: Math.min(to, new Date(t.endsAt).getTime()), daily: t.paidPaise / VALUE_DAYS[t.period] }))
    .filter((t) => t.e > t.s && t.daily > 0);
  const cuts = [...new Set(parts.flatMap((t) => [t.s, t.e]))].sort((a, b) => a - b);
  let value = 0;
  for (let i = 0; i < cuts.length - 1; i++) {
    const covering = parts.filter((t) => t.s <= cuts[i] && t.e >= cuts[i + 1]);
    if (covering.length) value += ((cuts[i + 1] - cuts[i]) / DAY_MS) * Math.min(...covering.map((t) => t.daily));
  }
  return value;
}

export function priceFor(plan: Pick<OfferPlan, "monthlyPrice" | "yearlyPrice">, period: BillingPeriod): number {
  return period === "monthly" ? plan.monthlyPrice : plan.yearlyPrice;
}

/** Periods this plan can be bought for (a 0 price disables that period). */
export function periodsFor(plan: Pick<OfferPlan, "monthlyPrice" | "yearlyPrice">): BillingPeriod[] {
  return (["monthly", "yearly"] as const).filter((p) => priceFor(plan, p) > 0);
}

/** One calendar month or year after `from`. */
export function addPeriod(from: Date, period: BillingPeriod): Date {
  const d = new Date(from);
  if (period === "monthly") d.setMonth(d.getMonth() + 1);
  else d.setFullYear(d.getFullYear() + 1);
  return d;
}

/** Split a whole-unit price into base + GST + total, in paise. With GST off
 *  the plan price is simply the total. */
export function taxSplit(price: number, tax: TaxSettings): { base: number; tax: number; total: number } {
  const units = Math.round(price * 100);
  const rate = effectiveTaxRate(tax);
  if (rate <= 0) return { base: units, tax: 0, total: units };
  if (tax.pricesIncludeTax) {
    const base = Math.round((units * 100) / (100 + rate));
    return { base, tax: units - base, total: units };
  }
  const gst = Math.round((units * rate) / 100);
  return { base: units, tax: gst, total: units + gst };
}

export type QuoteKind = "renew" | "upgrade" | "new";

export interface Quote {
  planId: string;
  planName: string;
  period: BillingPeriod;
  kind: QuoteKind;
  currency: string;
  /** Paise. */
  base: number;
  tax: number;
  total: number;
  taxRate: number;
  pricesIncludeTax: boolean;
  /** Extra days from the unused value of the current paid plan (upgrades). */
  creditDays: number;
  /** ISO dates of the new term. */
  startsAt: string;
  expiresAt: string;
}

/**
 * What buying `plan` for `period` costs and the access it gives:
 * - renew (same plan): the new term starts when the current one ends, so time
 *   stacks;
 * - upgrade (another plan while a paid one is running): starts now, and the
 *   unused value of the current plan becomes extra days on the new one, pro rata
 *   on price (free-trial days carry no value);
 * - new (expired, or coming from free): starts now.
 */
export function quote(args: {
  plan: OfferPlan;
  period: BillingPeriod;
  current: CurrentPlanInfo | null;
  tax: TaxSettings;
  now?: Date;
}): Quote {
  const { plan, period, current, tax } = args;
  const now = args.now ?? new Date();
  const curExpiry = current?.expiresAt ? new Date(current.expiresAt) : null;
  const running = !!curExpiry && curExpiry.getTime() > now.getTime();

  let kind: QuoteKind = "new";
  if (current?.planId === plan.id && running) kind = "renew";
  else if (running && current && !current.isFree) kind = "upgrade";

  let startsAt = now;
  let creditDays = 0;
  if (kind === "renew" && curExpiry) startsAt = curExpiry;
  if (kind === "upgrade" && current && curExpiry) {
    // What's left is worth what was paid for it, in days of the new plan at its price before GST (paidTermValue).
    const left = paidTermValue(current.paidTerms, now, curExpiry);
    const newDaily = taxSplit(priceFor(plan, period), tax).base / VALUE_DAYS[period];
    if (left > 0 && newDaily > 0) creditDays = Math.floor(left / newDaily + 1e-9);
  }

  const end = addPeriod(startsAt, period);
  end.setTime(end.getTime() + creditDays * DAY_MS);
  const split = taxSplit(priceFor(plan, period), tax);

  return {
    planId: plan.id,
    planName: plan.name,
    period,
    kind,
    currency: plan.currency,
    ...split,
    taxRate: effectiveTaxRate(tax),
    pricesIncludeTax: tax.gstRegistered && tax.pricesIncludeTax,
    creditDays,
    startsAt: startsAt.toISOString(),
    expiresAt: end.toISOString(),
  };
}

/** "₹1,180.00" from paise. */
export function formatPaise(paise: number, currency: string): string {
  const sym = currency === "USD" ? "$" : "₹";
  return `${sym}${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "₹499" from whole units. */
export function formatPrice(units: number, currency: string): string {
  const sym = currency === "USD" ? "$" : "₹";
  return `${sym}${units.toLocaleString("en-IN")}`;
}

/** Order states (payment_orders.status). */
export type OrderStatus = "created" | "paid" | "failed" | "cancelled";

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  created: "Pending",
  paid: "Paid",
  failed: "Failed",
  cancelled: "Cancelled",
};

/** A row in admin Orders & Payments. */
export interface AdminOrderRow {
  id: string;
  createdAt: string;
  paidAt: string | null;
  user: { name: string; email: string } | null;
  /** The account was deleted since (name/email are the order's snapshot). */
  userDeleted?: boolean;
  /** When this order's user first paid for anything (all time), for the first-time vs
   *  returning payers chart. null for a deleted account or a user who never paid. */
  userFirstPaidAt?: string | null;
  planName: string;
  /** null for an AI interview or AI interview package order. */
  period: BillingPeriod | null;
  kind: QuoteKind | "ai_interview" | "ai_interview_package";
  /** Paise: price before GST, GST, and what was charged. */
  base: number;
  tax: number;
  total: number;
  taxRate: number;
  currency: string;
  /** The term this order buys (ISO); applied once paid. */
  startsAt: string;
  expiresAt: string;
  /** Extra days credited for the unused value of the previous plan. */
  creditDays: number;
  gateway: string;
  mode: "test" | "live";
  status: OrderStatus;
  /** How the user paid (from the gateway): UPI, Card, Netbanking, Wallet… */
  method: string | null;
  /** Internal reference sent to the gateway (prefix + order number); not shown to users. */
  receipt: string;
  /** Our order number, as shown on invoices and in Orders & payments. */
  orderNumber: number;
  /** The order's invoice number, paid orders only (invoices spec I5; phase 1: the backfill's preview). */
  invoiceNumber?: string | null;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  failureReason: string | null;
  /** Refunded in Razorpay so far, in paise (0 = none), and when last. */
  refundedPaise: number;
  refundedAt: string | null;
  /** A discount code on the order: code, the price shown before it and what it took off (coupons spec C29). */
  coupon?: { code: string; beforePaise: number; offPaise: number } | null;
}

/** Payment gateways the app knows; more are added as modules. */
export type GatewayId = "razorpay";

export const GATEWAY_LABELS: Record<GatewayId, string> = { razorpay: "Razorpay" };

/** Admin view of one gateway (secrets never leave the server; only "is set"). */
export interface GatewaySettings {
  id: GatewayId;
  enabled: boolean;
  mode: "test" | "live";
  keyId: string;
  hasKeySecret: boolean;
  hasWebhookSecret: boolean;
  /** Last "Test connection" result. */
  lastTestOk: boolean | null;
  lastTestAt: string | null;
}
