import { notFound } from "next/navigation";
import { PartnerDetail } from "@/components/admin/referrals/partner-detail";
import { loadReferralAdmin } from "@/lib/referrals/admin-page";

// Engagement → Referrals → Partners → one partner (docs/referrals/spec.md F28). Build step 1: sample data.
export const dynamic = "force-dynamic";

export default async function AdminPartnerPage({ params }: { params: Promise<{ id: string }> }) {
  const d = await loadReferralAdmin();
  const { id } = await params;
  if (!d.initial.partners.some((p) => p.id === id)) notFound();
  return <PartnerDetail partnerId={id} initial={d.initial} plans={d.plans} couponCodes={d.couponCodes} defaultHoldDays={d.defaultHoldDays} linkLifetimeDays={d.linkLifetimeDays} appUrl={d.appUrl} />;
}
