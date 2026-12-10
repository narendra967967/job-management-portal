import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/current-user";
import { loadPlans } from "@/lib/admin/plans-data";
import { siteUrl } from "@/lib/site-url";
import { listCouponsForAdmin } from "@/lib/coupons/data";
import { ReferralsAdmin } from "@/components/admin/referrals/referrals-admin";
import { SAMPLE_REFERRALS_ON, SAMPLE_REFERRAL_CONFIG, SAMPLE_REFERRAL_DATA } from "@/lib/referrals/sample";

// Sales → Referrals (docs/referrals/spec.md F27–F31). Build step 1: sample
// partners and sales; hidden in production until the backend step.
export const dynamic = "force-dynamic";

export default async function AdminReferralsPage() {
  await requireAdmin();
  if (!SAMPLE_REFERRALS_ON) notFound();
  const [plans, coupons] = await Promise.all([loadPlans(), listCouponsForAdmin()]);
  return (
    <Suspense>
      <ReferralsAdmin
        initial={SAMPLE_REFERRAL_DATA}
        plans={plans.filter((p) => !p.isFree).map((p) => ({ id: p.id, name: p.name }))}
        couponCodes={coupons.map((c) => c.code)}
        defaultHoldDays={SAMPLE_REFERRAL_CONFIG.defaultHoldDays}
        appUrl={siteUrl()}
      />
    </Suspense>
  );
}
