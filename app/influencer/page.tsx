import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/app-shell/logo";
import { PartnerSignIn } from "@/components/influencer/partner-sign-in";
import { getAppName } from "@/lib/branding";
import { getReferralConfig } from "@/lib/referrals/data";
import { getPartnerId } from "@/lib/referrals/partner-session";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function InfluencerSignInPage() {
  if (await getPartnerId()) redirect("/influencer/dashboard");
  const [appName, cfg] = await Promise.all([getAppName(), getReferralConfig()]);
  return (
    <div className="mx-auto flex min-h-[80dvh] max-w-sm flex-col justify-center">
      <div className="glass-card rounded-2xl border bg-card/80 p-6 shadow-xl backdrop-blur sm:p-8">
        <Logo name={appName} className="mb-6" />
        <h1 className="mb-6 text-xl font-semibold">Partner sign-in</h1>
        {cfg.signInEnabled ? <PartnerSignIn /> : <p className="text-sm text-muted-foreground">{cfg.linksEnabled ? "Partner sign-in is closed for now. If you have a private link from us, it still works." : "Partner sign-in is closed for now."}</p>}
      </div>
    </div>
  );
}
