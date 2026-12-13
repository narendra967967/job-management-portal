"use client";

// The import window for anything that travels between environments in an Excel
// file (How-to guides, Email templates). The file is checked first and everything
// it would change is listed; nothing is saved until Import is pressed.

import { useRef, useState } from "react";
import { CheckCircle2, CircleAlert, Download, FileSpreadsheet, Loader2, TriangleAlert, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { toast } from "@/components/admin/ui/toast";
import type { ExcelImportPreview, ExcelImportResult, ExcelImportRow, ExcelPreviewResult } from "@/lib/excel-import-model";
import { cn } from "@/lib/utils";

const KIND: Record<ExcelImportRow["kind"], { label: string; variant: "success" | "warning" | "danger" | "neutral" }> = {
  new: { label: "New", variant: "success" },
  changed: { label: "Changes", variant: "warning" },
  same: { label: "Same", variant: "neutral" },
  skipped: { label: "Left alone", variant: "neutral" },
  problem: { label: "Problem", variant: "danger" },
};
const FILE_MAX = 5 * 1024 * 1024;

export function saveFile(name: string, base64: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

const n = (count: number, what: string) => `${count} ${what}${count === 1 ? "" : "s"}`;

interface Props {
  onClose: () => void;
  /** What's being imported: "guide" or "email". */
  unit: string;
  onPreview: (form: FormData) => Promise<ExcelPreviewResult>;
  onImport: (form: FormData) => Promise<ExcelImportResult>;
  /** After importing: how to get the old ones back, when there's no file to download for it. */
  doneNote?: string;
}

export function ExcelImportDialog({ open, ...props }: Props & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">{open && <Body {...props} />}</DialogContent>
    </Dialog>
  );
}

function Body({ onClose, unit, onPreview, onImport, doneNote }: Props) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ExcelImportPreview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"reading" | "importing" | null>(null);
  const [done, setDone] = useState<{ added: number; updated: number; backup: { name: string; file: string } | null } | null>(null);

  const form = (f: File) => {
    const d = new FormData();
    d.set("file", f);
    return d;
  };

  async function read(f: File | undefined) {
    if (input.current) input.current.value = "";
    if (!f) return;
    setPreview(null);
    setError("");
    setFile(f);
    if (!/\.xlsx$/i.test(f.name)) return setError("Pick an Excel file ending in .xlsx.");
    if (f.size > FILE_MAX) return setError("That file is over 5 MB.");
    setBusy("reading");
    try {
      const r = await onPreview(form(f));
      if (r.ok) setPreview(r.preview);
      else setError(r.error);
    } catch {
      setError("The file couldn't be read. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function run() {
    if (!file) return;
    setBusy("importing");
    setError("");
    try {
      const r = await onImport(form(file));
      if (!r.ok) return setError(r.error);
      setDone(r);
      toast.success(`${unit[0].toUpperCase()}${unit.slice(1)}s imported`);
      router.refresh();
    } catch {
      setError("Nothing was imported. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const count = (k: ExcelImportRow["kind"]) => preview?.rows.filter((r) => r.kind === k).length ?? 0;
  const changes = count("new") + count("changed");
  // What's the same goes in one line under the list, so the changes are easy to find.
  const listed = preview?.rows.filter((r) => r.kind !== "same") ?? [];
  const nothing = !!preview?.ready && changes === 0 && !preview.orderChanges;

  return (
    <>
      <DialogHeader>
        <DialogTitle>Import {unit}s from Excel</DialogTitle>
      </DialogHeader>

      {done ? (
        <div className="space-y-3 text-sm">
          <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-emerald-900">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              {done.added > 0 ? `${n(done.added, unit)} added, ${done.updated} updated.` : `${n(done.updated, unit)} updated.`}
            </span>
          </p>
          {doneNote && done.updated > 0 && <p>{doneNote}</p>}
          {done.backup && (
            <div className="rounded-xl border px-3 py-2.5">
              <p>Want to keep the versions that were replaced? Importing this file puts them back.</p>
              <Button variant="outline" size="sm" className="mt-2 h-11 sm:h-8" onClick={() => saveFile(done.backup!.name, done.backup!.file)}>
                <Download className="size-4" aria-hidden /> Download old versions
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3 text-sm">
          <input ref={input} type="file" accept=".xlsx" className="hidden" aria-label="Excel file" onChange={(e) => void read(e.target.files?.[0])} />
          <button
            type="button"
            disabled={!!busy}
            onClick={() => input.current?.click()}
            className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-left transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
          >
            {busy === "reading" ? <Loader2 className="size-5 shrink-0 animate-spin text-primary motion-reduce:animate-none" aria-hidden /> : <FileSpreadsheet className="size-5 shrink-0 text-primary" aria-hidden />}
            <span className="min-w-0">
              <span className="block truncate font-medium">{busy === "reading" ? "Checking the file…" : (file?.name ?? "Choose an Excel file")}</span>
              <span className="block text-xs text-muted-foreground">{file && busy !== "reading" ? "Tap to choose another" : "The one Export made on the other site. Nothing changes until you press Import."}</span>
            </span>
          </button>

          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-destructive">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {error}
            </p>
          )}

          {preview && (
            <>
              <p className="font-medium">
                {nothing
                  ? count("skipped")
                    ? "There's nothing in this file to import."
                    : `Every ${unit} in this file is already the same here.`
                  : [count("new") && `${count("new")} new`, `${count("changed")} changed`, `${count("same")} the same`, count("skipped") && `${count("skipped")} left alone`, count("problem") && n(count("problem"), "problem")].filter(Boolean).join(", ")}
              </p>
              {!preview.ready && <p className="text-destructive">Fix the rows marked Problem in Excel, save, and choose the file again. Nothing can be imported until then.</p>}
              {listed.length > 0 && (
              <ul className="divide-y rounded-xl border">
                {listed.map((r) => (
                  <li key={`${r.row}-${r.id}`} className="flex items-start gap-3 px-3 py-2.5">
                    <Badge variant={KIND[r.kind].variant} className="mt-0.5 shrink-0">
                      {KIND[r.kind].label}
                    </Badge>
                    <div className="min-w-0 flex-1">
                      <p className={cn("font-medium break-words", r.kind === "skipped" && "text-muted-foreground")}>{r.title}</p>
                      {r.notes.length > 0 && (
                        <p className={cn("text-xs break-words", r.kind === "problem" ? "text-destructive" : "text-muted-foreground")}>
                          {r.kind === "problem" && `Row ${r.row}: `}
                          {r.notes.join(" · ")}
                        </p>
                      )}
                      {r.warning && (
                        <p className="mt-0.5 flex items-start gap-1 text-xs break-words text-amber-800">
                          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                          {r.warning}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              )}
              {count("same") > 0 && !nothing && <p className="text-muted-foreground">The same here already: {preview.rows.filter((r) => r.kind === "same").map((r) => r.title).join(", ")}.</p>}
              {preview.orderChanges && <p>The menu will follow the order of the file.</p>}
              {preview.notInFile.length > 0 && (
                <p className="text-muted-foreground">
                  Not in the file, so left as {preview.notInFile.length === 1 ? "it is" : "they are"}: {preview.notInFile.join(", ")}.
                </p>
              )}
            </>
          )}
        </div>
      )}

      <DialogFooter>
        {done ? (
          <Button className="h-11 sm:h-9" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="outline" className="h-11 sm:h-9" onClick={onClose} disabled={busy === "importing"}>
              Cancel
            </Button>
            <Button className="h-11 sm:h-9" onClick={() => void run()} disabled={!preview?.ready || nothing || !!busy}>
              {busy === "importing" ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Upload className="size-4" aria-hidden />}
              {busy === "importing" ? "Importing…" : changes ? `Import ${n(changes, unit)}` : "Import"}
            </Button>
          </>
        )}
      </DialogFooter>
    </>
  );
}
