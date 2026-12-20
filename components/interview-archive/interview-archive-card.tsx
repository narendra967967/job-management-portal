"use client";

// Settings → Account → Interview archive (docs/interview-archive/spec.md): clear
// the finished interviews from the user's own screens as one group, and bring a
// group back. Nothing is deleted.

import { useCallback, useEffect, useState } from "react";
import { Archive, ArchiveRestore, Eye, Loader2 } from "lucide-react";
import { archiveInterviewsAction, getInterviewArchivesAction, interviewArchiveContentsAction, restoreInterviewArchivesAction } from "@/actions/interview-archive";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { BulkBar, RowActions, RowCheckbox, SelectAllCheckbox, TableBox, TablePagination, usePagination, useRowSelection } from "@/components/ui/data-table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { InfoTip } from "@/components/ui/info-tip";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { LevelTag, bandTone } from "@/components/mock-interviews/visual-kit";
import { ARCHIVE_NAME_MAX, interviewsText, longDate, scoreText, type ArchiveCounts, type ArchivedInterview, type ArchiveScreen, type ArchiveSummary } from "@/lib/interview-archive/model";
import { refreshWorkspace } from "@/lib/mock-store";
import { shortDate } from "@/lib/mock-interviews/model";
import { cn } from "@/lib/utils";

const nameOf = (a: ArchiveSummary) => a.name || "Interviews";
const FAILED = { ok: false as const, error: "Check your connection and try again." };

export function InterviewArchiveCard() {
  const [screen, setScreen] = useState<ArchiveScreen | null>(null);
  const [failed, setFailed] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [viewing, setViewing] = useState<ArchiveSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirm();
  const archives = screen?.archives ?? [];
  const selection = useRowSelection(archives.map((a) => a.id));
  const paging = usePagination(archives, "");

  const load = useCallback(() => {
    setFailed(false);
    getInterviewArchivesAction()
      .then(setScreen)
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  function changed(next: ArchiveScreen) {
    setScreen(next);
    // The practice shown on leads comes with the workspace.
    void refreshWorkspace().catch(() => {});
  }

  async function archive(name: string): Promise<string | null> {
    const r = await archiveInterviewsAction(name).catch(() => FAILED);
    if (!r.ok) return r.error;
    changed(r.screen);
    setArchiving(false);
    toast.success(`${interviewsText(r.interviews)} archived`);
    return null;
  }

  async function restore(list: ArchiveSummary[]) {
    setViewing(null);
    const n = list.reduce((sum, a) => sum + a.count, 0);
    const what = list.length > 1 ? `Their ${interviewsText(n)} go` : n === 1 ? "It goes" : "They go";
    const ok = await confirm({
      title: list.length > 1 ? `Restore ${list.length} archives?` : `Restore ${interviewsText(n)}?`,
      description: `${what} back to your history, performance and leads.`,
      confirmLabel: "Restore",
    });
    if (!ok) return;
    setBusy(true);
    const r = await restoreInterviewArchivesAction(list.map((a) => a.id)).catch(() => FAILED);
    setBusy(false);
    if (!r.ok) return toast.error("Not restored", r.error);
    selection.clear();
    changed(r.screen);
    toast.success(`${interviewsText(r.interviews)} restored`);
  }

  // Nothing to archive and AI interviews aren't open: no need to mention it.
  if (screen && !screen.shown) return null;

  return (
    <section aria-busy={!screen && !failed} className="rounded-2xl border bg-card p-4 md:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="flex items-center gap-1.5 text-sm font-medium">
          <Archive className="size-4 text-primary" aria-hidden />
          Interview archive
          <InfoTip label="About the interview archive">
            Archiving clears your finished interviews from your history, performance and leads, so you can start fresh. Nothing is deleted.
          </InfoTip>
        </h2>
        {screen ? (
          <Button variant="outline" onClick={() => setArchiving(true)} className="h-11 shrink-0 sm:h-9">
            <Archive className="size-4" aria-hidden />
            Archive my interviews
          </Button>
        ) : failed ? (
          <Button variant="outline" onClick={load} className="h-11 shrink-0 sm:h-9">
            Try again
          </Button>
        ) : (
          <span className="h-11 w-48 animate-pulse rounded-lg bg-muted/40 sm:h-9" aria-hidden />
        )}
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          Your archives couldn&apos;t be loaded.
        </p>
      )}

      {archives.length > 0 && (
        <div className="mt-4 space-y-3">
          <BulkBar selection={selection}>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void restore(archives.filter((a) => selection.isSelected(a.id)))}>
              <ArchiveRestore className="size-4" aria-hidden />
              Restore
            </Button>
          </BulkBar>
          <TableBox minWidth={600}>
            <thead className="border-b bg-white/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="w-10 px-3 py-2">
                  <SelectAllCheckbox selection={selection} />
                </th>
                <th className="px-3 py-2 font-medium">Archive</th>
                <th className="px-3 py-2 font-medium">Interviews</th>
                <th className="px-3 py-2 font-medium">Archived on</th>
                <th className="w-44 px-3 py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {paging.paged.map((a) => (
                <tr key={a.id} className={cn(selection.isSelected(a.id) && "bg-primary/5")}>
                  <td className="px-3 py-2">
                    <RowCheckbox selection={selection} id={a.id} label={nameOf(a)} />
                  </td>
                  <td className="max-w-[16rem] px-3 py-2 font-medium break-words">{nameOf(a)}</td>
                  <td className="px-3 py-2 tabular-nums">{a.count}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{longDate(a.archivedAt)}</td>
                  <td className="px-3 py-1.5">
                    <span className="flex items-center justify-end gap-1">
                      <Button variant="outline" disabled={busy} onClick={() => void restore([a])} className="h-11 sm:h-8">
                        <ArchiveRestore className="size-4" aria-hidden />
                        Restore
                      </Button>
                      <RowActions label={nameOf(a)}>
                        <DropdownMenuItem onClick={() => setViewing(a)}>
                          <Eye className="size-4" aria-hidden />
                          See interviews
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => void restore([a])}>
                          <ArchiveRestore className="size-4" aria-hidden />
                          Restore
                        </DropdownMenuItem>
                      </RowActions>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableBox>
          <TablePagination paging={paging} />
        </div>
      )}

      {archiving && screen && <ArchiveDialog counts={screen.counts} onClose={() => setArchiving(false)} onArchive={archive} />}
      {viewing && <ContentsDialog key={viewing.id} archive={viewing} onClose={() => setViewing(null)} onRestore={() => void restore([viewing])} />}
      {dialog}
    </section>
  );
}

