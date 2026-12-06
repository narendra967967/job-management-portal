"use client";

// "How did this job end?" picker, shared by the board (a card dropped on the
// Closed column) and the Select bar (closing many leads at once).

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CLOSE_OUTCOME_LABELS, type CloseOutcome } from "@/lib/types";
import { cn } from "@/lib/utils";

// Background colours for the outcome buttons: green = good, red = rejected,
// amber = withdrew, grey = no response, closed tone = position closed.
const OUTCOME_BTN: Record<CloseOutcome, string> = {
  offer:
    "border-transparent bg-status-applied text-status-applied-foreground hover:bg-status-applied/80",
  rejected:
    "border-transparent bg-destructive/10 text-destructive hover:bg-destructive/20",
  withdrawn:
    "border-transparent bg-status-shortlisted text-status-shortlisted-foreground hover:bg-status-shortlisted/80",
  "no-response":
    "border-transparent bg-status-discarded text-status-discarded-foreground hover:bg-status-discarded/80",
  "position-closed":
    "border-transparent bg-status-closed text-status-closed-foreground hover:bg-status-closed/80",
};

export function CloseOutcomeDialog({
  open,
  title,
  description,
  onPick,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  onPick: (outcome: CloseOutcome) => void;
  onCancel: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2 py-1">
          {(Object.keys(CLOSE_OUTCOME_LABELS) as CloseOutcome[]).map((o) => (
            <Button key={o} variant="outline" className={cn("h-11 sm:h-9", OUTCOME_BTN[o], "odd:last:col-span-2")} onClick={() => onPick(o)}>
              {CLOSE_OUTCOME_LABELS[o]}
            </Button>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
