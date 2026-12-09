// Coupons and discounts, build step 1 (docs/coupons/spec.md §4): sample codes,
// uses and typed-code attempts so the screens can be reviewed before any data
// exists. Never shown in production. Generated from a fixed seed, so the
// numbers stay the same between page loads.

import { checkCoupon, normalizeCode, type Audience, type Coupon, type CouponCheck, type CouponContext, type CouponKind, type CouponTarget, type RefusalReason } from "./model";

export const SAMPLE_COUPONS_ON = process.env.NODE_ENV !== "production";

const DAY = 86_400_000;
// d days ago at hour h (UTC); never later than an hour ago.
const ago = (d: number, h = 10) => new Date(Math.min(Date.now() - d * DAY - (Date.now() % DAY) + h * 3_600_000, Date.now() - d * DAY - 3_600_000)).toISOString();
const ahead = (d: number) => new Date(Date.now() + d * DAY).toISOString();

const base = {
  note: "",
  capPaise: null,
  planIds: [] as string[],
  billing: ["monthly", "yearly"] as ("monthly" | "yearly")[],
  paymentTypes: ["new", "renew", "upgrade"] as ("new" | "renew" | "upgrade")[],
  firstPaymentOnly: false,
  freeInterview: null,
  audience: "anyone" as Audience,
  emails: [] as string[],
  totalLimit: null,
  perPersonLimit: 1,
  startsAt: null,
  endsAt: null,
  minOrderPaise: null,
  paused: false,
};

export const SAMPLE_COUPONS: Coupon[] = [
  { ...base, id: "c-launch", code: "LAUNCH20", note: "Launch campaign, LinkedIn posts", kind: "percent", value: 20, capPaise: 20_000, targets: ["plans", "ai_interviews", "packages"], totalLimit: 200, endsAt: ahead(40), createdAt: ago(45), uses: 64, revenuePaise: 2_146_000, discountPaise: 402_500 },
  { ...base, id: "c-yearly", code: "YEARLY500", note: "Push yearly billing", kind: "amount", value: 50_000, targets: ["plans"], billing: ["yearly"], paymentTypes: ["new", "upgrade"], minOrderPaise: 200_000, createdAt: ago(30), uses: 11, revenuePaise: 3_839_000, discountPaise: 550_000 },
  { ...base, id: "c-first", code: "FIRSTJOB", note: "New users, first purchase", kind: "percent", value: 30, targets: ["plans", "packages"], audience: "new_users", firstPaymentOnly: true, createdAt: ago(28), uses: 23, revenuePaise: 612_000, discountPaise: 262_000 },
  { ...base, id: "c-pack", code: "PACK15", note: "Packages promo", kind: "percent", value: 15, targets: ["packages"], startsAt: ahead(3), endsAt: ahead(33), createdAt: ago(2), uses: 0, revenuePaise: 0, discountPaise: 0 },
  { ...base, id: "c-ticket", code: "JT-7QK4M2", note: "Ticket TKT-0012, report never arrived", kind: "free_interview", value: 0, targets: ["ai_interviews"], freeInterview: { difficulty: "Medium", durationMin: 30 }, audience: "emails", emails: ["ravi@example.com"], totalLimit: 1, createdAt: ago(9), uses: 1, revenuePaise: 0, discountPaise: 9_000 },
  { ...base, id: "c-welcome", code: "WELCOMEFREE", note: "Try an interview free", kind: "free_interview", value: 0, targets: ["ai_interviews"], freeInterview: { difficulty: "Easy", durationMin: 15 }, totalLimit: 100, createdAt: ago(1), uses: 0, revenuePaise: 0, discountPaise: 0 },
  { ...base, id: "c-diwali", code: "DIWALI25", note: "Diwali sale", kind: "percent", value: 25, targets: ["plans", "ai_interviews", "packages"], startsAt: ago(60), endsAt: ago(35), createdAt: ago(62), uses: 88, revenuePaise: 2_802_000, discountPaise: 934_000 },
  { ...base, id: "c-paused", code: "COLLEGE10", note: "Campus partners", kind: "percent", value: 10, targets: ["ai_interviews", "packages"], paused: true, perPersonLimit: 3, createdAt: ago(20), uses: 7, revenuePaise: 63_000, discountPaise: 7_000 },
];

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

// A small seeded random number generator, so the sample stays the same.
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648);
}

