// Separate Better Auth instance for the ADMIN panel. It shares the same database
// (user/session/account) but uses its OWN cookie prefix and API base path, so the
// admin session is completely independent from the user-dashboard session — both
// can be logged in, in the same browser, without clobbering each other.

import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";
import { captchaGuard, ADMIN_CAPTCHA_PATHS } from "@/lib/captcha";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { account, session, twoFactor as twoFactorTable, user, verification } from "@/db/schema";
import { requireAdminCode, sendSignInCode, SIGN_IN_CODE_MINUTES } from "@/lib/sign-in-codes";
import { sendTemplateEmail } from "@/lib/email-templates";
import { greetingName } from "@/lib/email-templates-model";
import { SMTP_NOT_CONFIGURED } from "@/lib/email";
import { hashPassword, verifyPassword } from "@/lib/password";
import { getSessionLengthSeconds } from "@/lib/session-length";
import { endPasswordTry, PAUSED_CODE, PAUSED_MESSAGE, startPasswordTry } from "@/lib/sign-in-guard";
import { refuseWrongSide, roleAllowed, roleById } from "@/lib/auth-role-guard";

// Same session length as the user side (Settings → Security), read once at init
// so the admin session + cookie expire together. Applies on new logins after a
// server restart.
const SESSION_SECONDS = await getSessionLengthSeconds();

// Admin sign-in is password + an emailed code (security roadmap S8). Only these
// two of the two-factor plugin's endpoints are open: no turning it off, no
// authenticator app, no backup codes and no "trust this device" (owner, December
// 5, 2026).
const TWO_FACTOR_OPEN = new Set(["/two-factor/send-otp", "/two-factor/verify-otp"]);

export const authAdmin = betterAuth({
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  // Own endpoints + own cookie → isolated from the user session.
  basePath: "/api/admin-auth",
  advanced: {
    cookiePrefix: "jmp-admin",
    // Rate-limit by Nginx's X-Real-IP only (see lib/auth.ts).
    ipAddress: { ipAddressHeaders: ["x-real-ip"] },
  },
  // Production only: 5 sign-in attempts per minute per IP (see lib/auth.ts).
  // reCAPTCHA on admin sign-in / forgot / reset (no-op while it's switched off).
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      await captchaGuard(ctx, ADMIN_CAPTCHA_PATHS);
      if (ctx.path === "/sign-in/email") {
        // Only admin accounts sign in here (lib/auth-role-guard.ts)...
        await refuseWrongSide(ctx.body?.email, "admin");
        // ...and every one of them needs the emailed code after the password.
        await requireAdminCode(ctx.body?.email);
        // A limit per address on wrong passwords (lib/sign-in-guard.ts, pentest R2-L6). Last for this
        // path: the try it counts is only cleared by the after hook, so nothing may throw after it.
        if (!(await startPasswordTry("admin", ctx.body?.email))) throw new APIError("TOO_MANY_REQUESTS", { message: PAUSED_MESSAGE.admin, code: PAUSED_CODE });
      }
      if (ctx.path.startsWith("/two-factor/")) {
        if (!TWO_FACTOR_OPEN.has(ctx.path)) throw new APIError("NOT_FOUND");
        if (ctx.body?.trustDevice) throw new APIError("BAD_REQUEST", { message: "Admin sign-in can't remember devices." });
      }
    }),
    // A wrong password leaves its try counted; a right one (the code is asked next) clears them.
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const r = ctx.context.returned;
      if (!(r instanceof APIError)) return endPasswordTry("admin", ctx.body?.email, false);
      if (r.statusCode === 401) return endPasswordTry("admin", ctx.body?.email, true);
      if (r.statusCode !== 429 && (r.body as { code?: string } | undefined)?.code !== PAUSED_CODE) return endPasswordTry("admin", ctx.body?.email, false);
    }),
  },
  rateLimit: {
    customRules: { "/sign-in/email": { window: 60, max: 5 } },
  },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user, session, account, verification, twoFactor: twoFactorTable },
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    // A reset is often because someone else got in: end every other session (pentest M2).
    revokeSessionsOnPasswordReset: true,
    minPasswordLength: 8,
    // The welcome "set your password" link for a NEW admin (created in admin
    // Users), landing on /jmp-admin/set-password. Only for an admin account
    // that has never signed in: an existing admin's password is never reset by
    // email, since the sign-in code goes to that same inbox and the two
    // together would let anyone in it take the account. Another admin uses
    // Users → Reset password instead.
    sendResetPassword: async ({ user: who, url }) => {
      const [row] = await db.select({ role: user.role, lastLoginAt: user.lastLoginAt }).from(user).where(eq(user.id, who.id));
      if (!row || !roleAllowed(row.role, "admin") || row.lastLoginAt) return;
      try {
        await sendTemplateEmail("admin_welcome_set_password", {
          to: who.email,
          values: { user_name: greetingName(who.name), user_email: who.email },
          buttonUrl: url,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[admin-welcome] email send failed:", msg === SMTP_NOT_CONFIGURED ? "email isn't set up" : msg);
        throw err;
      }
      if (process.env.NODE_ENV !== "production" && /\.(test|localhost|example|invalid)$/i.test(who.email)) {
        console.info(`[admin-welcome] dev only: set-password link for ${who.email}: ${url}`);
      }
    },
    // Setting a password through the emailed link proves they own the address.
    onPasswordReset: async ({ user: who }) => {
      if (!who.emailVerified) await db.update(user).set({ emailVerified: true, updatedAt: new Date() }).where(eq(user.id, who.id));
    },
    password: {
      hash: hashPassword,
      verify: ({ hash, password }) => verifyPassword(hash, password),
    },
  },
  user: {
    additionalFields: {
      mobile: { type: "string", required: false },
      role: { type: "string", required: false, defaultValue: "user", input: false },
      status: { type: "string", required: false, defaultValue: "active", input: false },
      planId: { type: "string", required: false, input: false },
      planExpiresAt: { type: "date", required: false, input: false },
    },
  },
  session: {
    // One value drives both the DB session and the cookie max-age (they expire
    // together); updateAge == expiresIn disables the sliding refresh.
    expiresIn: SESSION_SECONDS,
    updateAge: SESSION_SECONDS,
  },
  databaseHooks: {
    // Admin accounts are made in the admin panel (actions/admin-users.ts), never by Better Auth.
    user: { create: { before: async () => false } },
    session: {
      create: {
        // Backstop for every sign-in route: no admin-panel session for a user account.
        before: async (s) => {
          if (!roleAllowed(await roleById(s.userId), "admin")) return false;
        },
        after: async (s) => {
          await db.update(user).set({ lastLoginAt: new Date() }).where(eq(user.id, s.userId));
        },
      },
    },
  },
  plugins: [
    twoFactor({
      totpOptions: { disable: true },
      otpOptions: {
        period: SIGN_IN_CODE_MINUTES,
        allowedAttempts: 5,
        storeOTP: "hashed",
        sendOTP: async ({ user: who, otp }) => {
          await sendSignInCode("admin_sign_in_code", who.email, who.name, otp);
        },
      },
    }),
    // Must be the last plugin so Server Actions can set auth cookies.
    nextCookies(),
  ],
});
