import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/current-user";
import { loadPlans } from "@/lib/admin/plans-data";
import { siteUrl } from "@/lib/site-url";
import { listCouponsForAdmin } from "@/lib/coupons/data";
import { PartnerDetail } from "@/components/admin/referrals/partner-detail";
import { SAMPLE_REFERRALS_ON, SAMPLE_REFERRAL_CONFIG, SAMPLE_REFERRAL_DATA } from "@/lib/referrals/sample";

// Sales → Referrals → one partner (docs/referrals/spec.md F28). Build step 1: sample data.
export const dynamic = "force-dynamic";

export default async function AdminPartnerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  if (!SAMPLE_REFERRALS_ON) notFound();
  const { id } = await params;
  if (!SAMPLE_REFERRAL_DATA.partners.some((p) => p.id === id)) notFound();
  const [plans, coupons] = await Promise.all([loadPlans(), listCouponsForAdmin()]);
  return (
    <PartnerDetail
      partnerId={id}
      initial={SAMPLE_REFERRAL_DATA}
      plans={plans.filter((p) => !p.isFree).map((p) => ({ id: p.id, name: p.name }))}
      couponCodes={coupons.map((c) => c.code)}
      defaultHoldDays={SAMPLE_REFERRAL_CONFIG.defaultHoldDays}
      linkLifetimeDays={SAMPLE_REFERRAL_CONFIG.linkLifetimeDays}
      appUrl={siteUrl()}
    />
  );
}