function ArchiveDialog({ counts, onClose, onArchive }: { counts: ArchiveCounts; onClose: () => void; onArchive: (name: string) => Promise<string | null> }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const n = counts.ready;
  const stays = [
    ...(counts.booked ? [`${interviewsText(counts.booked)} you've booked and not taken`] : []),
    ...(counts.running ? [`${interviewsText(counts.running)} under way`] : []),
    ...(counts.waiting ? [`${interviewsText(counts.waiting)} waiting for a report`] : []),
  ];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!n || busy) return;
    setBusy(true);
    setError("");
    const problem = await onArchive(name);
    // On success this window is gone.
    if (problem) {
      setError(problem);
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{n ? `Archive ${interviewsText(n)}?` : "Nothing to archive"}</DialogTitle>
            <DialogDescription>
              {n ? "Your history and performance start fresh. You can restore them at any time." : "You have no finished interviews right now."}
            </DialogDescription>
          </DialogHeader>
          {n > 0 && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Name (optional)</span>
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={ARCHIVE_NAME_MAX} placeholder="Product manager search" className="h-11 sm:h-9" />
            </label>
          )}
          {stays.length > 0 && (
            <div className="rounded-xl border bg-white/50 p-3 text-sm">
              <p className="font-medium">Not archived</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-muted-foreground">
                {stays.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          {n > 0 && <p className="text-xs text-muted-foreground">Archived interviews still count toward your plan.</p>}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              {n ? "Cancel" : "Close"}
            </Button>
            {n > 0 && (
              <Button type="submit" disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Archive className="size-4" aria-hidden />}
                Archive
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ContentsDialog({ archive: a, onClose, onRestore }: { archive: ArchiveSummary; onClose: () => void; onRestore: () => void }) {
  const [list, setList] = useState<ArchivedInterview[] | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    interviewArchiveContentsAction(a.id)
      .then((r) => alive && setList(r))
      .catch(() => alive && setList(null));
    return () => {
      alive = false;
    };
  }, [a.id]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="pr-8 break-words">{nameOf(a)}</DialogTitle>
          <DialogDescription>Archived on {longDate(a.archivedAt)}</DialogDescription>
        </DialogHeader>
        {list === undefined ? (
          <div className="h-40 animate-pulse rounded-xl bg-muted/40" role="status" aria-label="Loading the interviews" />
        ) : list === null ? (
          <p role="alert" className="text-sm text-destructive">
            These interviews couldn&apos;t be loaded. Close this and try again.
          </p>
        ) : (
          <TableBox minWidth={460}>
            <thead className="border-b bg-white/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Interview</th>
                <th className="px-3 py-2 font-medium">Level</th>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 text-right font-medium">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.map((i) => (
                <tr key={i.id}>
                  <td className="px-3 py-2">
                    <span className="block font-medium break-words">{i.role}</span>
                    <span className="text-xs text-muted-foreground">{i.category}</span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <LevelTag level={i.difficulty} />
                    <span className="ml-1.5 text-xs text-muted-foreground">{i.durationMin} min</span>
                  </td>
                  <td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground">{shortDate(i.date)}</td>
                  <td className={cn("px-3 py-2 text-right whitespace-nowrap tabular-nums", i.overall === null ? "text-xs text-muted-foreground" : cn("font-semibold", bandTone(i.overall).text))}>{scoreText(i)}</td>
                </tr>
              ))}
            </tbody>
          </TableBox>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={onRestore}>
            <ArchiveRestore className="size-4" aria-hidden />
            Restore
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
