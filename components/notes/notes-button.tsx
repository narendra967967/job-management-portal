"use client";

// The notepad on phones and tablets (#8, premium): a header button that opens
// one personal note, saved as rich text with autosave. On desktop it's hidden
// and the floating notepad (notes-floating.tsx) takes over. Users whose plan
// doesn't include Notes see a lock; opening it explains the feature and offers
// the upgrade request.

import { useState } from "react";
import { Lock, NotebookPen } from "lucide-react";
import { useFeatures } from "@/lib/mock-store";
import { NOTES_HEADER_HIDE } from "@/lib/notes-floating";
import { NOTES_MAX, useNotesDoc } from "@/components/notes/use-notes-doc";
import { PremiumLockedDialog } from "@/components/premium/premium-locked-dialog";
import { RichText } from "@/components/ui/rich-text";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function NotesButton() {
  const { notes: hasNotes } = useFeatures();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        data-tour="notes"
        onClick={() => setOpen(true)}
        aria-label={hasNotes ? "My notes" : "My notes (not on your plan)"}
        title={hasNotes ? "My notes" : "Notes are on higher plans"}
        className={cn(
          "relative flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:size-10",
          NOTES_HEADER_HIDE,
        )}
      >
        <NotebookPen className="size-5" aria-hidden />
        {!hasNotes && (
          <span className="absolute right-1 bottom-1 flex size-4 items-center justify-center rounded-full bg-card ring-1 ring-border">
            <Lock className="size-2.5" aria-hidden />
          </span>
        )}
      </button>
      {open &&
        (hasNotes ? (
          <NotesDialog onClose={() => setOpen(false)} />
        ) : (
          <PremiumLockedDialog
            feature="Notes"
            description="Keep a private notepad right inside Jobtiva: interview prep, questions to ask and follow-up ideas, always one click away."
            onClose={() => setOpen(false)}
          />
        ))}
    </>
  );
}

function NotesDialog({ onClose }: { onClose: () => void }) {
  const doc = useNotesDoc();

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <NotebookPen className="size-4 text-primary" aria-hidden />
            My notes
          </DialogTitle>
          <DialogDescription>Only you can see this. It saves as you type.</DialogDescription>
        </DialogHeader>

        {!doc.loaded ? (
          <div className="h-72 animate-pulse rounded-lg bg-muted" />
        ) : doc.loadError ? (
          <p className="text-sm text-destructive">{doc.loadError}</p>
        ) : (
          <RichText
            value={doc.html}
            onChange={doc.change}
            placeholder="Write anything: prep notes, questions to ask, salary thoughts…"
            ariaLabel="My notes"
            editorClassName="h-[50vh] min-h-48 overflow-y-auto sm:h-80"
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span role="status" className={cn(doc.state === "error" ? "text-destructive" : "text-muted-foreground")}>
            {doc.status}
          </span>
          <span className={cn("tabular-nums", doc.over ? "font-medium text-destructive" : "text-muted-foreground")}>
            {doc.chars.toLocaleString("en-IN")} / {NOTES_MAX.toLocaleString("en-IN")}
          </span>
        </div>
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => void doc.save()}
            disabled={!doc.loaded || !!doc.loadError || doc.over || doc.state === "saving" || doc.state === "saved" || doc.state === "idle"}
          >
            Save now
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
