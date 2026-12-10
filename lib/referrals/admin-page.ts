import "server-only";

// What every admin Referrals page loads (docs/referrals/spec.md F27–F31).

import { ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { coupons } from "@/db/schema";
import { requireAdmin } from "@/lib/current-user";
import { loadPlans } from "@/lib/admin/plans-data";
import { siteUrl } from "@/lib/site-url";
import { getReferralConfig, loadReferralAdminData } from "@/lib/referrals/data";

export async function loadReferralAdmin() {
  await requireAdmin();
  const [plans, couponRows, data, config] = await Promise.all([
    loadPlans(),
    // Coupon names, so a referral code can't take one (F7).
    db.select({ code: coupons.code }).from(coupons).where(ne(coupons.kind, "referral")),
    loadReferralAdminData(),
    getReferralConfig(),
  ]);
  return {
    initial: data,
    plans: plans.filter((p) => !p.isFree).map((p) => ({ id: p.id, name: p.name })),
    couponCodes: couponRows.map((c) => c.code),
    defaultHoldDays: config.defaultHoldDays,
    linkLifetimeDays: config.linkLifetimeDays,
    appUrl: siteUrl(),
  };
}
