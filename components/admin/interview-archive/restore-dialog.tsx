"use client";

// Restoring an archive for a user (docs/interview-archive/spec.md V12): their
// own support ticket is required, a note for other admins isn't.

import { useState } from "react";
import { ArchiveRestore, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { Input } from "@/components/admin/ui/input";
import { RESTORE_NOTE_MAX, checkTicket, interviewsText, type AdminArchive, type ArchiveTicket } from "@/lib/interview-archive/model";
import { TICKET_STATUS_LABELS, ticketRef } from "@/lib/tickets-model";
import { cn } from "@/lib/utils";

const TICKETS_SHOWN = 5;

export function RestoreDialog({
  archive: a,
  tickets,
  onClose,
  onRestore,
}: {
  archive: AdminArchive;
  tickets: ArchiveTicket[];
  onClose: () => void;
  onRestore: (ticket: number, note: string) => void;
}) {
  const [id, setId] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const result = checkTicket(id, a.user.id, tickets);
  const ticket = "ticket" in result ? result.ticket : null;
  // Not while the box is still empty, until they press Restore.
  const error = "error" in result && (tried || id.trim()) ? result.error : "";
  const theirs = tickets.filter((t) => t.userId === a.user.id).sort((x, y) => y.number - x.number);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (ticket) onRestore(ticket.number, note.trim());
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="pr-8">Restore {interviewsText(a.interviews.length)}?</DialogTitle>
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
                  {ticket.subject} ({TICKET_STATUS_LABELS[ticket.status]})
                </span>
              ) : (
                error
              )}
            </p>
            {theirs.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Their tickets</span>
                {theirs.slice(0, TICKETS_SHOWN).map((t) => (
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
              onChange={(e) => setNote(e.target.value.slice(0, RESTORE_NOTE_MAX))}
              rows={3}
              className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">
              <ArchiveRestore className="size-4" /> Restore
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
