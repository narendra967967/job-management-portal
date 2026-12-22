// No "server-only" import: the Better Auth CLI loads the auth config files, which use this.
import { createHmac } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { referralPartners, signInFailures, user } from "@/db/schema";
import { sendTemplateEmail } from "@/lib/email-templates";
import { greetingName } from "@/lib/email-templates-model";
import { roleAllowed } from "@/lib/auth-role-guard";
import { siteUrl } from "@/lib/site-url";

// A limit per account on wrong passwords (security pentest round 2, R2-M1).
// Better Auth limits each address to 5 tries a minute, but guesses spread over
// many addresses never slowed down. Counted per email address, whether or not an
// account uses it, so the answers never show which addresses have one:
//
//  - before the password is checked, a "try" is written, under a lock per
//    address, so tries sent at the same moment are counted one by one
//  - a sign-in that works (or a right password on an unconfirmed email) removes
//    that address's tries, so only wrong ones stay
//  - 10 left in 15 minutes pause password sign-in for the address: the same
//    answer whatever the password, so guessing gets nowhere. A user can still
//    log in with an emailed code. The account's owner is emailed once a pause.

export type SignInSide = "user" | "partner" | "admin";

export const MAX_WRONG_PASSWORDS = 10;
export const WRONG_PASSWORD_WINDOW_MS = 15 * 60_000;

export const PAUSED_CODE = "PASSWORD_SIGN_IN_PAUSED";
export const PAUSED_MESSAGE: Record<SignInSide, string> = {
  user: "Too many wrong passwords for this email, so password log-in is paused for 15 minutes. You can log in with an emailed code instead.",
  partner: "Too many wrong passwords for this email, so password sign-in is paused for 15 minutes. You can sign in with an emailed code instead.",
  // Admins have no emailed-code sign-in and no Forgot password: another admin resets it (pentest R2-L6).
  admin: "Too many wrong passwords for this email, so sign-in is paused for 15 minutes. Try again after that, or ask another admin to reset your password in Users.",
};

function emailHash(email: string): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set.");
  return createHmac("sha256", secret).update(`sign-in:${email.trim().toLowerCase()}`).digest("hex");
}

const since = () => new Date(Date.now() - WRONG_PASSWORD_WINDOW_MS);
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const lockFor = (tx: Tx, side: SignInSide, hash: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`sign-in:${side}:${hash}`}))`);
const tries = (tx: Tx, side: SignInSide, hash: string) =>
  tx
    .select({ n: sql<number>`count(*)::int` })
    .from(signInFailures)
    .where(and(eq(signInFailures.side, side), eq(signInFailures.emailHash, hash), eq(signInFailures.kind, "try"), gt(signInFailures.createdAt, since())))
    .then(([r]) => r.n);

/** Before the password is checked: false when password sign-in is paused for this address; otherwise the try is counted. */
export async function startPasswordTry(side: SignInSide, email: unknown): Promise<boolean> {
  if (typeof email !== "string" || !email.trim()) return true;
  const hash = emailHash(email);
  return db.transaction(async (tx) => {
    await lockFor(tx, side, hash);
    if ((await tries(tx, side, hash)) >= MAX_WRONG_PASSWORDS) return false;
    await tx.insert(signInFailures).values({ side, emailHash: hash });
    return true;
  });
}

/**
 * After it: `wrong` when the password didn't match. A right one clears the
 * address's tries. A wrong one that reaches the limit emails the owner, once a
 * pause.
 */
export async function endPasswordTry(side: SignInSide, email: unknown, wrong: boolean): Promise<void> {
  if (typeof email !== "string" || !email.trim()) return;
  const hash = emailHash(email);
  if (!wrong) {
    await db.delete(signInFailures).where(and(eq(signInFailures.side, side), eq(signInFailures.emailHash, hash)));
    return;
  }
  const tell = await db.transaction(async (tx) => {
    await lockFor(tx, side, hash);
    if ((await tries(tx, side, hash)) < MAX_WRONG_PASSWORDS) return false;
    const [told] = await tx
      .select({ id: signInFailures.id })
      .from(signInFailures)
      .where(and(eq(signInFailures.side, side), eq(signInFailures.emailHash, hash), eq(signInFailures.kind, "alerted"), gt(signInFailures.createdAt, since())))
      .limit(1);
    if (told) return false;
    await tx.insert(signInFailures).values({ side, emailHash: hash, kind: "alerted" });
    return true;
  });
  if (tell) await tellOwner(side, email.trim().toLowerCase()).catch((e) => console.error("[sign-in-guard] couldn't email the owner:", e instanceof Error ? e.message : e));
}

/** The account's owner, if the address has an account on this side. Wording: admin Engagement → Email templates. */
async function tellOwner(side: SignInSide, email: string): Promise<void> {
  if (side === "user") {
    const [u] = await db.select({ name: user.name, email: user.email, role: user.role }).from(user).where(sql`lower(${user.email}) = ${email}`);
    if (!u || !roleAllowed(u.role, "user")) return;
    await sendTemplateEmail("sign_in_attempts", { to: u.email, values: { user_name: greetingName(u.name), user_email: u.email }, buttonUrl: `${siteUrl()}/forgot-password` });
    return;
  }
  if (side === "admin") {
    const [a] = await db.select({ name: user.name, email: user.email, role: user.role }).from(user).where(sql`lower(${user.email}) = ${email}`);
    if (!a || !roleAllowed(a.role, "admin")) return;
    await sendTemplateEmail("admin_sign_in_attempts", { to: a.email, values: { user_name: greetingName(a.name), user_email: a.email } });
    return;
  }
  const [p] = await db.select({ name: referralPartners.name, email: referralPartners.email }).from(referralPartners).where(sql`lower(${referralPartners.email}) = ${email}`);
  if (!p) return;
  await sendTemplateEmail("partner_sign_in_attempts", { to: p.email, values: { user_name: greetingName(p.name), user_email: p.email } });
}
