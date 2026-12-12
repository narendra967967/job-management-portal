import { notFound } from "next/navigation";
import { PartnerDashboard } from "@/components/influencer/partner-dashboard";
import { PartnerHeader } from "@/components/influencer/partner-header";
import { getAppName } from "@/lib/branding";
import { siteUrl } from "@/lib/site-url";
import { partnerView } from "@/lib/referrals/data";
import { requirePartner } from "@/lib/referrals/partner-session";

// The signed-in partner's dashboard (docs/referrals/spec.md F22, F23).
export const dynamic = "force-dynamic";

export default async function PartnerDashboardPage() {
  const view = await partnerView(await requirePartner(), { signedIn: true });
  if (!view) notFound();
  return (
    <>
      <PartnerHeader appName={await getAppName()} signedIn />
      <PartnerDashboard partner={view.partner} codes={view.codes} sales={view.sales} payouts={view.payouts} appUrl={siteUrl()} program={view.program} canEdit />
    </>
  );
}
