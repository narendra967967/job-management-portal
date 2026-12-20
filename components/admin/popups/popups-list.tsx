"use client";

// Admin → Engagement → Popups (docs/popups/plan.md): every popup, and the switch
// that stops them all.

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, CircleStop, Copy, Download, Pause, Pencil, Play, Plus, Power, Search, Trash2 } from "lucide-react";
import { deletePopupDraftAction, duplicatePopupAction, endPopupAction, movePopupAction, pausePopupsAction, resumePopupAction, setPopupsOffAction, setPopupsPerVisitAction } from "@/actions/admin-popups";
import { Badge } from "@/components/admin/ui/badge";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { BulkBar, RowActions, RowCheckbox, SelectAllCheckbox, TableBox, TablePagination, tableSelectCls, usePagination, useRowSelection } from "@/components/admin/ui/data-table";
import { DropdownMenuItem } from "@/components/admin/ui/dropdown-menu";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { pick, useInitialQuery, useQuerySync } from "@/lib/admin/url-filters";
import { downloadCsv } from "@/lib/csv";
import { PER_VISIT, POPUP_AREAS, POPUP_STATUS, POPUP_TYPES, type PopupRow, type PopupArea, type PopupStatus } from "@/lib/popups/model";
import { useMounted } from "@/lib/use-mounted";
import { cn, formatDateTime } from "@/lib/utils";

export const STATUS_BADGE: Record<PopupStatus, "success" | "warning" | "neutral" | "danger"> = { active: "success", scheduled: "warning", paused: "neutral", draft: "neutral", ended: "neutral" };
const STATUSES = Object.keys(POPUP_STATUS) as PopupStatus[];
const AREAS = Object.keys(POPUP_AREAS) as PopupArea[];
const whole = (n: number) => n.toLocaleString("en-IN");
const rate = (p: PopupRow) => (p.shown ? `${((p.clicked / p.shown) * 100).toFixed(1)}%` : "–");
const canPause = (p: PopupRow) => p.status === "active" || p.status === "scheduled";

