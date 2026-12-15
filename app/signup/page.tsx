import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";
import { isRegistrationOpen } from "@/lib/plans";
import { getServerPasswordPolicy } from "@/lib/admin/password-policy-server";
import { getSessionUserId } from "@/lib/current-user";
import { guardMaintenance } from "@/lib/maintenance";
import { heldPublicCheck } from "@/lib/ats-reports/public";
import { captchaSiteKey } from "@/lib/captcha";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Start your free trial",
  description: "Start your free trial and track every job application in one place, with AI to score roles, check your résumé and write better applications.",
  alternates: { canonical: "/signup" },
};

export const dynamic = "force-dynamic";

export default async function SignupPage() {
  await guardMaintenance();
  const [allowed, sessionId] = await Promise.all([isRegistrationOpen(), getSessionUserId()]);
  // Already signed in → dashboard. Registration closed (off, or no default plan) → login.
  if (sessionId) redirect("/leads");
  if (!allowed) redirect("/login");

  const [policy, siteKey, ats] = await Promise.all([getServerPasswordPolicy(), captchaSiteKey(), heldPublicCheck()]);
  return (
    <AuthShell title="Create your account" subtitle={ats ? "Your resume is waiting. Sign up to get its ATS report." : "Start organizing your job search."}>
      <SignupForm policy={policy} captchaSiteKey={siteKey} />
    </AuthShell>
  );
}
