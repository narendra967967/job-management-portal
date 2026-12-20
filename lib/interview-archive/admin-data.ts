import "server-only";

// Interview archive, admin's side (docs/interview-archive/spec.md V11–V13, V16):
// the latest archives or one user's, and restoring one for a user who asked in
// a support ticket. Callers check for an admin first.

import { and, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { interviewArchives, supportTickets, user } from "@/db/schema";
import { createNotification } from "@/lib/notifications";
import { ticketRef } from "@/lib/tickets-model";
import { unarchive } from "./data";
import { ADMIN_LATEST, RESTORE_NOTE_MAX, checkTicket, interviewsText, parseTicketId, type AdminArchiveSummary, type ArchiveState, type ArchiveTicket, type PersonQuery, type Restored } from "./model";

/** Far more than one person could have; it only keeps a mistake from loading everything. */
const ONE_PERSON_MAX = 1000;

const STATE_IS: Record<ArchiveState, SQL> = {
  archived: isNull(interviewArchives.restoredBy),
  user: eq(interviewArchives.restoredBy, "user"),
  admin: eq(interviewArchives.restoredBy, "admin"),
};

/** The latest archives, or every one of the person's. */
export async function adminArchives(opts: { person?: PersonQuery | null; state?: ArchiveState | null } = {}): Promise<AdminArchiveSummary[]> {
  const { person, state } = opts;
  const who = person
    ? "email" in person
      ? eq(user.email, person.email)
      : // Written exactly as user_mobile_digits_idx has it, or the index isn't used.
        sql`right(regexp_replace(${user.mobile}, '[^0-9]', '', 'g'), 10) = ${person.mobile}`
    : undefined;
  const rows = await db
    .select({
      a: interviewArchives,
      count: sql<number>`cardinality(${interviewArchives.interviewIds})`,
      name: user.name,
      email: user.email,
      mobile: user.mobile,
    })
    .from(interviewArchives)
    .innerJoin(user, eq(user.id, interviewArchives.userId))
    .where(and(who, state ? STATE_IS[state] : undefined))
    .orderBy(desc(interviewArchives.archivedAt))
    .limit(person ? ONE_PERSON_MAX : ADMIN_LATEST);
  return rows.map(({ a, count, name, email, mobile }) => ({
    id: a.id,
    name: a.name,
    archivedAt: a.archivedAt.toISOString(),
    count,
    user: { id: a.userId, name, email, mobile: mobile ?? "" },
    restored: toRestored(a),
  }));
}

function toRestored(a: typeof interviewArchives.$inferSelect): Restored | null {
  if (!a.restoredAt) return null;
  const at = a.restoredAt.toISOString();
  return a.restoredBy === "admin" ? { at, by: "admin", admin: a.restoredByAdminName, ticket: a.ticketNumber ?? 0, note: a.restoreNote } : { at, by: "user" };
}

const ticketFields = { number: supportTickets.number, userId: supportTickets.userId, subject: supportTickets.subject, status: supportTickets.status };
const toTicket = (t: { number: number; userId: string | null; subject: string; status: ArchiveTicket["status"] }): ArchiveTicket => ({ ...t, userId: t.userId ?? "" });

/** A user's latest tickets, to pick from when restoring for them. */
export async function ticketsForRestore(userId: string, limit = 5): Promise<ArchiveTicket[]> {
  const rows = await db.select(ticketFields).from(supportTickets).where(eq(supportTickets.userId, userId)).orderBy(desc(supportTickets.createdAt)).limit(limit);
  return rows.map(toTicket);
}

/** Whether this ticket ID can be used for this user's archive, as the admin types it. */
export async function findRestoreTicket(text: string, userId: string): Promise<{ ticket: ArchiveTicket } | { error: string }> {
  const n = parseTicketId(text);
  const rows = n === null ? [] : await db.select(ticketFields).from(supportTickets).where(eq(supportTickets.number, n));
  return checkTicket(text, userId, rows.map(toTicket));
}

/**
 * Restore an archive for its user (V12): their own ticket is required. They get
 * a bell notification, since they didn't press the button themselves; the note
 * never reaches them.
 */
export async function restoreForUser(
  adminId: string,
  input: { archiveId: string; ticket: string; note: string },
): Promise<{ ok: true; interviews: number; userName: string } | { ok: false; error: string; field?: "ticket" | "note" }> {
  const note = input.note.trim();
  if (note.length > RESTORE_NOTE_MAX) return { ok: false, error: `Keep the note under ${RESTORE_NOTE_MAX} characters.`, field: "note" };
  const [a] = await db
    .select({ userId: interviewArchives.userId, userName: user.name })
    .from(interviewArchives)
    .innerJoin(user, eq(user.id, interviewArchives.userId))
    .where(eq(interviewArchives.id, input.archiveId));
  if (!a) return { ok: false, error: "That archive no longer exists." };
  const found = await findRestoreTicket(input.ticket, a.userId);
  if ("error" in found) return { ok: false, error: found.error, field: "ticket" };
  const [admin] = await db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, adminId));

  const interviews = await db.transaction(async (tx) => {
    // The guard means the user and an admin restoring at once can't both do it.
    const [mine] = await tx
      .update(interviewArchives)
      .set({
        restoredAt: new Date(),
        restoredBy: "admin",
        restoredByAdminId: adminId,
        restoredByAdminName: admin?.name || admin?.email || "Admin",
        ticketNumber: found.ticket.number,
        restoreNote: note,
      })
      .where(and(eq(interviewArchives.id, input.archiveId), isNull(interviewArchives.restoredAt)))
      .returning({ id: interviewArchives.id, userId: interviewArchives.userId });
    return mine ? unarchive(tx, mine) : null;
  });
  if (interviews === null) return { ok: false, error: "This archive has already been restored." };

  // The restore is done either way.
  await createNotification(a.userId, {
    type: "interviews-restored",
    title: "Your interviews are back",
    body: `We restored ${interviewsText(interviews)} to your dashboard, as you asked in ${ticketRef(found.ticket.number)}.`,
    href: "/mock-interviews/history",
  }).catch((e) => console.error("[interview-archive] notification failed:", e instanceof Error ? e.message : e));
  return { ok: true, interviews, userName: a.userName };
}
