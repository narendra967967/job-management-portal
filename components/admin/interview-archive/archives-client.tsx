"use client";

// Admin → Mock interviews → Interview archives (docs/interview-archive/spec.md
// V11–V13, V16): the latest archives, or all of one user's, looked up by email or
// mobile number; what's in each, and restoring one for a user who asked in a
// support ticket.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArchiveRestore, Download, Eye, LifeBuoy, Search, User, X } from "lucide-react";
import { adminArchiveContentsAction, findInterviewArchivesAction } from "@/actions/admin-interview-archives";
import { Badge } from "@/components/admin/ui/badge";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import {
  BulkBar,
  RowActions,
  RowCheckbox,
  SelectAllCheckbox,
  TableBox,
  TablePagination,
  tableSelectCls,
  usePagination,
  useRowSelection,
} from "@/components/admin/ui/data-table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { DropdownMenuItem } from "@/components/admin/ui/dropdown-menu";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { RestoreDialog } from "@/components/admin/interview-archive/restore-dialog";
import { pick, useInitialQuery, useQuerySync } from "@/lib/admin/url-filters";
import { downloadCsv } from "@/lib/csv";
import { ADMIN_LATEST, ARCHIVE_STATES, interviewsText, parsePerson, scoreText, stateOf, type AdminArchiveSummary, type ArchivedInterview, type ArchiveState } from "@/lib/interview-archive/model";
import { ticketRef } from "@/lib/tickets-model";
import { useMounted } from "@/lib/use-mounted";
import { cn, formatDateTime } from "@/lib/utils";

const STATE: Record<ArchiveState, { label: string; variant: "success" | "warning" }> = {
  archived: { label: "Archived", variant: "warning" },
  user: { label: "Restored by user", variant: "success" },
  admin: { label: "Restored by admin", variant: "success" },
};
const STATES = ARCHIVE_STATES;
const nameOf = (a: AdminArchiveSummary) => a.name || "No name";
const ticketHref = (n: number) => `/jmp-admin/tickets?q=${ticketRef(n)}`;

