// One-time sign-in codes sent by email (security roadmap S8):
//  - admin panel: password, then a code (Better Auth two-factor plugin,
//    lib/auth-admin.ts). Required for every admin.
//  - user app: "Sign in with OTP" instead of a password (Better Auth email-OTP
//    plugin, lib/auth.ts). Optional; the password way still works.
// Both emails are editable in admin Engagement → Email templates.

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { user } from "@/db/schema";
import { SMTP_NOT_CONFIGURED } from "@/lib/email";
import { codeBlockHtml, sendTemplateEmail } from "@/lib/email-templates";
import { greetingName, type EmailTemplateKey } from "@/lib/email-templates-model";

/** How long a sign-in code works. */
export const SIGN_IN_CODE_MINUTES = 5;

/**
 * Emergency switch for the admin code, set only in the server's env file
 * (runbook: Admin sign-in codes). For when email can't be delivered and no
 * admin can get in. Never settable from the app.
 */
export const adminCodeForcedOff = () => process.env.ADMIN_2FA_FORCE_OFF === "true";

/**
 * Called just before every admin password check: the code step is switched on
 * for that admin (off only while the emergency switch is set), so a new admin
 * account can never sign in without it. Other roles are left alone; the role
 * guard refuses them anyway.
 */
export async function requireAdminCode(email: unknown): Promise<void> {
  if (typeof email !== "string" || !email.trim()) return;
  await db
    .update(user)
    .set({ twoFactorEnabled: !adminCodeForcedOff() })
    .where(and(sql`lower(${user.email}) = ${email.trim().toLowerCase()}`, eq(user.role, "admin")));
}

/** Email a sign-in code. Development logs it for reserved test addresses, which get no mail. */
export async function sendSignInCode(template: Extract<EmailTemplateKey, "sign_in_code" | "admin_sign_in_code" | "partner_sign_in_code">, to: string, name: string | null | undefined, code: string) {
  if (process.env.NODE_ENV !== "production" && /\.(test|localhost|example|invalid)$/i.test(to)) {
    console.info(`[sign-in code] dev only: ${template} for ${to} is ${code}`);
  }
  try {
    await sendTemplateEmail(template, {
      to,
      values: { user_name: greetingName(name ?? ""), code: codeBlockHtml(code), minutes: String(SIGN_IN_CODE_MINUTES) },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Never log the code itself outside development.
    console.error(`[sign-in code] couldn't email ${template} to ${to}:`, msg === SMTP_NOT_CONFIGURED ? "email isn't set up" : msg);
    throw err;
  }
}