const NAMES = ["Asha Rao", "Vikram Shah", "Neha Gupta", "Arjun Mehta", "Priya Nair", "Rahul Verma", "Sneha Iyer", "Karan Singh", "Divya Menon", "Rohit Jain", "Meera Pillai", "Aman Khanna"];
const PRICES: Record<CouponTarget, number[]> = { plans: [29_900, 39_900, 299_900, 399_900], ai_interviews: [4_500, 9_000, 12_000, 18_000], packages: [21_500, 48_600, 84_000] };

export const SAMPLE_USES: CouponUse[] = (() => {
  const r = rng(42);
  const used = SAMPLE_COUPONS.filter((c) => c.uses > 0 && c.kind !== "free_interview");
  const out: CouponUse[] = [];
  for (let i = 0; i < 140; i++) {
    const c = used[Math.floor(r() * used.length)];
    const target = c.targets[Math.floor(r() * c.targets.length)];
    const price = PRICES[target][Math.floor(r() * PRICES[target].length)];
    let off = c.kind === "percent" ? Math.round((price * c.value) / 100) : c.value;
    if (c.capPaise) off = Math.min(off, c.capPaise);
    off = Math.min(off, price - 100);
    const name = NAMES[Math.floor(r() * NAMES.length)];
    const roll = r();
    const status = roll < 0.86 ? "used" : roll < 0.93 ? "released" : "held";
    // Only inside the code's own dates (created or started, until it ended).
    const daysAgo = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / DAY));
    const newest = c.endsAt ? daysAgo(c.endsAt) : 0;
    const oldest = Math.min(60, daysAgo(c.startsAt && c.startsAt < c.createdAt ? c.startsAt : c.createdAt));
    const days = newest + Math.floor(r() * Math.max(1, oldest - newest));
    out.push({
      id: `u-${i}`,
      at: ago(days, 7 + Math.floor(r() * 16)),
      couponId: c.id,
      code: c.code,
      kind: c.kind,
      target,
      audience: c.audience,
      user: { name, email: `${name.split(" ")[0].toLowerCase()}@example.com` },
      pricePaise: price,
      discountPaise: off,
      paidPaise: status === "used" ? price - off : 0,
      status,
      mode: r() < 0.08 ? "test" : "live",
      invoiceNo: status === "used" ? `JT/26-27/${String(300 + i).padStart(4, "0")}` : null,
      firstTime: r() < 0.45,
    });
  }
  const ticket = SAMPLE_COUPONS.find((c) => c.kind === "free_interview")!;
  out.push({ id: "u-free", at: ago(8, 15), couponId: ticket.id, code: ticket.code, kind: "free_interview", target: "ai_interviews", audience: "emails", user: { name: "Ravi Kumar", email: "ravi@example.com" }, pricePaise: 9_000, discountPaise: 9_000, paidPaise: 0, status: "used", mode: "live", invoiceNo: null, firstTime: false });
  return out.sort((a, b) => b.at.localeCompare(a.at));
})();

export const SAMPLE_ATTEMPTS: CouponAttempt[] = (() => {
  const r = rng(7);
  const reasons: RefusalReason[] = ["not_found", "not_found", "not_found", "ended", "used_by_you", "below_minimum", "wrong_target", "new_users_only", "first_payment_only", "wrong_plan"];
  const accepted = SAMPLE_USES.map((u) => ({ at: u.at, code: u.code, accepted: true, reason: null }));
  const refused: CouponAttempt[] = Array.from({ length: 70 }, (_, i) => ({
    at: ago(Math.floor(r() * 60), 8 + Math.floor(r() * 14)),
    code: r() < 0.4 ? ["LAUNCH2O", "DIWALI25", "FREEJOB", "PACK50", "LAUNCH20"][i % 5] : SAMPLE_COUPONS[Math.floor(r() * SAMPLE_COUPONS.length)].code,
    accepted: false,
    reason: reasons[Math.floor(r() * reasons.length)],
  }));
  return [...accepted, ...refused].sort((a, b) => b.at.localeCompare(a.at));
})();

/** Build step 1: the checkout code boxes check typed codes against the sample codes. */
const SAMPLE_BUYER = { email: "you@example.com", hasPaidBefore: false, usesOfThisCode: 0 };
export function sampleCheck(code: string, ctx: Omit<CouponContext, "user" | "usesSoFar">): CouponCheck {
  const c = SAMPLE_COUPONS.find((x) => x.code === normalizeCode(code)) ?? null;
  return checkCoupon(c, { ...ctx, user: SAMPLE_BUYER, usesSoFar: c?.uses ?? 0 });
}
