import "server-only";

// Settings → Coupons & discounts and the referral master switches, read for
// checkout (docs/settings-coupons-referrals.md). One row each; the defaults
// apply until an admin saves.

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { couponConfig, referralConfig } from "@/db/schema";
import { DEFAULT_COUPON_CONFIG, type CodeLimits, type CouponConfig, type CouponTarget } from "@/lib/coupons/model";

type Exec = Pick<typeof db, "select">;

const asTargets = (xs: string[]): CouponTarget[] => xs.filter((x): x is CouponTarget => x === "plans" || x === "ai_interviews" || x === "packages");

export async function getCouponConfig(x: Exec = db): Promise<CouponConfig> {
  const [r] = await x.select().from(couponConfig).where(eq(couponConfig.id, "app"));
  if (!r) return DEFAULT_COUPON_CONFIG;
  return {
    couponsEnabled: r.couponsEnabled,
    targets: asTargets(r.targets),
    freeInterviewEnabled: r.freeInterviewEnabled,
    maxPercent: r.maxPercent,
    maxOffPaise: r.maxOffPaise,
    linksEnabled: r.linksEnabled,
    linkDays: r.linkDays,
    holdMinutes: r.holdMinutes,
    wrongTriesPerHour: r.wrongTriesPerHour,
  };
}

/** Everything checkout needs from both settings sections. */
export async function getCodeLimits(x: Exec = db): Promise<CodeLimits & { holdMinutes: number; wrongTriesPerHour: number }> {
  const [c, [r]] = await Promise.all([getCouponConfig(x), x.select().from(referralConfig).where(eq(referralConfig.id, "app"))]);
  return {
    couponsOn: c.couponsEnabled,
    couponTargets: c.targets,
    freeInterviewOn: c.freeInterviewEnabled,
    referralsOn: r ? r.programEnabled : true,
    referralTargets: r ? asTargets(r.targets) : ["plans", "ai_interviews", "packages"],
    maxPercent: c.maxPercent,
    maxOffPaise: c.maxOffPaise,
    holdMinutes: c.holdMinutes,
    wrongTriesPerHour: c.wrongTriesPerHour,
  };
}
