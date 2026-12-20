import { Suspense } from "react";
import { ReferralsAdmin } from "@/components/admin/referrals/referrals-admin";
import { loadReferralAdmin } from "@/lib/referrals/admin-page";

// Engagement → Referrals → Codes (docs/referrals/spec.md F27).
export const dynamic = "force-dynamic";

export default async function AdminReferralsCodesPage() {
  const d = await loadReferralAdmin();
  return (
    <Suspense>
      <ReferralsAdmin view="codes" initial={d.initial} plans={d.plans} couponCodes={d.couponCodes} defaultHoldDays={d.defaultHoldDays} appUrl={d.appUrl} />
    </Suspense>
  );
}
