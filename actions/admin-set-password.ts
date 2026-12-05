"use server";

// /jmp-admin/set-password: a new admin sets their password from the welcome
// link (lib/auth-admin.ts sends it only to admins who have never signed in).
// Same checks as the user side's reset: reCAPTCHA, then the password policy.

import { headers } from "next/headers";
import { authAdmin } from "@/lib/auth-admin";
import { verifyCaptcha } from "@/lib/captcha";
import { validatePassword } from "@/lib/admin/password-policy-server";

type Result = { ok: true } | { ok: false; error: string };

export async function adminSetPasswordAction(token: unknown, newPassword: unknown, captchaToken?: unknown): Promise<Result> {
  if (typeof token !== "string" || !token || token.length > 200) return { ok: false, error: "This link is invalid or has expired." };
  if (typeof newPassword !== "string" || newPassword.length > 200) return { ok: false, error: "Enter a password." };

  const h = await headers();
  const human = await verifyCaptcha(typeof captchaToken === "string" ? captchaToken : "", "admin_reset_password", h.get("x-real-ip"));
  if (!human.ok) return { ok: false, error: human.message };

  const pwError = await validatePassword(newPassword);
  if (pwError) return { ok: false, error: pwError };

  try {
    await authAdmin.api.resetPassword({ body: { token, newPassword }, headers: h });
    return { ok: true };
  } catch {
    return { ok: false, error: "This link is invalid or has expired. Ask the admin who added you to send a new one." };
  }
}