export function PopupsList({ popups, allOff, perVisit }: { popups: PopupRow[]; allOff: boolean; perVisit: number }) {
  const router = useRouter();
  const mounted = useMounted();
  const sp = useInitialQuery();
  const [busy, start] = useTransition();
  const [query, setQuery] = useState(sp.get("q") ?? "");
  const [status, setStatus] = useState<"all" | PopupStatus>(() => pick(sp.get("status"), ["all", ...STATUSES], "all"));
  const [area, setArea] = useState<"all" | PopupArea>(() => pick(sp.get("where"), ["all", ...AREAS], "all"));
  const [ending, setEnding] = useState<PopupRow | null>(null);
  const [deleting, setDeleting] = useState<PopupRow | null>(null);
  const [stopping, setStopping] = useState(false);
  useQuerySync({ q: query.trim(), status, where: area }, { status: "all", where: "all" });

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return popups.filter((p) => (status === "all" || p.status === status) && (area === "all" || p.area === area) && (!needle || p.name.toLowerCase().includes(needle)));
  }, [popups, query, status, area]);
  const selection = useRowSelection(rows.map((p) => p.id));
  const paging = usePagination(rows, `${query}|${status}|${area}`);
  const chosen = rows.filter((p) => selection.isSelected(p.id));

  /** Run one, then say how it went. The list itself is read again by the action. */
  function act<R extends { ok: true } | { ok: false; error: string }>(run: () => Promise<R>, done: (r: Extract<R, { ok: true }>) => void, failed = "That didn't work") {
    start(async () => {
      const r: R | { ok: false; error: string } = await run().catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
      if (r.ok) done(r as Extract<R, { ok: true }>);
      else toast.error(failed, r.error);
    });
  }

  const pause = (list: PopupRow[]) =>
    act(
      () => pausePopupsAction(list.map((p) => p.id)),
      ({ paused }) => {
        selection.clear();
        toast.success(paused === 1 ? "Popup paused" : `${paused} popups paused`);
      },
    );
  const switchAll = (off: boolean) => act(() => setPopupsOffAction(off), () => toast.success(off ? "All popups are off" : "Popups are on again"));

  function exportChosen() {
    downloadCsv(
      "popups.csv",
      ["Priority", "Name", "Type", "Where", "Status", "Starts", "Ends", "Shown", "Clicked", "Click rate"],
      chosen.map((p) => [p.priority, p.name, POPUP_TYPES[p.type], POPUP_AREAS[p.area], POPUP_STATUS[p.status], p.startsAt ?? "", p.endsAt ?? "", p.shown, p.clicked, rate(p)]),
    );
  }

  return (
    <div className="space-y-4">
      {allOff && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <Power className="size-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 font-medium">All popups are off. Nobody sees any of them.</p>
          <Button variant="outline" size="lg" disabled={busy} onClick={() => switchAll(false)}>
            Turn them back on
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-auto sm:max-w-xs sm:min-w-52 sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name" aria-label="Search popups" className="h-11 pl-8 sm:h-9" />
        </div>
        <select aria-label="Status" className={cn(tableSelectCls, "h-11 flex-1 sm:h-9 sm:flex-none")} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="all">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {POPUP_STATUS[s]}
            </option>
          ))}
        </select>
        <select aria-label="Where" className={cn(tableSelectCls, "h-11 flex-1 sm:h-9 sm:flex-none")} value={area} onChange={(e) => setArea(e.target.value as typeof area)}>
          <option value="all">Everywhere</option>
          {AREAS.map((a) => (
            <option key={a} value={a}>
              {POPUP_AREAS[a]}
            </option>
          ))}
        </select>
        <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
          <select
            aria-label="Most popups that open by themselves in one visit"
            className={cn(tableSelectCls, "h-11 w-full sm:h-9 sm:w-auto")}
            value={perVisit}
            disabled={busy}
            onChange={(e) => {
              const n = Number(e.target.value);
              act(() => setPopupsPerVisitAction(n), () => toast.success(n === 1 ? "One popup per visit" : `Up to ${n} popups per visit`));
            }}
          >
            {Array.from({ length: PER_VISIT[1] }, (_, i) => i + PER_VISIT[0]).map((n) => (
              <option key={n} value={n}>
                {n === 1 ? "1 popup per visit" : `Up to ${n} per visit`}
              </option>
            ))}
          </select>
          {!allOff && (
            <Button variant="outline" size="lg" className="flex-1 sm:flex-none" onClick={() => setStopping(true)}>
              <Power className="size-4" aria-hidden /> Turn all off
            </Button>
          )}
          <Link href="/jmp-admin/popups/new" className={cn(buttonVariants({ size: "lg" }), "flex-1 sm:flex-none")}>
            <Plus className="size-4" aria-hidden /> New popup
          </Link>
        </div>
      </div>

      <BulkBar selection={selection}>
        <Button variant="outline" size="sm" disabled={busy || !chosen.some(canPause)} onClick={() => pause(chosen.filter(canPause))}>
          <Pause className="size-4" /> Pause
        </Button>
        <Button variant="outline" size="sm" onClick={exportChosen}>
          <Download className="size-4" /> Export CSV
        </Button>
      </BulkBar>

      <TableBox minWidth={980}>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="w-10 px-3 py-2.5">
              <SelectAllCheckbox selection={selection} />
            </th>
            <th className="px-3 py-2.5 text-right font-medium">Priority</th>
            <th className="px-4 py-2.5 font-medium">Popup</th>
            <th className="px-4 py-2.5 font-medium">Where</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="px-4 py-2.5 font-medium">Dates</th>
            <th className="px-4 py-2.5 text-right font-medium">Shown</th>
            <th className="px-4 py-2.5 text-right font-medium">Clicked</th>
            <th className="px-4 py-2.5 text-right font-medium">Click rate</th>
            <th className="px-4 py-2.5 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {paging.paged.map((p) => {
            const at = rows.indexOf(p);
            return (
            <tr key={p.id} className={cn("border-b border-border align-top last:border-0 hover:bg-muted/40", selection.isSelected(p.id) && "bg-primary/5")}>
              <td className="px-3 py-3">
                <RowCheckbox selection={selection} id={p.id} label={p.name} />
              </td>
              <td className="px-3 py-2.5 text-right text-muted-foreground tabular-nums">{p.priority}</td>
              <td className="max-w-[16rem] px-4 py-2.5">
                <Link href={`/jmp-admin/popups/${p.id}`} className="block truncate font-medium hover:underline">
                  {p.name}
                </Link>
                <span className="block text-xs text-muted-foreground">{POPUP_TYPES[p.type]}</span>
              </td>
              <td className="px-4 py-2.5 whitespace-nowrap">{POPUP_AREAS[p.area]}</td>
              <td className="px-4 py-2.5">
                <Badge variant={STATUS_BADGE[p.status]}>{POPUP_STATUS[p.status]}</Badge>
                {p.held && <span className="mt-1 block text-xs text-muted-foreground">{p.held}</span>}
              </td>
              <td className="px-4 py-2.5 text-xs whitespace-nowrap text-muted-foreground">
                {!p.startsAt && !p.endsAt ? (
                  "No dates"
                ) : mounted ? (
                  <>
                    {p.startsAt && <span className="block">From {formatDateTime(p.startsAt)}</span>}
                    {p.endsAt && <span className="block">To {formatDateTime(p.endsAt)}</span>}
                  </>
                ) : null}
              </td>
              <td className="px-4 py-2.5 text-right tabular-nums">{whole(p.shown)}</td>
              <td className="px-4 py-2.5 text-right tabular-nums">{whole(p.clicked)}</td>
              <td className="px-4 py-2.5 text-right tabular-nums">{rate(p)}</td>
              <td className="px-4 py-2 text-right">
                <RowActions label={p.name}>
                  <DropdownMenuItem onClick={() => router.push(`/jmp-admin/popups/${p.id}`)}>
                    <Pencil /> Edit
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => act(() => duplicatePopupAction(p.id), ({ id }) => toast.success("Popup duplicated", undefined, { label: "Edit the copy", onClick: () => router.push(`/jmp-admin/popups/${id}`) }))}
                  >
                    <Copy /> Duplicate
                  </DropdownMenuItem>
                  {at > 0 && (
                    <DropdownMenuItem onClick={() => act(() => movePopupAction(p.id, rows[at - 1].id), () => {})}>
                      <ArrowUp /> Move up
                    </DropdownMenuItem>
                  )}
                  {at < rows.length - 1 && (
                    <DropdownMenuItem onClick={() => act(() => movePopupAction(p.id, rows[at + 1].id), () => {})}>
                      <ArrowDown /> Move down
                    </DropdownMenuItem>
                  )}
                  {canPause(p) && (
                    <DropdownMenuItem onClick={() => pause([p])}>
                      <Pause /> Pause
                    </DropdownMenuItem>
                  )}
                  {p.status === "paused" && !p.held && (
                    <DropdownMenuItem onClick={() => act(() => resumePopupAction(p.id), () => toast.success("Popup running again"), "It can't run yet")}>
                      <Play /> Resume
                    </DropdownMenuItem>
                  )}
                  {(canPause(p) || p.status === "paused") && (
                    <DropdownMenuItem onClick={() => setEnding(p)}>
                      <CircleStop /> End
                    </DropdownMenuItem>
                  )}
                  {p.status === "draft" && (
                    <DropdownMenuItem destructive onClick={() => setDeleting(p)}>
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  )}
                </RowActions>
              </td>
            </tr>
            );
          })}
          {rows.length === 0 && (
            <tr>
              <td colSpan={10} className="px-4 py-10 text-center text-sm text-muted-foreground">
                {popups.length ? "No popups match these filters." : "No popups yet."}
              </td>
            </tr>
          )}
        </tbody>
      </TableBox>
      <TablePagination paging={paging} />

      <ConfirmDialog
        open={ending !== null}
        onOpenChange={(o) => !o && setEnding(null)}
        title={`End ${ending?.name ?? ""}?`}
        description="It stops showing for good. Its results stay, and you can duplicate it to run it again."
        confirmLabel="End it"
        destructive
        onConfirm={() => {
          if (ending) act(() => endPopupAction(ending.id), () => toast.success("Popup ended"));
          setEnding(null);
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name ?? ""}?`}
        description="The draft and its picture are gone for good."
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          if (deleting) act(() => deletePopupDraftAction(deleting.id), () => toast.success("Draft deleted"));
          setDeleting(null);
        }}
      />
      <ConfirmDialog
        open={stopping}
        onOpenChange={setStopping}
        title="Turn every popup off?"
        description="Nobody sees any popup until you turn them back on. Each one keeps its own status."
        confirmLabel="Turn all off"
        destructive
        onConfirm={() => {
          switchAll(true);
          setStopping(false);
        }}
      />
    </div>
  );
}
