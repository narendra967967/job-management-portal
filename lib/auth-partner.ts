// Separate Better Auth instance for referral PARTNERS (docs/referrals/spec.md
// F22): sign-in at /influencer, its own API path (/api/partner-auth), cookie
// prefix and TABLES (referral_partners + partner_session/account/verification).
// Nothing here can sign in a job seeker or an admin, and a partner can't sign
// in to the job-seeker app or the admin panel: those use the "user" table.
//
// No self sign-up: admin adds partners and sends them a set-password email.
//
// No "server-only" import: the Better Auth CLI loads the auth config files.

import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { endPasswordTry, PAUSED_CODE, PAUSED_MESSAGE, startPasswordTry } from "@/lib/sign-in-guard";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { emailOTP } from "better-auth/plugins";
import { sendSignInCode, SIGN_IN_CODE_MINUTES } from "@/lib/sign-in-codes";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { partnerAccount, partnerSession, partnerVerification, referralPartners } from "@/db/schema";
import { sendTemplateEmail } from "@/lib/email-templates";
import { greetingName } from "@/lib/email-templates-model";
import { hashPassword, verifyPassword } from "@/lib/password";
import { getSessionLengthSeconds } from "@/lib/session-length";
import { getReferralConfig } from "@/lib/referrals/data";

const SESSION_SECONDS = await getSessionLengthSeconds();

export const authPartner = betterAuth({
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  basePath: "/api/partner-auth",
  // Better Auth's own "edit my account" would take any name or image address
  // unchecked. Admin sets these; a photo only goes through lib/referrals/photo.ts.
  disabledPaths: ["/update-user"],
  advanced: {
    cookiePrefix: "jmp-partner",
    // Rate-limit by Nginx's X-Real-IP only (see lib/auth.ts).
    ipAddress: { ipAddressHeaders: ["x-real-ip"] },
  },
  // Production only: 5 sign-in attempts per minute per IP (see lib/auth.ts).
  rateLimit: {
    customRules: { "/sign-in/email": { window: 60, max: 5 } },
  },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: referralPartners, session: partnerSession, account: partnerAccount, verification: partnerVerification },
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    // A reset is often because someone else got in: end every other session (pentest M2).
    revokeSessionsOnPasswordReset: true,
    minPasswordLength: 8,
    // The longest an invite can last; Settings → Referrals shortens it per email (R8, below).
    resetPasswordTokenExpiresIn: 168 * 60 * 60,
    // Admin's "Send sign-in invite" (and "Send a new sign-in email"): the link to
    // /influencer/set-password. Wording: admin Email templates ("Partner: set your password").
    sendResetPassword: async ({ user: who, url, token }) => {
      // The link works for as long as Settings → Referrals says (R8). The token row exists by now.
      const { inviteHours } = await getReferralConfig();
      await db
        .update(partnerVerification)
        .set({ expiresAt: new Date(Date.now() + inviteHours * 3_600_000) })
        .where(eq(partnerVerification.identifier, `reset-password:${token}`));
      await sendTemplateEmail("partner_invite", {
        to: who.email,
        values: { user_name: greetingName(who.name), user_email: who.email, valid_for: `${inviteHours} ${inviteHours === 1 ? "hour" : "hours"}` },
        buttonUrl: url,
      });
      if (process.env.NODE_ENV !== "production" && /\.(test|localhost|example|invalid)$/i.test(who.email)) {
        console.info(`[partner-invite] dev only: set-password link for ${who.email}: ${url}`);
      }
    },
    // Setting a password through the emailed link proves they own the address.
    onPasswordReset: async ({ user: who }) => {
      if (!who.emailVerified) await db.update(referralPartners).set({ emailVerified: true }).where(eq(referralPartners.id, who.id));
    },
    password: {
      hash: hashPassword,
      verify: ({ hash, password }) => verifyPassword(hash, password),
    },
  },
  session: {
    expiresIn: SESSION_SECONDS,
    updateAge: SESSION_SECONDS,
  },
  // A limit per address on wrong passwords (lib/sign-in-guard.ts, pentest R2-M1).
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-in/email" && !(await startPasswordTry("partner", ctx.body?.email))) {
        throw new APIError("TOO_MANY_REQUESTS", { message: PAUSED_MESSAGE.partner, code: PAUSED_CODE });
      }
      // Codes only sign partners in (pentest R2-I7): no reset, verification or change by code.
      if (ctx.path === "/email-otp/send-verification-otp" && ctx.body?.type !== "sign-in") throw new APIError("NOT_FOUND");
      if (/^\/(email-otp\/(?!send-verification-otp$)|forget-password\/email-otp)/.test(ctx.path)) throw new APIError("NOT_FOUND");
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const r = ctx.context.returned;
      if (!(r instanceof APIError)) return endPasswordTry("partner", ctx.body?.email, false);
      if (r.statusCode === 401) return endPasswordTry("partner", ctx.body?.email, true);
      if (r.statusCode !== 429 && (r.body as { code?: string } | undefined)?.code !== PAUSED_CODE) return endPasswordTry("partner", ctx.body?.email, false);
    }),
  },
  databaseHooks: {
    // Partners are added by admins, never made by Better Auth.
    user: { create: { before: async () => false } },
    session: {
      create: {
        after: async (s) => {
          await db.update(referralPartners).set({ lastSignInAt: new Date() }).where(eq(referralPartners.id, s.userId));
        },
      },
    },
  },
  plugins: [
    // An emailed sign-in code, so a partner whose password sign-in is paused can still get in
    // (pentest round 2, R2-I7). It never creates a partner: an address that isn't one gets the
    // same answer and no email, so it can't be used to find out who is a partner.
    emailOTP({
      otpLength: 6,
      expiresIn: SIGN_IN_CODE_MINUTES * 60,
      allowedAttempts: 5,
      storeOTP: "hashed",
      disableSignUp: true,
      sendVerificationOTP: async ({ email, otp, type }) => {
        if (type !== "sign-in") return;
        const [p] = await db.select({ name: referralPartners.name, email: referralPartners.email }).from(referralPartners).where(eq(referralPartners.email, email.trim().toLowerCase()));
        if (!p) return;
        // Not awaited (pentest round 2, R2-I8): a partner then gets the answer as fast as an
        // address that isn't one, so the timing doesn't tell who is a partner.
        // sendSignInCode logs its own failure; this only stops an unhandled rejection.
        void sendSignInCode("partner_sign_in_code", p.email, p.name, otp).catch(() => undefined);
      },
    }),
    // Must be the last plugin so Server Actions can set auth cookies.
    nextCookies(),
  ],
});
