import type { Metadata } from "next";
import { Logo } from "@/components/app-shell/logo";
import { PartnerSetPassword } from "@/components/influencer/partner-set-password";
import { getServerPasswordPolicy } from "@/lib/admin/password-policy-server";
import { getAppName } from "@/lib/branding";

// Where a partner's invite link lands (lib/auth-partner.ts sendResetPassword).
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set your password" };

export default async function PartnerSetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const [{ token, error }, policy, appName] = await Promise.all([searchParams, getServerPasswordPolicy(), getAppName()]);
  return (
    <div className="mx-auto flex min-h-[80dvh] max-w-sm flex-col justify-center">
      <div className="glass-card rounded-2xl border bg-card/80 p-6 shadow-xl backdrop-blur sm:p-8">
        <Logo name={appName} className="mb-6" />
        <h1 className="mb-6 text-xl font-semibold">Set your password</h1>
        <PartnerSetPassword token={token ?? ""} tokenError={error} policy={policy} />
      </div>
    </div>
  );
}
