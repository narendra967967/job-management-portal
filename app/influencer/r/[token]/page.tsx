import { notFound } from "next/navigation";
import { PartnerDashboard } from "@/components/influencer/partner-dashboard";
import { PartnerHeader } from "@/components/influencer/partner-header";
import { getAppName } from "@/lib/branding";
import { siteUrl } from "@/lib/site-url";
import { SAMPLE_LINK_TOKENS, samplePartnerView } from "@/lib/referrals/sample";

// A partner's private link (docs/referrals/spec.md F21): no sign-in. Build step
// 1: sample tokens only; real tokens (hashed, expiring, reissuable) come later.
// A wrong, expired or turned-off link shows the same not-found page.
export const dynamic = "force-dynamic";

export default async function PartnerLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const partnerId = SAMPLE_LINK_TOKENS[token];
  const view = partnerId ? samplePartnerView(partnerId) : null;
  if (!view || !view.partner.linkActive) notFound();
  return (
    <>
      <PartnerHeader appName={await getAppName()} signedIn={false} />
      <PartnerDashboard partner={view.partner} codes={view.codes} sales={view.sales} payouts={view.payouts} appUrl={siteUrl()} />
    </>
  );
}
