import { notFound } from "next/navigation";
import { PartnerDashboard } from "@/components/influencer/partner-dashboard";
import { PartnerHeader } from "@/components/influencer/partner-header";
import { getAppName } from "@/lib/branding";
import { siteUrl } from "@/lib/site-url";
import { samplePartnerView } from "@/lib/referrals/sample";

// Signed-in partner dashboard (docs/referrals/spec.md F22, F23). Build step 1:
// a sample partner; the session check comes in the wiring step.
export const dynamic = "force-dynamic";

export default async function PartnerDashboardPage() {
  const view = samplePartnerView("p-ananya");
  if (!view) notFound();
  return (
    <>
      <PartnerHeader appName={await getAppName()} signedIn />
      <PartnerDashboard partner={view.partner} codes={view.codes} sales={view.sales} payouts={view.payouts} appUrl={siteUrl()} />
    </>
  );
}
