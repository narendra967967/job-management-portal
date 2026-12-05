import type { Metadata } from "next";
import { AdminSetPasswordForm } from "@/components/admin/admin-set-password-form";
import { getServerPasswordPolicy } from "@/lib/admin/password-policy-server";
import { captchaSiteKey } from "@/lib/captcha";

// Where a new admin's welcome link lands (lib/auth-admin.ts sendResetPassword).
// Outside the admin panel layout: no session is needed or expected here.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set your admin password", robots: { index: false, follow: false } };

export default async function AdminSetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const [{ token, error }, policy, siteKey] = await Promise.all([searchParams, getServerPasswordPolicy(), captchaSiteKey()]);
  return <AdminSetPasswordForm token={token ?? ""} tokenError={error} policy={policy} captchaSiteKey={siteKey} />;
}