export function ArchivesClient({ initial }: { initial: AdminArchiveSummary[] }) {
  const router = useRouter();
  const mounted = useMounted();
  const sp = useInitialQuery();
  const [rows, setRows] = useState(initial);
  // What's typed, and who was fetched ("" = nobody, so the latest archives show).
  const [typed, setTyped] = useState(sp.get("user") ?? "");
  const [person, setPerson] = useState(() => ("error" in parsePerson(sp.get("user") ?? "") ? "" : (sp.get("user") ?? "").trim()));
  const [error, setError] = useState("");
  const [state, setState] = useState<"all" | ArchiveState>(() => pick(sp.get("state"), ["all", ...STATES], "all"));
  const [loading, setLoading] = useState(false);
  const request = useRef(0);
  const [viewing, setViewing] = useState<AdminArchiveSummary | null>(null);
  const [restoring, setRestoring] = useState<AdminArchiveSummary | null>(null);
  useQuerySync({ user: person, state }, { state: "all" });

  /** Read the list again. Only the newest request may change the screen, whatever order answers come in. */
  async function load(user: string, st: "all" | ArchiveState) {
    const mine = ++request.current;
    setLoading(true);
    const r = await findInterviewArchivesAction({ user, state: st }).catch(() => ({ ok: false as const, error: "Check your connection and try again." }));
    if (mine !== request.current) return;
    setLoading(false);
    if (!r.ok) return setError(r.error);
    setRows(r.rows);
    setPerson(user);
    setState(st);
    setError("");
  }

  function fetchPerson(e: React.FormEvent) {
    e.preventDefault();
    const who = parsePerson(typed);
    if ("error" in who) return setError(who.error);
    void load(typed.trim(), state);
  }

  function showLatest() {
    setTyped("");
    void load("", state);
  }

  const selection = useRowSelection(rows.map((a) => a.id));
  const paging = usePagination(rows, `${person}|${state}`);

  function exportSelected() {
    downloadCsv(
      "interview-archives.csv",
      ["Archived", "Name", "Email", "Archive", "Interviews", "Status", "Restored", "Restored by", "Ticket", "Note"],
      rows
        .filter((a) => selection.isSelected(a.id))
        .map((a) => {
          const r = a.restored;
          const byAdmin = r?.by === "admin" ? r : null;
          return [
            a.archivedAt,
            a.user.name,
            a.user.email,
            a.name,
            a.count,
            STATE[stateOf(a)].label,
            r?.at ?? "",
            byAdmin ? byAdmin.admin : r ? a.user.name : "",
            byAdmin ? ticketRef(byAdmin.ticket) : "",
            byAdmin?.note ?? "",
          ];
        }),
    );
  }

  return (
    <div className="space-y-4">
      <form onSubmit={fetchPerson} noValidate className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setError("");
            }}
            placeholder="User's email or mobile number"
            aria-label="User's email or mobile number"
            aria-invalid={!!error}
            aria-describedby="archive-user-error"
            autoComplete="off"
            maxLength={254}
            className="h-11 pl-8 sm:h-9"
          />
        </div>
        <Button type="submit" disabled={loading} className="h-11 flex-1 sm:h-9 sm:flex-none">
          {loading ? "Fetching…" : "Fetch"}
        </Button>
        {person && (
          <Button type="button" variant="outline" disabled={loading} className="h-11 flex-1 sm:h-9 sm:flex-none" onClick={showLatest}>
            <X className="size-4" /> Clear
          </Button>
        )}
        <select aria-label="Status" className={cn(tableSelectCls, "h-11 w-full sm:ml-auto sm:h-9 sm:w-auto")} value={state} disabled={loading} onChange={(e) => void load(person, e.target.value as typeof state)}>
          <option value="all">All statuses</option>
          {STATES.map((s) => (
            <option key={s} value={s}>
              {STATE[s].label}
            </option>
          ))}
        </select>
        <p id="archive-user-error" role="alert" className={cn("basis-full text-xs text-destructive", !error && "hidden")}>
          {error}
        </p>
      </form>

      <h2 className="text-sm font-medium break-words">{person ? `Archives for ${person}` : `Latest ${ADMIN_LATEST} archives`}</h2>

      <BulkBar selection={selection}>
        <Button variant="outline" size="sm" onClick={exportSelected}>
          <Download className="size-4" /> Export CSV
        </Button>
      </BulkBar>

      <TableBox minWidth={900}>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="w-10 px-3 py-2.5">
              <SelectAllCheckbox selection={selection} />
            </th>
            <th className="px-4 py-2.5 font-medium">Archived</th>
            <th className="px-4 py-2.5 font-medium">User</th>
            <th className="px-4 py-2.5 font-medium">Archive</th>
            <th className="px-4 py-2.5 text-right font-medium">Interviews</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="px-4 py-2.5 font-medium">Ticket</th>
            <th className="px-4 py-2.5 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {paging.paged.map((a) => {
            const st = stateOf(a);
            const ticket = a.restored?.by === "admin" ? a.restored.ticket : null;
            return (
              <tr key={a.id} className={cn("border-b border-border align-top last:border-0 hover:bg-muted/40", selection.isSelected(a.id) && "bg-primary/5")}>
                <td className="px-3 py-3">
                  <RowCheckbox selection={selection} id={a.id} label={`${a.user.name}, ${nameOf(a)}`} />
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">{mounted ? formatDateTime(a.archivedAt) : ""}</td>
                <td className="max-w-[14rem] px-4 py-2.5">
                  <span className="block truncate">{a.user.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{a.user.email}</span>
                </td>
                <td className="max-w-[14rem] px-4 py-2.5">
                  <button type="button" onClick={() => setViewing(a)} className={cn("block max-w-full truncate text-left hover:underline", a.name ? "font-medium" : "text-muted-foreground")}>
                    {nameOf(a)}
                  </button>
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">{a.count}</td>
                <td className="px-4 py-2.5 whitespace-nowrap">
                  <Badge variant={STATE[st].variant}>{STATE[st].label}</Badge>
                  {a.restored && <span className="mt-1 block text-xs text-muted-foreground">{mounted ? formatDateTime(a.restored.at) : ""}</span>}
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap">
                  {ticket === null ? (
                    "–"
                  ) : (
                    <Link href={ticketHref(ticket)} className="font-medium text-primary hover:underline">
                      {ticketRef(ticket)}
                    </Link>
                  )}
                </td>
                <td className="px-4 py-2 text-right">
                  <RowActions label={`${a.user.name}, ${nameOf(a)}`}>
                    {st === "archived" && (
                      <DropdownMenuItem onClick={() => setRestoring(a)}>
                        <ArchiveRestore /> Restore for user
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => setViewing(a)}>
                      <Eye /> Open archive
                    </DropdownMenuItem>
                    {ticket !== null && (
                      <DropdownMenuItem onClick={() => router.push(ticketHref(ticket))}>
                        <LifeBuoy /> Open ticket
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => router.push(`/jmp-admin/users?q=${encodeURIComponent(a.user.email)}`)}>
                      <User /> View user
                    </DropdownMenuItem>
                  </RowActions>
                </td>
              </tr>
            );
          })}
          {rows.length === 0 && (
            <tr>
              <td colSpan={8} className="px-4 py-10 text-center text-sm text-muted-foreground">
                {state !== "all" ? "No archives with this status." : person ? "No archives found for this user." : "Nobody has archived their interviews yet."}
              </td>
            </tr>
          )}
        </tbody>
      </TableBox>
      <TablePagination paging={paging} />

      {viewing && (
        <ArchiveDialog
          key={viewing.id}
          archive={viewing}
          mounted={mounted}
          onClose={() => setViewing(null)}
          onRestore={() => {
            setViewing(null);
            setRestoring(viewing);
          }}
        />
      )}
      {restoring && (
        <RestoreDialog
          key={restoring.id}
          archive={restoring}
          onClose={() => setRestoring(null)}
          onRestored={(interviews) => {
            toast.success("Interviews restored", `${interviewsText(interviews)} back on ${restoring.user.name}'s dashboard.`);
            setRestoring(null);
            void load(person, state);
          }}
        />
      )}
    </div>
  );
}

