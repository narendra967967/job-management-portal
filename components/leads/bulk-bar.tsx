"use client";

// The Select bar on Leads and the board: with leads ticked, Shortlist,
// Discard or Close them in one go. "Select all" takes every lead the current
// filters show, across pages. Big batches and anything that would cancel
// follow-ups ask first; the result toast has Undo.

import { useMemo, useState } from "react";
import { Archive, Check, ListChecks, Star, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { CloseOutcomeDialog } from "@/components/leads/close-outcome-dialog";
import { bulkSetLeadStatus, useReminders, type BulkMove } from "@/lib/mock-store";
import { CLOSE_OUTCOME_LABELS, isJobOpen, type CloseOutcome, type JobLead } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Ask before moving more than this many at once. */
const CONFIRM_OVER = 10;

// "Move to" buttons: small on larger screens, 44 px tall on phones (touch
// targets), each in the color of the stage it moves leads to.
const MOVE_BTN = "h-11 min-w-0 gap-1.5 px-2 text-xs font-medium sm:h-8 sm:px-2.5 [&_svg]:size-3.5";
const MOVE_COLOR: Record<BulkMove, string> = {
  shortlisted: "border-transparent bg-status-shortlisted text-status-shortlisted-foreground hover:bg-status-shortlisted/80",
  discarded: "border-transparent bg-status-discarded text-status-discarded-foreground hover:bg-status-discarded/80",
  closed: "border-transparent bg-status-closed text-status-closed-foreground hover:bg-status-closed/80",
};

/** How many leads a button will move, from tablet width up. */
function MoveCount({ n }: { n: number }) {
  return (
    <span className="hidden min-w-4 rounded-full bg-black/10 px-1.5 text-[10px] leading-4 font-semibold tabular-nums sm:inline-block">
      {n}
    </span>
  );
}

/** The "Bulk move" button that turns select mode on and off. */
export function SelectToggle({ on, onChange, className }: { on: boolean; onChange: (on: boolean) => void; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      title={on ? "Stop selecting leads" : "Tick several leads, then move them to another stage together"}
      className={cn(
        "inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-sm font-medium shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        on ? "border-primary/40 bg-primary/10 text-primary" : "bg-card hover:bg-muted",
        className,
      )}
    >
      <ListChecks className="size-4" aria-hidden />
      {on ? "Done" : "Bulk move"}
    </button>
  );
}

/** Square tick box, shared by the list and board cards. */
export function SelectBox({ checked }: { checked: boolean }) {
  return (
    <span
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded border transition-colors",
        checked ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card",
      )}
    >
      {checked && <Check className="size-3.5" aria-hidden />}
    </span>
  );
}

export function BulkBar({
  selected,
  selectable,
  onSelectAll,
  onClear,
  onDone,
}: {
  /** The ticked leads. */
  selected: JobLead[];
  /** Everything the current filters show: what "Select all" ticks. */
  selectable: JobLead[];
  onSelectAll: () => void;
  onClear: () => void;
  /** Called after a move went through: clear the ticks. */
  onDone: () => void;
}) {
  const reminders = useReminders();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [closing, setClosing] = useState(false);
  const [busy, setBusy] = useState(false);

  const count = selected.length;
  const newCount = selected.filter((l) => l.status === "new").length;
  const openCount = selected.filter((l) => isJobOpen(l.status)).length;
  const allSelected = selectable.length > 0 && count === selectable.length;
  const withFollowUps = useMemo(() => {
    const ids = new Set(selected.map((l) => l.id));
    return new Set(reminders.filter((r) => r.outcome === "pending" && ids.has(r.leadId)).map((r) => r.leadId)).size;
  }, [selected, reminders]);

  async function run(status: BulkMove, outcome: CloseOutcome | null = null) {
    const targets = status === "shortlisted" ? selected.filter((l) => l.status === "new") : selected.filter((l) => isJobOpen(l.status));
    if (targets.length === 0) return;
    const n = targets.length;
    const ending = status !== "shortlisted";
    const cancels = ending && withFollowUps > 0;
    if (n > CONFIRM_OVER || cancels) {
      const verb = status === "shortlisted" ? "Shortlist" : status === "discarded" ? "Discard" : "Close";
      const where =
        status === "shortlisted"
          ? "They move to Shortlisted."
          : status === "discarded"
            ? "They move to Archive, where you can reopen any of them."
            : `They're closed as "${outcome ? CLOSE_OUTCOME_LABELS[outcome] : ""}" and move to Archive.`;
      const followUps = cancels
        ? ` ${withFollowUps === 1 ? "One of them has" : `${withFollowUps} of them have`} pending follow-ups, which will be canceled; Undo can't bring those back.`
        : " You can undo this right after.";
      const ok = await confirm({
        title: `${verb} ${n} ${n === 1 ? "lead" : "leads"}?`,
        description: where + followUps,
        confirmLabel: `${verb} ${n}`,
        destructive: ending,
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      if (await bulkSetLeadStatus(targets.map((l) => l.id), status, outcome)) onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div
        role="toolbar"
        aria-label="Selected leads"
        className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-primary/30 bg-card/95 px-3 py-2 shadow-md backdrop-blur"
      >
        <button
          type="button"
          onClick={allSelected ? onClear : onSelectAll}
          disabled={selectable.length === 0}
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50 sm:min-h-9"
        >
          <SelectBox checked={allSelected} />
          {allSelected ? "Clear selection" : `Select all (${selectable.length})`}
        </button>
        <span role="status" className="text-xs text-muted-foreground tabular-nums">
          {count === 0 ? "Tick leads to move them together" : `${count} selected`}
        </span>
        <div role="group" aria-labelledby="bulk-move-to" className="flex w-full flex-col gap-1.5 sm:ml-auto sm:w-auto sm:flex-row sm:items-center sm:gap-2">
          <span id="bulk-move-to" className="text-xs font-medium text-muted-foreground">
            Move to
          </span>
          <div className="grid grid-cols-3 gap-2 sm:flex">
            <Button variant="outline" className={cn(MOVE_BTN, MOVE_COLOR.shortlisted)} disabled={busy || newCount === 0} onClick={() => void run("shortlisted")} title="Move the selected New leads to Shortlisted">
              <Star aria-hidden />
              Shortlisted
              {newCount > 0 && <MoveCount n={newCount} />}
            </Button>
            <Button variant="outline" className={cn(MOVE_BTN, MOVE_COLOR.discarded)} disabled={busy || openCount === 0} onClick={() => void run("discarded")} title="Discard the selected leads (they move to Archive)">
              <Archive aria-hidden />
              Discarded
              {openCount > 0 && <MoveCount n={openCount} />}
            </Button>
            <Button variant="outline" className={cn(MOVE_BTN, MOVE_COLOR.closed)} disabled={busy || openCount === 0} onClick={() => setClosing(true)} title="Close the selected jobs (asks how they ended)">
              <XCircle aria-hidden />
              Closed
              {openCount > 0 && <MoveCount n={openCount} />}
            </Button>
          </div>
        </div>
      </div>

      <CloseOutcomeDialog
        open={closing}
        title={`Close ${openCount} ${openCount === 1 ? "job" : "jobs"}`}
        description="How did they end? The same outcome goes on each one."
        onCancel={() => setClosing(false)}
        onPick={(o) => {
          setClosing(false);
          void run("closed", o);
        }}
      />
      {confirmDialog}
    </>
  );
}
