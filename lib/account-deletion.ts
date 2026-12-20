import "server-only";

// Account deletion. Users ask from Settings → Account (confirmed by an emailed
// code); the request is a support ticket in category "deletion" that the admin
// acts on from Tickets or Users. deleteUserCompletely() is the ONE way an account
// is removed — admin single + bulk delete both go through it.
//
// What a deletion removes:
//  - every app row of the user (FK cascades from `user`: leads and all their
//    children, contacts, résumés + file bytes in the DB, career profile, notes,
//    settings, forwarding address, email log, AI queue, sessions, logins…);
//  - résumé files on disk (local storage isn't covered by the cascade);
//  - the user's support tickets — except a deletion-request ticket, which is
//    kept anonymised as the record that the request was handled;
//  - their place on the Expert interviews waitlist, and their name and email on
//    free package credits and free discount-code uses.
//
// What stays, no longer linked to an account: payment orders, invoices, and the
// package purchases and code uses that were paid for, with the name and email
// they were made under (tax law; see the Privacy Policy).

import { and, desc, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { couponRedemptions, expertWaitlist, interviewPackagePurchases, resumes, supportTickets, ticketReplies, user } from "@/db/schema";
import { deleteResumeFile } from "@/lib/storage";
import { sendTemplateEmail } from "@/lib/email-templates";
import { greetingName } from "@/lib/email-templates-model";

export const DELETION_CATEGORY = "deletion";
export const DELETION_SOURCE = "account-deletion";

/** The user's open deletion request (not resolved, not cancelled), if any. */
export async function openDeletionRequest(userId: string) {
  const [t] = await db
    .select({ id: supportTickets.id, number: supportTickets.number, createdAt: supportTickets.createdAt })
    .from(supportTickets)
    .where(
      and(
        eq(supportTickets.userId, userId),
        eq(supportTickets.category, DELETION_CATEGORY),
        ne(supportTickets.status, "resolved"),
        isNull(supportTickets.cancelledAt),
      ),
    );
  return t ?? null;
}

/** When the user last cancelled a deletion request (null = never). */
export async function lastCancelledDeletion(userId: string): Promise<Date | null> {
  const [t] = await db
    .select({ at: supportTickets.cancelledAt })
    .from(supportTickets)
    .where(
      and(
        eq(supportTickets.userId, userId),
        eq(supportTickets.category, DELETION_CATEGORY),
        isNotNull(supportTickets.cancelledAt),
      ),
    )
    .orderBy(desc(supportTickets.cancelledAt))
    .limit(1);
  return t?.at ?? null;
}

export const fmtDay = (d: Date) => d.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });

/** Remove the account and everything in it. Irreversible. */
export async function deleteUserCompletely(userId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const [u] = await db.select({ email: user.email, emailVerified: user.emailVerified, name: user.name }).from(user).where(eq(user.id, userId));
  if (!u) return { ok: false, error: "User not found." };

  const [files, tickets, requested] = await Promise.all([
    db.select({ blobUrl: resumes.blobUrl }).from(resumes).where(eq(resumes.userId, userId)),
    db.select({ id: supportTickets.id, category: supportTickets.category }).from(supportTickets).where(eq(supportTickets.userId, userId)),
    openDeletionRequest(userId),
  ]);
  const keep = tickets.filter((t) => t.category === DELETION_CATEGORY).map((t) => t.id);
  const drop = tickets.filter((t) => t.category !== DELETION_CATEGORY).map((t) => t.id);
  const when = fmtDay(new Date());

  await db.transaction(async (tx) => {
    if (drop.length) await tx.delete(supportTickets).where(inArray(supportTickets.id, drop)); // replies cascade
    if (keep.length) {
      await tx.delete(ticketReplies).where(inArray(ticketReplies.ticketId, keep));
      await tx
        .update(supportTickets)
        .set({
          name: "Deleted user",
          email: "",
          message: `<p>Account and all its data deleted on ${when}.</p>`,
          status: "resolved",
        })
        .where(inArray(supportTickets.id, keep));
    }
    // These rows outlive the account (counts and money records need them), but
    // with no payment behind them there's no reason to keep whose they were.
    const nobody = { userName: "Deleted user", userEmail: "" };
    await tx
      .update(interviewPackagePurchases)
      .set(nobody)
      .where(and(eq(interviewPackagePurchases.userId, userId), isNull(interviewPackagePurchases.paymentOrderId)));
    await tx
      .update(couponRedemptions)
      .set(nobody)
      .where(and(eq(couponRedemptions.userId, userId), isNull(couponRedemptions.paymentOrderId)));
    // People can join the waitlist signed out, so the email counts too, once it's
    // known to be theirs. Waitlist emails are stored in lowercase.
    await tx
      .delete(expertWaitlist)
      .where(u.emailVerified ? or(eq(expertWaitlist.userId, userId), eq(expertWaitlist.email, u.email.trim().toLowerCase())) : eq(expertWaitlist.userId, userId));
    await tx.delete(user).where(eq(user.id, userId)); // cascades all app data
  });

  // Files on disk aren't part of the DB cascade. Best effort — the account is gone.
  await Promise.all(files.map((f) => deleteResumeFile(f.blobUrl)));

  // Final confirmation, for users who asked to be deleted.
  if (requested) {
    // Wording: admin Engagement → Email templates.
    sendTemplateEmail("account_deleted", { to: u.email, values: { user_name: greetingName(u.name) } })
      .catch((e) => console.error("[account-deletion] final email failed:", e instanceof Error ? e.message : e));
  }
  return { ok: true };
}
