// What a discount or referral code does to the profit of an AI interview or a
// package, so admin is warned before selling at a loss. Pure functions, client-safe.
// Money is in paise.

import { MIN_CHARGE_PAISE, type Coupon, type CouponTarget, type ReferralTerms } from "./model";

/** Something on sale: what it costs buyers, and the most it can cost us. */
export interface Offer {
  target: Extract<CouponTarget, "ai_interviews" | "packages">;
  label: string;
  pricePaise: number;
  /** Every interview at its full length, the voice and its GST included. */
  costPaise: number;
}
export interface Offers {
  offers: Offer[];
  gatewayFeePercent: number;
}

/** One code's terms on one kind of sale. */
export interface CodeTerms {
  code: string;
  target: CouponTarget;
  discountKind: "percent" | "amount";
  discountValue: number;
  capPaise: number | null;
  commissionPercent: number;
  minOrderPaise: number | null;
}

type CodeLike = Pick<Coupon, "code" | "kind" | "value" | "capPaise" | "targets" | "minOrderPaise"> & { referralTerms?: Record<CouponTarget, ReferralTerms> | null };

/** A code as the terms it has on each thing it works on. Free interview codes have none. */
export function termsOfCode(c: CodeLike): CodeTerms[] {
  if (c.kind === "referral")
    return (Object.entries(c.referralTerms ?? {}) as [CouponTarget, ReferralTerms][])
      .filter(([, t]) => t.on)
      .map(([target, t]) => ({ code: c.code, target, discountKind: t.discountKind, discountValue: t.discountValue, capPaise: t.capPaise, commissionPercent: t.commissionPercent, minOrderPaise: c.minOrderPaise }));
  if (c.kind === "free_interview") return [];
  return c.targets.map((target) => ({ code: c.code, target, discountKind: c.kind as "percent" | "amount", discountValue: c.value, capPaise: c.capPaise, commissionPercent: 0, minOrderPaise: c.minOrderPaise }));
}

export interface Outcome {
  paidPaise: number;
  commissionPaise: number;
  /** Less the gateway fee, the commission and the cost. Below 0 is a loss. */
  profitPaise: number;
}

/** What's left of a sale with a code on it. Null when the code doesn't work on it. */
export function withCode(o: Offer, t: CodeTerms, gatewayFeePercent: number): Outcome | null {
  if (t.target !== o.target || (t.minOrderPaise !== null && o.pricePaise < t.minOrderPaise)) return null;
  const raw = t.discountKind === "amount" ? t.discountValue : (o.pricePaise * t.discountValue) / 100;
  const off = Math.max(0, Math.min(t.discountKind === "percent" && t.capPaise !== null ? t.capPaise : Infinity, raw || 0));
  // Razorpay's smallest charge: a code that would go under it is refused.
  if (o.pricePaise - off < MIN_CHARGE_PAISE) return null;
  const paidPaise = Math.round(o.pricePaise - off);
  const commissionPaise = Math.floor((paidPaise * (t.commissionPercent || 0)) / 100);
  return { paidPaise, commissionPaise, profitPaise: Math.round(paidPaise - (paidPaise * gatewayFeePercent) / 100 - commissionPaise - o.costPaise) };
}

export interface Loss extends Outcome {
  offer: Offer;
  code: CodeTerms;
}

/** Every sale these codes would make at a loss, the worst first. */
export function lossesWith(offers: Offer[], codes: CodeTerms[], gatewayFeePercent: number): Loss[] {
  return offers
    .flatMap((offer) =>
      codes.flatMap((code) => {
        const r = withCode(offer, code, gatewayFeePercent);
        return r && r.profitPaise < 0 ? [{ ...r, offer, code }] : [];
      }),
    )
    .sort((a, b) => a.profitPaise - b.profitPaise);
}
