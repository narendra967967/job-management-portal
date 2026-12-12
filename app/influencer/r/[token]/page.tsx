import { notFound } from "next/navigation";
import { PartnerDashboard } from "@/components/influencer/partner-dashboard";
import { PartnerHeader } from "@/components/influencer/partner-header";
import { getAppName } from "@/lib/branding";
import { siteUrl } from "@/lib/site-url";
import { partnerIdByLink, partnerView } from "@/lib/referrals/data";

// A partner's private link (docs/referrals/spec.md F21): no sign-in. A wrong,
// expired or turned-off link shows the same not-found page, so a guess learns
// nothing.
export const dynamic = "force-dynamic";

export default async function PartnerLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const partnerId = await partnerIdByLink(token);
  const view = partnerId ? await partnerView(partnerId) : null;
  if (!view) notFound();
  return (
    <>
      <PartnerHeader appName={await getAppName()} signedIn={false} />
      <PartnerDashboard partner={view.partner} codes={view.codes} sales={view.sales} payouts={view.payouts} appUrl={siteUrl()} program={view.program} />
    </>
  );
}
