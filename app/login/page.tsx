import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/sign-in";
import { AuthShell } from "@/components/auth/auth-shell";
import { auth } from "@/lib/auth";
import { guardMaintenance } from "@/lib/maintenance";
import { isRegistrationOpen } from "@/lib/plans";
import { captchaSiteKey } from "@/lib/captcha";
import type { Metadata } from "next";
import { getAppName } from "@/lib/branding";
import { share } from "@/lib/share";
import { safeNextPath } from "@/lib/safe-next";

export async function generateMetadata(): Promise<Metadata> {
  const appName = await getAppName();
  const title = "Log in";
  const description = `Log in to ${appName} to see your jobs, follow-ups and resume reports in one place.`;
  return { title, description, alternates: { canonical: "/login" }, ...share({ appName, path: "/login", title: `${title} | ${appName}`, description }) };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  await guardMaintenance();
  // ?next= brings someone back to what they opened while signed out (e.g. an invoice).
  const next = safeNextPath((await searchParams).next);
  // Already signed in as a real user → straight to the dashboard. Admin accounts
  // belong to the admin panel, so they just see the login here (no redirect loop).
  const [s, signupAllowed, siteKey] = await Promise.all([
    auth.api.getSession({ headers: await headers() }),
    isRegistrationOpen(),
    captchaSiteKey(),
  ]);
  const u = s?.user as { id?: string; role?: string } | undefined;
  if (u?.id && u.role !== "admin") redirect(next ?? "/leads");

  return (
    <AuthShell title="Welcome back" subtitle="Log in to see your jobs.">
      <LoginForm signupAllowed={signupAllowed} captchaSiteKey={siteKey} next={next} />
    </AuthShell>
  );
}
