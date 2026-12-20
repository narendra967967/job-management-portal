// Interview archive (docs/interview-archive/spec.md): the shapes both sides read.
// Client-safe.

import type { Difficulty } from "@/lib/mock-interviews/model";
import { ticketRef, type TicketStatus } from "@/lib/tickets-model";

export const ARCHIVE_NAME_MAX = 60;
export const RESTORE_NOTE_MAX = 500;

/** One interview inside an archive: enough to recognize it. */
export interface ArchivedInterview {
  id: string;
  role: string;
  category: string;
  difficulty: Difficulty;
  durationMin: number;
  date: string; // ISO
  /** Overall score out of 100; null when it wasn't scored. */
  overall: number | null;
}

export interface InterviewArchive {
  id: string;
  /** What the user called it, or "". */
  name: string;
  archivedAt: string; // ISO
  interviews: ArchivedInterview[];
}

/** The interviews an archive would take now, and the ones it leaves. */
export interface ArchivableState {
  ready: ArchivedInterview[];
  booked: number;
  running: number;
  waiting: number;
}

export type Restored = { at: string; by: "user" } | { at: string; by: "admin"; admin: string; ticket: number; note: string };

export interface AdminArchive extends InterviewArchive {
  user: { id: string; name: string; email: string };
  restored: Restored | null;
}

export type ArchiveState = "archived" | "user" | "admin";
export const stateOf = (a: AdminArchive): ArchiveState => a.restored?.by ?? "archived";

/** A support ticket, as the restore window needs it. */
export interface ArchiveTicket {
  number: number;
  userId: string;
  subject: string;
  status: TicketStatus;
}

export const interviewsText = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "interview" : "interviews"}`;

export const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

/** "TKT-0042", "tkt 42", "#42" or "42" → 42; null when it isn't a ticket ID. */
export function parseTicketId(text: string): number | null {
  const m = /^(?:tkt[\s-]*|#)?0*([1-9]\d{0,8})$/i.exec(text.trim());
  return m ? Number(m[1]) : null;
}

/** The ticket a restore is for, or why this one can't be used. */
export function checkTicket(text: string, userId: string, tickets: ArchiveTicket[]): { ticket: ArchiveTicket } | { error: string } {
  if (!text.trim()) return { error: "Enter the ticket ID." };
  const n = parseTicketId(text);
  if (n === null) return { error: "That isn't a ticket ID. It looks like TKT-0042." };
  const t = tickets.find((x) => x.number === n);
  if (!t) return { error: `There's no ticket ${ticketRef(n)}.` };
  if (t.userId !== userId) return { error: `${ticketRef(n)} was opened by someone else.` };
  return { ticket: t };
}
