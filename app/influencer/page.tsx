import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/app-shell/logo";
import { PartnerSignIn } from "@/components/influencer/partner-sign-in";
import { getAppName } from "@/lib/branding";
import { getPartnerId } from "@/lib/referrals/partner-session";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function InfluencerSignInPage() {
  if (await getPartnerId()) redirect("/influencer/dashboard");
  const appName = await getAppName();
  return (
    <div className="mx-auto flex min-h-[80dvh] max-w-sm flex-col justify-center">
      <div className="glass-card rounded-2xl border bg-card/80 p-6 shadow-xl backdrop-blur sm:p-8">
        <Logo name={appName} className="mb-6" />
        <h1 className="mb-6 text-xl font-semibold">Partner sign-in</h1>
        <PartnerSignIn />
      </div>
    </div>
  );
}
