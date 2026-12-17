"use client";

// Admin → Mock interviews → Expert waitlist. Everyone who asked to hear when
// Expert interviews open, newest first, with who'd also like to interview.
// Follows the admin table rule (data-table kit): multi-select, Action column,
// pagination, filters, stat boxes that filter. No date window: it's a running
// list, not a log. "Send" emails everyone not yet told, once each, and only
// while Expert interviews are Open.

import { useEffect, useMemo, useState } from "react";
import { Download, Mail, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Badge } from "@/components/admin/ui/badge";
import { toast } from "@/components/admin/ui/toast";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { DropdownMenuItem } from "@/components/admin/ui/dropdown-menu";
import {
  BulkBar,
  RowActions,
  RowCheckbox,
  SelectAllCheckbox,
  StatBox,
  TableBox,
  TablePagination,
  tableSelectCls,
  usePagination,
  useRowSelection,
} from "@/components/admin/ui/data-table";
import { listExpertWaitlistAction, removeFromExpertWaitlistAction, sendExpertOpenEmailsAction } from "@/actions/admin-expert-waitlist";
import type { WaitlistRow } from "@/lib/expert-waitlist";
import { cn } from "@/lib/utils";
import { pick, useInitialQuery, useQuerySync } from "@/lib/admin/url-filters";

type Role = "all" | "interviewer" | "candidate";
type Sent = "all" | "waiting" | "sent";

