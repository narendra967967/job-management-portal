import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/current-user";
import { loadPlans } from "@/lib/admin/plans-data";
import { siteUrl } from "@/lib/site-url";
import { CouponsAdmin } from "@/components/admin/coupons/coupons-admin";
import { SAMPLE_ATTEMPTS, SAMPLE_COUPONS, SAMPLE_COUPONS_ON, SAMPLE_USES } from "@/lib/coupons/sample";

// Sales → Coupons & discounts (docs/coupons/spec.md C25–C36). Build step 1:
// sample codes and uses, never in production until the backend step.
export const dynamic = "force-dynamic";

export default async function AdminCouponsPage() {
  await requireAdmin();
  if (!SAMPLE_COUPONS_ON) notFound();
  const plans = (await loadPlans()).filter((p) => !p.isFree).map((p) => ({ id: p.id, name: p.name }));
  return (
    <Suspense>
      <CouponsAdmin coupons={SAMPLE_COUPONS} uses={SAMPLE_USES} attempts={SAMPLE_ATTEMPTS} plans={plans} appUrl={siteUrl()} />
    </Suspense>
  );
}
