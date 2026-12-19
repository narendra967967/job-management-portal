import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";
import { isRegistrationOpen } from "@/lib/plans";
import { getServerPasswordPolicy } from "@/lib/admin/password-policy-server";
import { getSessionUserId } from "@/lib/current-user";
import { guardMaintenance } from "@/lib/maintenance";
import { heldPublicCheck } from "@/lib/ats-reports/public";
import { captchaSiteKey } from "@/lib/captcha";
import { freeStartLabel } from "@/lib/plans";
import type { Metadata } from "next";
import { getAppName } from "@/lib/branding";
import { share } from "@/lib/share";

export async function generateMetadata(): Promise<Metadata> {
  const appName = await getAppName();
  const title = "Start your free trial";
  const description = "Create your free account and keep every job you apply to in one list, with a fit score for each and a check of your resume.";
  return { title, description, alternates: { canonical: "/signup" }, ...share({ appName, path: "/signup", title: `${title} | ${appName}`, description }) };
}

export const dynamic = "force-dynamic";

export default async function SignupPage() {
  await guardMaintenance();
  const [allowed, sessionId] = await Promise.all([isRegistrationOpen(), getSessionUserId()]);
  // Already signed in → dashboard. Registration closed (off, or no default plan) → login.
  if (sessionId) redirect("/leads");
  if (!allowed) redirect("/login");

  const [policy, siteKey, ats, freeStart] = await Promise.all([
    getServerPasswordPolicy(),
    captchaSiteKey(),
    heldPublicCheck(),
    freeStartLabel().catch(() => ({ label: "free plan", trialDays: 0 })),
  ]);
  const trial = freeStart.trialDays > 0;
  const subtitle = ats
    ? "Your resume is waiting. Create your account to see its ATS report."
    : trial
      ? `Free for ${freeStart.trialDays} days. No card needed.`
      : "Free to start. No card needed.";
  return (
    <AuthShell title="Create your account" subtitle={subtitle}>
      <SignupForm policy={policy} captchaSiteKey={siteKey} trial={trial} />
    </AuthShell>
  );
}
