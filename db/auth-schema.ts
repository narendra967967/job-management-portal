import { relations, sql } from "drizzle-orm";
import { pgTable, text, timestamp, boolean, index, bigint, integer, check } from "drizzle-orm/pg-core";

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
  mobile: text("mobile"),
  // Where the user lives (a name from lib/geo.ts COUNTRY_OPTIONS). Used to pick the
  // pay market for remote jobs whose location doesn't say. Null = not set.
  country: text("country"),
  // Admin-managed fields (Better Auth additionalFields in lib/auth.ts). Added by
  // hand because the better-auth CLI can't resolve the "@/" alias in this repo's
  // config; keep in sync with lib/auth.ts additionalFields.
  role: text("role").notNull().default("user"),
  status: text("status").notNull().default("active"),
  planId: text("plan_id"),
  planExpiresAt: timestamp("plan_expires_at"),
  // How the current paid plan is billed: "monthly" or "yearly", set when a plan
  // payment is confirmed; an admin-assigned plan is "monthly". Null for a Free
  // plan or a plan set before this existed (counts as monthly). Decides which
  // AI interview allowance applies. Server-only, so not a Better Auth field.
  planPeriod: text("plan_period"),
  // When the account moved onto its current plan (security pentest round 2, R2-L11):
  // set by a payment that changes the plan (to its paid time), an admin plan change
  // and account creation; a renewal leaves it. Only the plan's orders paid since
  // then count toward switch credit. Null = set before this existed (worked out
  // from orders instead). Server-only, so not a Better Auth field.
  planSince: timestamp("plan_since", { withTimezone: true }),
  // The AI token limits this user bought (central AI D11), copied from the plan
  // when a plan is bought, renewed or assigned, so a later plan edit applies only
  // to new purchases. aiLimitsSet false = not copied yet: use the plan's own.
  // Null limit = unlimited. Server-only, so not Better Auth fields.
  aiLimitsSet: boolean("ai_limits_set").notNull().default(false),
  aiTokensDaily: bigint("ai_tokens_daily", { mode: "number" }),
  aiTokensMonthly: bigint("ai_tokens_monthly", { mode: "number" }),
  // Stamped on every successful login (session create) so "last login" survives
  // logout/expiry, unlike the session table.
  lastLoginAt: timestamp("last_login_at"),
  // Better Auth two-factor plugin (admin panel only, lib/auth-admin.ts): an
  // emailed code after the password. Switched on for every admin just before
  // each admin sign-in, so it can't be left off. Unused on the user side.
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  // How the account was made: "self" (the sign-up page) or "admin" (admin
  // Users). Null for accounts from before this existed (December 5, 2026) and
  // for seeds/scripts. Only "self" accounts can be removed as abandoned
  // sign-ups (lib/abandoned-signups.ts); null and "admin" never are.
  createdVia: text("created_via"),
}, (table) => [
  // Admin looks people up by mobile number, stored as typed ("+91 98765 43210"):
  // the last 10 digits. Keep in step with lib/interview-archive/admin-data.ts.
  index("user_mobile_digits_idx").on(sql`right(regexp_replace(${table.mobile}, '[^0-9]', '', 'g'), 10)`),
  // Anything else would count as active (accessState checks for 'inactive'), pentest round 1 I1.
  check("user_status_ck", sql`${table.status} in ('active', 'inactive')`),
]);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_userId_idx").on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("account_userId_idx").on(table.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

// Better Auth two-factor plugin's table (admin panel, lib/auth-admin.ts). We
// use emailed codes only, which need no row here, but verifying a code looks
// the user up in it for authenticator-app lockouts, so it must exist. Stays
// empty while the authenticator-app and backup-code endpoints are blocked.
export const twoFactor = pgTable(
  "two_factor",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    verified: boolean("verified").default(true),
    failedVerificationCount: integer("failed_verification_count").default(0),
    lockedUntil: timestamp("locked_until"),
  },
  (table) => [index("two_factor_secret_idx").on(table.secret), index("two_factor_user_id_idx").on(table.userId)],
);

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));
