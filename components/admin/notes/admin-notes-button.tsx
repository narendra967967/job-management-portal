"use client";

// The admin notepad on phones and tablets (#8): a header button that opens one
// personal note, autosaved. Every admin has one; same storage and limits as the
// user app's notes, but built from the admin's own UI pieces. On desktop it's
// hidden and the floating notepad (admin-notes-floating.tsx) takes over.

import { useState } from "react";
import { NotebookPen } from "lucide-react";
import { NOTES_HEADER_HIDE } from "@/lib/admin/notes-floating";
import { NOTES_MAX, useAdminNotesDoc } from "@/components/admin/notes/use-admin-notes-doc";
import { RichText } from "@/components/admin/ui/rich-text";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { cn } from "@/lib/utils";

export function AdminNotesButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="My notes"
        title="My notes"
        className={cn(
          "ml-auto flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          NOTES_HEADER_HIDE,
        )}
      >
        <NotebookPen className="size-5" aria-hidden />
      </button>
      {open && <AdminNotesDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function AdminNotesDialog({ onClose }: { onClose: () => void }) {
  const doc = useAdminNotesDoc();

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <NotebookPen className="size-4 text-primary" aria-hidden />
            My notes
          </DialogTitle>
        </DialogHeader>

        {!doc.loaded ? (
          <div className="h-72 animate-pulse rounded-lg bg-muted" />
        ) : doc.loadError ? (
          <p className="text-sm text-destructive">{doc.loadError}</p>
        ) : (
          <RichText
            value={doc.html}
            onChange={doc.change}
            placeholder="Write anything…"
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
