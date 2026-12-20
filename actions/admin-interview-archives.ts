"use server";

// Admin → Mock interviews → Interview archives (docs/interview-archive/spec.md
// V11–V13, V16): look archives up, open one, and restore one for its user with
// their support ticket.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/current-user";
import { adminArchives, findRestoreTicket, restoreForUser, ticketsForRestore } from "@/lib/interview-archive/admin-data";
import { archiveContents } from "@/lib/interview-archive/data";
import { parsePerson, type AdminArchiveSummary, type ArchivedInterview, type ArchiveTicket } from "@/lib/interview-archive/model";

const uuid = z.string().uuid();
const userId = z.string().min(1).max(100);
const ticketText = z.string().max(40);

/** The latest archives, or with `user` (a full email or mobile number) all of theirs. */
export async function findInterviewArchivesAction(input: unknown): Promise<{ ok: true; rows: AdminArchiveSummary[] } | { ok: false; error: string }> {
  await requireAdmin();
  const p = z.object({ user: z.string().max(254), state: z.enum(["all", "archived", "user", "admin"]) }).safeParse(input);
  if (!p.success) return { ok: false, error: "Check the search and try again." };
  const person = p.data.user.trim() ? parsePerson(p.data.user) : null;
  if (person && "error" in person) return { ok: false, error: person.error };
  return { ok: true, rows: await adminArchives({ person, state: p.data.state === "all" ? null : p.data.state }) };
}

export async function adminArchiveContentsAction(id: unknown): Promise<ArchivedInterview[] | null> {
  await requireAdmin();
  const p = uuid.safeParse(id);
  return p.success ? archiveContents(p.data) : null;
}

/** The user's latest tickets, to pick from. */
export async function restoreTicketsAction(user: unknown): Promise<ArchiveTicket[]> {
  await requireAdmin();
  const p = userId.safeParse(user);
  return p.success ? ticketsForRestore(p.data) : [];
}

/** Whether a typed ticket ID is one of this user's. Restoring checks it again. */
export async function checkRestoreTicketAction(input: unknown): Promise<{ ticket: ArchiveTicket } | { error: string }> {
  await requireAdmin();
  const p = z.object({ user: userId, ticket: ticketText }).safeParse(input);
  return p.success ? findRestoreTicket(p.data.ticket, p.data.user) : { error: "That isn't a ticket ID." };
}

export async function restoreInterviewArchiveAction(
  input: unknown,
): Promise<{ ok: true; interviews: number; userName: string } | { ok: false; error: string; field?: "ticket" | "note" }> {
  const adminId = await requireAdmin();
  const p = z.object({ archiveId: uuid, ticket: ticketText, note: z.string().max(2000) }).safeParse(input);
  if (!p.success) return { ok: false, error: "Check the ticket ID and the note." };
  try {
    const r = await restoreForUser(adminId, p.data);
    if (r.ok) revalidatePath("/jmp-admin/mock-interviews", "layout");
    return r;
  } catch (e) {
    console.error("[interview-archive] admin restore failed:", e instanceof Error ? e.message : e);
    return { ok: false, error: "Something went wrong. Nothing was restored. Please try again." };
  }
}
