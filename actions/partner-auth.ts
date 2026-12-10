"use server";

// /influencer/set-password: a partner sets their password from the invite link
// (lib/auth-partner.ts). The same password policy as everyone else.

import { headers } from "next/headers";
import { authPartner } from "@/lib/auth-partner";
import { validatePassword } from "@/lib/admin/password-policy-server";

type Result = { ok: true } | { ok: false; error: string };

export async function partnerSetPasswordAction(token: unknown, newPassword: unknown): Promise<Result> {
  if (typeof token !== "string" || !token || token.length > 200) return { ok: false, error: "This link is invalid or has expired." };
  if (typeof newPassword !== "string" || newPassword.length > 200) return { ok: false, error: "Enter a password." };
  const pwError = await validatePassword(newPassword);
  if (pwError) return { ok: false, error: pwError };
  try {
    await authPartner.api.resetPassword({ body: { token, newPassword }, headers: await headers() });
    return { ok: true };
  } catch {
    return { ok: false, error: "This link is invalid or has expired. Ask us to send you a new one." };
  }
}
