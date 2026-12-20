"use client";

// Settings → Account → Interview archive (docs/interview-archive/spec.md): clear
// the interviews from the user's own screens as one group, and bring a group
// back. Nothing is deleted. Step 1: runs on sample data, kept in this component.

import { useState } from "react";
import { Archive, ArchiveRestore, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { BulkBar, RowActions, RowCheckbox, SelectAllCheckbox, TableBox, TablePagination, usePagination, useRowSelection } from "@/components/ui/data-table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { InfoTip } from "@/components/ui/info-tip";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { LevelTag, bandTone } from "@/components/mock-interviews/visual-kit";
import { ARCHIVE_NAME_MAX, interviewsText, longDate, type ArchivableState, type InterviewArchive } from "@/lib/interview-archive/model";
import { SAMPLE_ARCHIVES, SAMPLE_READY } from "@/lib/interview-archive/sample";
import { shortDate } from "@/lib/mock-interviews/model";
import { useMounted } from "@/lib/use-mounted";
import { cn } from "@/lib/utils";

const nameOf = (a: InterviewArchive) => a.name || "Interviews";

export function InterviewArchiveCard() {
  const mounted = useMounted();
  const [archives, setArchives] = useState<InterviewArchive[]>(SAMPLE_ARCHIVES);
  const [state, setState] = useState<ArchivableState>(SAMPLE_READY);
  const [archiving, setArchiving] = useState(false);
  const [viewing, setViewing] = useState<InterviewArchive | null>(null);
  const { confirm, dialog } = useConfirm();
  const selection = useRowSelection(archives.map((a) => a.id));
  const paging = usePagination(archives, "");

  function archive(name: string) {
    setArchives((list) => [{ id: `new-${list.length}-${Date.now()}`, name, archivedAt: new Date().toISOString(), interviews: state.ready }, ...list]);
    setState((s) => ({ ...s, ready: [] }));
    setArchiving(false);
    toast.success(`${interviewsText(state.ready.length)} archived`);
  }

  async function restore(list: InterviewArchive[]) {
    const n = list.reduce((sum, a) => sum + a.interviews.length, 0);
    const what = list.length > 1 ? `Their ${interviewsText(n)} go` : n === 1 ? "It goes" : "They go";
    const ok = await confirm({
      title: list.length > 1 ? `Restore ${list.length} archives?` : `Restore ${interviewsText(n)}?`,
      description: `${what} back to your history, performance and leads.`,
      confirmLabel: "Restore",
    });
    if (!ok) return;
    const ids = new Set(list.map((a) => a.id));
    setArchives((all) => all.filter((a) => !ids.has(a.id)));
    setState((s) => ({ ...s, ready: [...s.ready, ...list.flatMap((a) => a.interviews)] }));
    selection.clear();
    setViewing(null);
    toast.success(`${interviewsText(n)} restored`);
  }

  return (
    <section className="rounded-2xl border bg-card p-4 md:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="flex items-center gap-1.5 text-sm font-medium">
          <Archive className="size-4 text-primary" aria-hidden />
          Interview archive
          <InfoTip label="About the interview archive">
            Archiving clears your finished interviews from your history, performance and leads, so you can start fresh. Nothing is deleted.
          </InfoTip>
        </h2>
        <Button variant="outline" onClick={() => setArchiving(true)} className="h-11 shrink-0 sm:h-9">
          <Archive className="size-4" aria-hidden />
          Archive my interviews
        </Button>
      </div>

      {archives.length > 0 && (
        <div className="mt-4 space-y-3">
          <BulkBar selection={selection}>
            <Button variant="outline" size="sm" onClick={() => void restore(archives.filter((a) => selection.isSelected(a.id)))}>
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
                  <td className="px-3 py-2 tabular-nums">{a.interviews.length}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{mounted ? longDate(a.archivedAt) : ""}</td>
                  <td className="px-3 py-1.5">
                    <span className="flex items-center justify-end gap-1">
                      <Button variant="outline" onClick={() => void restore([a])} className="h-11 sm:h-8">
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

      {archiving && <ArchiveDialog state={state} onClose={() => setArchiving(false)} onArchive={archive} />}
      <ContentsDialog archive={viewing} onClose={() => setViewing(null)} onRestore={(a) => void restore([a])} />
      {dialog}
    </section>
  );
}

function ArchiveDialog({ state, onClose, onArchive }: { state: ArchivableState; onClose: () => void; onArchive: (name: string) => void }) {
  const [name, setName] = useState("");
  const n = state.ready.length;
  const stays = [
    ...(state.booked ? [`${interviewsText(state.booked)} you've booked and not taken`] : []),
    ...(state.running ? [`${interviewsText(state.running)} under way`] : []),
    ...(state.waiting ? [`${interviewsText(state.waiting)} waiting for a report`] : []),
  ];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{n ? `Archive ${interviewsText(n)}?` : "Nothing to archive"}</DialogTitle>
          <DialogDescription>
            {n ? "Your history and performance start fresh. You can restore them at any time." : "You have no finished interviews right now."}
          </DialogDescription>
        </DialogHeader>
        {n > 0 && (
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">Name (optional)</span>
            <Input value={name} onChange={(e) => setName(e.target.value.slice(0, ARCHIVE_NAME_MAX))} placeholder="Product manager search" className="h-11 sm:h-9" />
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
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {n ? "Cancel" : "Close"}
          </Button>
          {n > 0 && (
            <Button onClick={() => onArchive(name.trim())}>
              <Archive className="size-4" aria-hidden />
              Archive
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ContentsDialog({ archive: a, onClose, onRestore }: { archive: InterviewArchive | null; onClose: () => void; onRestore: (a: InterviewArchive) => void }) {
  return (
    <Dialog open={a !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        {a && (
          <>
            <DialogHeader>
              <DialogTitle>{nameOf(a)}</DialogTitle>
              <DialogDescription>Archived on {longDate(a.archivedAt)}</DialogDescription>
            </DialogHeader>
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
                {a.interviews.map((i) => (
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
                    <td className={cn("px-3 py-2 text-right font-semibold tabular-nums", i.overall !== null && bandTone(i.overall).text)}>
                      {i.overall ?? <span className="text-xs font-normal text-muted-foreground">Not scored</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableBox>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
              <Button onClick={() => onRestore(a)}>
                <ArchiveRestore className="size-4" aria-hidden />
                Restore
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
