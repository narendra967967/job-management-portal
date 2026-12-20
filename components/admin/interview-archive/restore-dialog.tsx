"use client";

// Restoring an archive for its user (docs/interview-archive/spec.md V12): their
// own support ticket is required, a note for other admins isn't. The ticket is
// looked up as it's typed, and checked again when restoring.

import { useEffect, useState } from "react";
import { ArchiveRestore, CheckCircle2, Loader2 } from "lucide-react";
import { checkRestoreTicketAction, restoreInterviewArchiveAction, restoreTicketsAction } from "@/actions/admin-interview-archives";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { Input } from "@/components/admin/ui/input";
import { RESTORE_NOTE_MAX, interviewsText, parseTicketId, type AdminArchiveSummary, type ArchiveTicket } from "@/lib/interview-archive/model";
import { TICKET_STATUS_LABELS, ticketRef } from "@/lib/tickets-model";
import { cn } from "@/lib/utils";

/** Long enough not to look up every digit on the way to the whole number. */
const LOOKUP_AFTER_MS = 400;

export function RestoreDialog({ archive: a, onClose, onRestored }: { archive: AdminArchiveSummary; onClose: () => void; onRestored: (interviews: number) => void }) {
  const [tickets, setTickets] = useState<ArchiveTicket[] | null>(null);
  const [id, setId] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  // What the server said about a ticket ID, and for which text, so an old answer never shows.
  const [looked, setLooked] = useState<{ text: string; ticket?: ArchiveTicket; error?: string } | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let alive = true;
    restoreTicketsAction(a.user.id)
      .then((t) => alive && setTickets(t))
      .catch(() => alive && setTickets([]));
    return () => {
      alive = false;
    };
  }, [a.user.id]);

  const text = id.trim();
  const known = tickets?.find((t) => t.number === parseTicketId(text));
  const answer = looked?.text === text ? looked : null;
  const ticket = known ?? answer?.ticket;
  const error = ticket ? "" : (answer?.error ?? "");

  useEffect(() => {
    if (!text || known) return;
    let alive = true;
    const timer = setTimeout(() => {
      checkRestoreTicketAction({ user: a.user.id, ticket: text })
        .then((r) => alive && setLooked({ text, ...r }))
        .catch(() => {});
    }, LOOKUP_AFTER_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [text, known, a.user.id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setProblem("");
    if (!text) return setLooked({ text, error: "Enter the ticket ID." });
    setBusy(true);
    const r = await restoreInterviewArchiveAction({ archiveId: a.id, ticket: text, note }).catch(() => ({ ok: false as const, error: "Check your connection and try again.", field: undefined }));
    if (r.ok) return onRestored(r.interviews);
    setBusy(false);
    if (r.field === "ticket") setLooked({ text, error: r.error });
    else setProblem(r.error);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="pr-8">Restore {interviewsText(a.count)}?</DialogTitle>
            <DialogDescription className="break-words">
              {a.user.name}, {a.user.email}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <label htmlFor="restore-ticket" className="block text-xs text-muted-foreground">
              Ticket ID
            </label>
            <Input
              id="restore-ticket"
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="TKT-0042"
              autoComplete="off"
              maxLength={20}
              aria-invalid={!!error}
              aria-describedby="restore-ticket-result"
              className="h-11 sm:h-9"
            />
            <p id="restore-ticket-result" role="status" className={cn("text-xs", ticket ? "text-emerald-700" : "text-destructive")}>
              {ticket ? (
                <span className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-px size-3.5 shrink-0" aria-hidden />
                  <span className="min-w-0 break-words">
                    {ticket.subject} ({TICKET_STATUS_LABELS[ticket.status]})
                  </span>
                </span>
              ) : (
                error
              )}
            </p>
            {tickets === null ? null : tickets.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Their tickets</span>
                {tickets.map((t) => (
                  <button
                    key={t.number}
                    type="button"
                    title={t.subject}
                    onClick={() => setId(ticketRef(t.number))}
                    className="min-h-11 rounded-full border px-3 text-xs font-medium hover:border-primary hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:min-h-7"
                  >
                    {ticketRef(t.number)}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-amber-800">This user has no tickets. Ask them to open one first.</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="restore-note" className="block text-xs text-muted-foreground">
              Note (optional, only admins see it)
            </label>
            <textarea
              id="restore-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={RESTORE_NOTE_MAX}
              rows={3}
              className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>

          {problem && (
            <p role="alert" className="text-xs text-destructive">
              {problem}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ArchiveRestore className="size-4" aria-hidden />} Restore
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