const dateOnly = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function csvCell(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function downloadCsv(rows: WaitlistRow[]) {
  const lines = [
    ["Email", "Wants to interview", "Has an account", "Joined", "Open email sent"],
    ...rows.map((r) => [r.email, r.interviewer ? "Yes" : "No", r.hasAccount ? "Yes" : "No", r.createdAt.slice(0, 10), r.notifiedAt?.slice(0, 10) ?? ""]),
  ];
  const url = URL.createObjectURL(new Blob([lines.map((l) => l.map(csvCell).join(",")).join("\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "expert-waitlist.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function ExpertWaitlistClient({ open }: { open: boolean }) {
  const [rows, setRows] = useState<WaitlistRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmSend, setConfirmSend] = useState(false);
  const [toRemove, setToRemove] = useState<WaitlistRow[] | null>(null);
  // ?q=&role=&sent= (bookmarks)
  const sp = useInitialQuery();
  const [query, setQuery] = useState(sp.get("q") ?? "");
  const [role, setRole] = useState<Role>(() => pick(sp.get("role"), ["all", "interviewer", "candidate"] as const, "all"));
  const [sent, setSent] = useState<Sent>(() => pick(sp.get("sent"), ["all", "waiting", "sent"] as const, "all"));
  useQuerySync({ q: query.trim(), role, sent }, { role: "all", sent: "all" });

  const load = () =>
    listExpertWaitlistAction().then((r) => {
      setRows(r);
      setLoaded(true);
    });
  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (role === "all" || (role === "interviewer") === r.interviewer) &&
        (sent === "all" || (sent === "sent") === !!r.notifiedAt) &&
        (!needle || r.email.includes(needle)),
    );
  }, [rows, query, role, sent]);

  const selection = useRowSelection(filtered.map((r) => r.id));
  const paging = usePagination(filtered, `${query}|${role}|${sent}`);
  const waiting = rows.filter((r) => !r.notifiedAt).length;

  async function send() {
    setConfirmSend(false);
    setBusy(true);
    const r = await sendExpertOpenEmailsAction();
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    if (r.failed) toast.error(`${r.failed} couldn't be sent. Press Send again to retry them.`);
    toast.success(r.sent === 1 ? "1 email sent" : `${r.sent} emails sent${r.left ? `, ${r.left} still to go` : ""}`);
    void load();
  }

  async function remove(items: WaitlistRow[]) {
    setToRemove(null);
    setBusy(true);
    const r = await removeFromExpertWaitlistAction({ ids: items.map((i) => i.id) });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    const ids = new Set(items.map((i) => i.id));
    setRows((all) => all.filter((x) => !ids.has(x.id)));
    selection.clear();
    toast.success(r.count === 1 ? "Removed from the waitlist" : `${r.count} people removed`);
  }

  const chosen = () => rows.filter((r) => selection.isSelected(r.id));

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative w-full sm:w-auto sm:max-w-xs sm:min-w-0 sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search emails" aria-label="Search emails" className="h-9 pl-8" />
        </div>
        <select aria-label="Who" className={tableSelectCls} value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="all">Everyone</option>
          <option value="interviewer">Wants to interview</option>
          <option value="candidate">Wants to practice only</option>
        </select>
        <select aria-label="Open email" className={tableSelectCls} value={sent} onChange={(e) => setSent(e.target.value as Sent)}>
          <option value="all">Any email status</option>
          <option value="waiting">Not emailed yet</option>
          <option value="sent">Open email sent</option>
        </select>
        <Button
          className="ml-auto"
          size="sm"
          disabled={busy || !open || waiting === 0}
          title={!open ? "Switch Expert interviews to Open in Interview settings first" : waiting === 0 ? "Everyone has had it" : undefined}
          onClick={() => setConfirmSend(true)}
        >
          <Mail className="size-4" /> Send &ldquo;It&rsquo;s open&rdquo; email{waiting > 0 ? ` (${waiting})` : ""}
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <StatBox label="On the waitlist" value={loaded ? String(rows.length) : "–"} active={role === "all" && sent === "all"} onClick={() => (setRole("all"), setSent("all"))} />
        <StatBox
          label="Want to interview"
          value={loaded ? String(rows.filter((r) => r.interviewer).length) : "–"}
          active={role === "interviewer"}
          onClick={() => setRole(role === "interviewer" ? "all" : "interviewer")}
        />
        <StatBox label="Not emailed yet" value={loaded ? String(waiting) : "–"} active={sent === "waiting"} onClick={() => setSent(sent === "waiting" ? "all" : "waiting")} />
      </div>

      <BulkBar selection={selection}>
        <Button variant="outline" size="sm" onClick={() => downloadCsv(chosen())}>
          <Download className="size-4" /> Export CSV
        </Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => setToRemove(chosen())}>
          <Trash2 className="size-4" /> Remove
        </Button>
      </BulkBar>

      <TableBox minWidth={720}>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="w-10 px-3 py-2.5">
              <SelectAllCheckbox selection={selection} />
            </th>
            <th className="px-4 py-2.5 font-medium">Email</th>
            <th className="px-4 py-2.5 font-medium">Wants to</th>
            <th className="px-4 py-2.5 font-medium">Joined</th>
            <th className="px-4 py-2.5 font-medium">Open email</th>
            <th className="px-4 py-2.5 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {paging.paged.map((r) => (
            <tr key={r.id} className={cn("border-b border-border align-top last:border-0 hover:bg-muted/40", selection.isSelected(r.id) && "bg-primary/5")}>
              <td className="px-3 py-3">
                <RowCheckbox selection={selection} id={r.id} label={r.email} />
              </td>
              <td className="max-w-[18rem] px-4 py-2.5">
                <span className="block truncate font-medium">{r.email}</span>
                <span className="block text-xs text-muted-foreground">{r.hasAccount ? "Has an account" : "No account"}</span>
              </td>
              <td className="px-4 py-2.5">
                {r.interviewer ? <Badge variant="success">Practice and interview</Badge> : <Badge variant="neutral">Practice</Badge>}
              </td>
              <td className="px-4 py-2.5 whitespace-nowrap">{dateOnly(r.createdAt)}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">{r.notifiedAt ? dateOnly(r.notifiedAt) : <span className="text-muted-foreground">Not yet</span>}</td>
              <td className="px-4 py-2 text-right">
                <RowActions label={r.email}>
                  <DropdownMenuItem onClick={() => downloadCsv([r])}>
                    <Download /> Export CSV
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={busy} onClick={() => setToRemove([r])}>
                    <Trash2 /> Remove
                  </DropdownMenuItem>
                </RowActions>
              </td>
            </tr>
          ))}
          {loaded && filtered.length === 0 && (
            <tr>
              <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                {rows.length === 0 ? "No one has joined the waitlist yet." : "No one matches these filters."}
              </td>
            </tr>
          )}
          {!loaded && (
            <tr>
              <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                Loading…
              </td>
            </tr>
          )}
        </tbody>
      </TableBox>
      <TablePagination paging={paging} />

      <ConfirmDialog
        open={confirmSend}
        onOpenChange={setConfirmSend}
        title={`Email ${waiting === 1 ? "1 person" : `${waiting} people`}?`}
        description="Everyone on the list who hasn't had it yet gets the “Expert interviews are open” email. Each person gets it once. You can't take it back."
        confirmLabel="Send"
        onConfirm={() => void send()}
      />
      <ConfirmDialog
        open={!!toRemove}
        onOpenChange={(o) => !o && setToRemove(null)}
        title={toRemove?.length === 1 ? `Remove ${toRemove[0].email}?` : `Remove ${toRemove?.length ?? 0} people?`}
        description="They come off the waitlist and won't get the open email. This can't be undone."
        confirmLabel="Remove"
        destructive
        onConfirm={() => toRemove && void remove(toRemove)}
      />
    </div>
  );
}