/** What's in an archive, and who restored it. */
function ArchiveDialog({ archive: a, mounted, onClose, onRestore }: { archive: AdminArchiveSummary; mounted: boolean; onClose: () => void; onRestore: () => void }) {
  const [list, setList] = useState<ArchivedInterview[] | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    adminArchiveContentsAction(a.id)
      .then((r) => alive && setList(r))
      .catch(() => alive && setList(null));
    return () => {
      alive = false;
    };
  }, [a.id]);
  const r = a.restored;
  const facts: [string, string][] = [
    ["User", `${a.user.name}, ${a.user.email}`],
    ["Archived", mounted ? formatDateTime(a.archivedAt) : ""],
  ];
  if (r) facts.push(["Restored", `${mounted ? formatDateTime(r.at) : ""} by ${r.by === "admin" ? r.admin : "the user"}`]);
  if (r?.by === "admin") facts.push(["Ticket", ticketRef(r.ticket)]);
  if (r?.by === "admin" && r.note) facts.push(["Note", r.note]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="pr-8 break-words">{a.name || interviewsText(a.count)}</DialogTitle>
        </DialogHeader>
        <dl className="space-y-1 text-sm">
          {facts.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="break-words">{v}</dd>
            </div>
          ))}
        </dl>
        {list === undefined ? (
          <div className="h-40 animate-pulse rounded-xl bg-muted/40" role="status" aria-label="Loading the interviews" />
        ) : list === null ? (
          <p role="alert" className="text-sm text-destructive">
            These interviews couldn&apos;t be loaded. Close this and try again.
          </p>
        ) : (
          <TableBox minWidth={560}>
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">Interview</th>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 text-right font-medium">Score</th>
                <th className="px-3 py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {list.map((i) => (
                <tr key={i.id} className="border-b border-border align-top last:border-0">
                  <td className="px-3 py-2">
                    <span className="block font-medium break-words">{i.role}</span>
                    <span className="text-xs text-muted-foreground">
                      {i.category} · {i.difficulty} · {i.durationMin} min
                    </span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{mounted ? formatDateTime(i.date) : ""}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{scoreText(i)}</td>
                  <td className="px-3 py-1.5 text-right">
                    {/* A booking that was never taken has no page of its own. */}
                    {i.taken && (
                      <Link href={`/jmp-admin/mock-interviews/ai/${i.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-11 sm:h-8")}>
                        Open
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableBox>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          {!a.restored && (
            <Button onClick={onRestore}>
              <ArchiveRestore className="size-4" /> Restore for user
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
