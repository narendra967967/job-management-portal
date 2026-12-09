"use client";

// Admin Tickets inbox — stat cards + filterable table with multi-select bulk actions
// and a detail modal (message, reply thread, status, reply box). Every mutation goes
// through a Server Action, then router.refresh. Resolving a ticket emails the user the
// full conversation (handled server-side).

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  LifeBuoy,
  Mail,
  Clock,
  Send,
  Search,
  CheckCircle2,
  CircleDot,
  Trash2,
  X,
  Check,
  CheckCheck,
  UserX,
  Gift,
} from "lucide-react";
import { Card, CardContent } from "@/components/admin/ui/card";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Badge } from "@/components/admin/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { RichText } from "@/components/admin/ui/rich-text";
import { richTextToPlain } from "@/lib/sanitize";
import {
  setTicketStatusAction,
  bulkSetTicketStatusAction,
  deleteTicketsAction,
  replyTicketAction,
  markAdminTicketReadAction,
  markAdminTicketDeliveredAction,
} from "@/actions/admin-tickets";
import { deleteUserForRequestAction } from "@/actions/admin-users";
import { useSupportStream } from "@/lib/use-support-stream";
import {
  TICKET_STATUS_LABELS,
  TICKET_CATEGORY_LABELS,
  messageTick,
  ticketRef,
  type Ticket,
  type TicketCategory,
  type TicketReply,
  type TicketStatus,
  type TickState,
} from "@/lib/tickets-model";
import { cn } from "@/lib/utils";
import { toast } from "@/components/admin/ui/toast";
import { FilterChip } from "@/components/admin/ui/data-table";
import { pick, useInitialQuery, useQuerySync } from "@/lib/admin/url-filters";

const selectCls =
  "h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const checkboxCls = "size-4 shrink-0 cursor-pointer rounded border-input accent-primary";

const STATUS_BADGE: Record<TicketStatus, "warning" | "neutral" | "success"> = {
  open: "warning",
  in_progress: "neutral",
  resolved: "success",
};

type StatusFilter = "all" | "unresolved" | TicketStatus;
const STATUS_FILTERS: StatusFilter[] = ["all", "unresolved", "open", "in_progress", "resolved"];
const statusFilterLabel = (s: StatusFilter) => (s === "all" ? "All statuses" : s === "unresolved" ? "Not resolved" : TICKET_STATUS_LABELS[s]);

function fmt(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
function catLabel(c: string): string {
  return TICKET_CATEGORY_LABELS[c as TicketCategory] ?? c;
}
function initials(name: string): string {
  return (name || "?").split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
}

const proseCls =
  "text-sm [&_li]:ml-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-2 [&_p:last-child]:mb-0 [&_ul]:list-disc [&_ul]:pl-5";

// Timestamps are formatted in the viewer's locale/timezone, which the server can't
// know — so render them client-only (empty on first paint) to avoid a hydration
// mismatch. `mode`: full date+time (default), short time (chat bubbles), or a day
// label (chat dividers).
function ClientTime({
  iso,
  mode = "full",
  className,
}: {
  iso: string;
  mode?: "full" | "time" | "day";
  className?: string;
}) {
  const [text, setText] = useState("");
  useEffect(() => {
    const d = new Date(iso);
    if (mode === "time") {
      setText(d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }));
      return;
    }
    if (mode === "day") {
      const now = new Date();
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      if (d.toDateString() === now.toDateString()) setText("Today");
      else if (d.toDateString() === yesterday.toDateString()) setText("Yesterday");
      else setText(d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }));
      return;
    }
    setText(fmt(iso));
  }, [iso, mode]);
  return (
    <span className={className} suppressHydrationWarning>
      {text}
    </span>
  );
}

/** Delivery/read ticks for the admin's own (outgoing) messages, WhatsApp-style. */
function Ticks({ state }: { state: TickState }) {
  if (state === "sent") return <Check className="inline size-3" aria-label="Sent" />;
  return (
    <CheckCheck
      className={cn("inline size-3", state === "read" ? "text-sky-300" : "")}
      aria-label={state === "read" ? "Read" : "Delivered"}
    />
  );
}

/** True when the ticket has user replies the admin hasn't seen yet. */
function hasUnseenUserReply(t: Ticket): boolean {
  const read = t.lastReadByAdminAt ? new Date(t.lastReadByAdminAt).getTime() : 0;
  return t.replies.some((r) => r.author === "user" && new Date(r.createdAt).getTime() > read);
}

export function TicketsClient({ initial, priorityUserIds = [] }: { initial: Ticket[]; priorityUserIds?: string[] }) {
  const router = useRouter();
  const priority = useMemo(() => new Set(priorityUserIds), [priorityUserIds]);
  // Live mirror of the server data: SSE events patch it in place so the inbox and
  // open thread update without a refresh. Re-seeded whenever the server sends new
  // props (e.g. after a status change or delete triggers router.refresh()).
  const [tickets, setTickets] = useState<Ticket[]>(initial);
  useEffect(() => setTickets(initial), [initial]);
  // Filters can arrive in the link (dashboard numbers, bookmarks) and stay in it:
  // ?q=&status=&category=&waiting=<hours>&open=<ticket id>
  const sp = useInitialQuery();
  const [query, setQuery] = useState(sp.get("q") ?? "");
  const [fStatus, setFStatus] = useState<StatusFilter>(() =>
    sp.get("status") === "open,in_progress" ? "unresolved" : pick(sp.get("status"), STATUS_FILTERS, "all"),
  );
  const [fCategory, setFCategory] = useState(() => pick(sp.get("category"), ["all", ...Object.keys(TICKET_CATEGORY_LABELS)], "all"));
  const [waitingHours, setWaitingHours] = useState(() => {
    const n = Number(sp.get("waiting"));
    return Number.isInteger(n) && n > 0 && n <= 24 * 365 ? n : 0;
  });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  useQuerySync(
    { q: query.trim(), status: fStatus, category: fCategory, waiting: waitingHours ? String(waitingHours) : "", open: activeId },
    { status: "all", category: "all" },
  );
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  // Account-deletion tickets: the user to delete (confirmed in a dialog).
  const [deleteUser, setDeleteUser] = useState<{ ticketId: string; name: string } | null>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const counts = useMemo(
    () => ({
      total: tickets.length,
      open: tickets.filter((t) => t.status === "open").length,
      in_progress: tickets.filter((t) => t.status === "in_progress").length,
      resolved: tickets.filter((t) => t.status === "resolved").length,
    }),
    [tickets],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets.filter((t) => {
      if (fStatus === "unresolved" ? t.status === "resolved" : fStatus !== "all" && t.status !== fStatus) return false;
      if (fCategory !== "all" && t.category !== fCategory) return false;
      if (waitingHours && (t.status === "resolved" || Date.now() - new Date(t.createdAt).getTime() < waitingHours * 3_600_000)) return false;
      if (
        q &&
        ![t.subject, t.name, t.email, ticketRef(t.number), String(t.number)].some((v) =>
          v.toLowerCase().includes(q),
        )
      )
        return false;
      return true;
    });
  }, [tickets, query, fStatus, fCategory, waitingHours]);

  const active = activeId ? (tickets.find((t) => t.id === activeId) ?? null) : null;

  // Live updates across all tickets (admin sees every ticket). Patches the local
  // mirror in place; `activeId` is read via closure (the hook always calls the
  // latest callback), so a reply to the open ticket is auto-marked read.
  useSupportStream("/api/support/admin-stream", (e) => {
    if (e.type === "ticket") {
      // A brand-new ticket we don't have yet — pull it in from the server.
      router.refresh();
      return;
    }
    const ticketId = e.ticketId as string;
    if (e.type === "reply") {
      const r = e.reply as TicketReply;
      setTickets((prev) =>
        prev.map((t) => {
          if (t.id !== ticketId) return t;
          const replies = t.replies.some((x) => x.id === r.id) ? t.replies : [...t.replies, r];
          return { ...t, replies, status: (e.status as TicketStatus) ?? t.status, updatedAt: r.createdAt };
        }),
      );
      if (r.author === "user" && activeId === ticketId) {
        // The open ticket got a customer reply → it's delivered and read.
        void markAdminTicketDeliveredAction(ticketId);
        void markAdminTicketReadAction(ticketId);
      }
    } else if (e.type === "receipt" && e.party === "user") {
      // The customer read/received the admin's messages → advance our tick state.
      const at = String(e.at);
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId
            ? { ...t, lastDeliveredToUserAt: at, ...(e.kind === "read" ? { lastReadByUserAt: at } : {}) }
            : t,
        ),
      );
    } else if (e.type === "status") {
      setTickets((prev) => prev.map((t) => (t.id === ticketId ? { ...t, status: e.status as TicketStatus } : t)));
    }
  });

  // Open a ticket's detail modal, marking its customer messages read for the admin.
  function openTicket(id: string) {
    setActiveId(id);
    setReply("");
    void markAdminTicketReadAction(id);
    const now = new Date().toISOString();
    setTickets((prev) =>
      prev.map((t) => (t.id === id ? { ...t, lastReadByAdminAt: now, lastDeliveredToAdminAt: now } : t)),
    );
  }

  // ?open=<id> (e.g. a row in the dashboard's "Waiting on you") opens that ticket.
  useEffect(() => {
    const id = sp.get("open");
    if (id && tickets.some((t) => t.id === id)) openTicket(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the chat scrolled to the latest message when a ticket opens or a reply lands.
  const activeReplyCount = active?.replies.length ?? 0;
  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) requestAnimationFrame(() => (el.scrollTop = el.scrollHeight));
  }, [activeId, activeReplyCount]);

  // Keep selection to still-present rows.
  const presentIds = useMemo(() => new Set(tickets.map((t) => t.id)), [tickets]);
  useEffect(() => {
    setSelected((prev) => {
      const next = new Set([...prev].filter((id) => presentIds.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [presentIds]);

  const filteredIds = filtered.map((t) => t.id);
  const allSelected = filteredIds.length > 0 && filteredIds.every((id) => selected.has(id));
  const someSelected = filteredIds.some((id) => selected.has(id)) && !allSelected;
  const headerRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (headerRef.current) headerRef.current.indeterminate = someSelected;
  }, [someSelected]);

  function say(msg: string, err = false) {
    if (err) toast.error(msg);
    else toast.success(msg);
  }
  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allSelected) filteredIds.forEach((id) => next.delete(id));
      else filteredIds.forEach((id) => next.add(id));
      return next;
    });
  }
  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function changeStatus(id: string, status: TicketStatus) {
    const res = await setTicketStatusAction(id, status);
    if (res.ok) {
      say(status === "resolved" ? "Marked resolved. The transcript was emailed to the user." : `Marked ${TICKET_STATUS_LABELS[status].toLowerCase()}.`);
      router.refresh();
    } else say(res.error, true);
  }

  async function bulkStatus(status: TicketStatus) {
    const ids = [...selected];
    if (!ids.length) return;
    const res = await bulkSetTicketStatusAction(ids, status);
    if (res.ok) {
      say(status === "resolved" ? `Resolved ${ids.length} ticket(s) and emailed the users.` : `Updated ${ids.length} ticket(s).`);
      setSelected(new Set());
      router.refresh();
    } else say(res.error, true);
  }

  async function bulkDelete() {
    const ids = [...selected];
    if (!ids.length) return;
    const res = await deleteTicketsAction(ids);
    if (res.ok) {
      say(`Deleted ${ids.length} ticket(s).`);
      setSelected(new Set());
      router.refresh();
    } else say(res.error, true);
  }

  async function confirmDeleteUser() {
    if (!deleteUser) return;
    const res = await deleteUserForRequestAction(deleteUser.ticketId);
    if (res.ok) {
      say(`Deleted ${deleteUser.name}'s account and data. They've been emailed.`);
      setDeleteUser(null);
      router.refresh();
    } else {
      setDeleteUser(null);
      router.refresh(); // e.g. the user cancelled meanwhile — show the current state
      say(res.error ?? "Couldn't delete the user.", true);
    }
  }

  async function sendReply(id: string) {
    if (!richTextToPlain(reply).trim()) return;
    setBusy(true);
    const res = await replyTicketAction(id, reply);
    setBusy(false);
    if (res.ok) {
      // Optimistic: drop the new reply straight into the open thread.
      setTickets((prev) =>
        prev.map((t) =>
          t.id === id
            ? t.replies.some((x) => x.id === res.reply.id)
              ? t
              : { ...t, replies: [...t.replies, res.reply], updatedAt: res.reply.createdAt }
            : t,
        ),
      );
      setReply("");
      say("Reply sent.");
    } else say(res.error, true);
  }

  const selCount = selected.size;
  const statCards = [
    { label: "Total", value: counts.total, icon: LifeBuoy },
    { label: "Open", value: counts.open, icon: CircleDot },
    { label: "In progress", value: counts.in_progress, icon: Clock },
    { label: "Resolved", value: counts.resolved, icon: CheckCircle2 },
  ];

  return (
    <div className="space-y-4">
      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {statCards.map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.label}>
              <CardContent className="flex items-center gap-3 p-3.5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-2xl font-semibold tabular-nums">{s.value}</p>
                  <p className="truncate text-xs text-muted-foreground">{s.label}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search #, subject, name, email…" className="h-9 pl-8" />
        </div>
        <select className={selectCls} value={fStatus} onChange={(e) => setFStatus(e.target.value as StatusFilter)} aria-label="Filter status">
          {STATUS_FILTERS.map((s) => (
            <option key={s} value={s}>{statusFilterLabel(s)}</option>
          ))}
        </select>
        <select className={selectCls} value={fCategory} onChange={(e) => setFCategory(e.target.value)} aria-label="Filter category">
          <option value="all">All categories</option>
          {Object.entries(TICKET_CATEGORY_LABELS).map(([c, label]) => (
            <option key={c} value={c}>{label}</option>
          ))}
        </select>
        {waitingHours > 0 && (
          <FilterChip
            label={`Waiting over ${waitingHours < 48 ? `${waitingHours} h` : `${Math.round(waitingHours / 24)} days`}`}
            onClear={() => setWaitingHours(0)}
          />
        )}
        <span className="ml-auto text-sm text-muted-foreground">
          {filtered.length} of {tickets.length}
        </span>
      </div>

      {/* Bulk action bar */}
      {selCount > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <span className="font-medium">{selCount} selected</span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => bulkStatus("resolved")}>
              <CheckCircle2 className="size-4" /> Resolve
            </Button>
            <Button variant="outline" size="sm" onClick={() => bulkStatus("in_progress")}>
              <Clock className="size-4" /> In progress
            </Button>
            <Button variant="outline" size="sm" onClick={() => bulkStatus("open")}>
              <CircleDot className="size-4" /> Reopen
            </Button>
            <Button variant="destructive" size="sm" onClick={() => setBulkDeleteOpen(true)}>
              <Trash2 className="size-4" /> Delete
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              <X className="size-4" /> Clear
            </Button>
          </div>
        </div>
      )}

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed px-6 py-14 text-center">
          <LifeBuoy className="size-6 text-muted-foreground" aria-hidden />
          <p className="mt-3 text-sm font-medium">No tickets</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="w-10 px-3 py-2.5">
                  <input ref={headerRef} type="checkbox" className={checkboxCls} checked={allSelected} onChange={toggleAll} aria-label="Select all" />
                </th>
                <th className="px-4 py-2.5 font-medium">Subject</th>
                <th className="hidden px-4 py-2.5 font-medium sm:table-cell">From</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Category</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Created</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => (
                <tr
                  key={t.id}
                  onClick={() => openTicket(t.id)}
                  className={cn("cursor-pointer border-b border-border last:border-0 hover:bg-muted/40", selected.has(t.id) && "bg-primary/5")}
                >
                  <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" className={checkboxCls} checked={selected.has(t.id)} onChange={() => toggleOne(t.id)} aria-label={`Select ${t.subject}`} />
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-mono text-[11px] text-muted-foreground">{ticketRef(t.number)}</p>
                    <p className="flex items-center gap-1.5 font-medium">
                      {hasUnseenUserReply(t) && (
                        <span
                          className="inline-block size-2 shrink-0 rounded-full bg-primary"
                          aria-label="New reply from the customer"
                          title="New reply from the customer"
                        />
                      )}
                      <span className="min-w-0 truncate">{t.subject}</span>
                      {t.userId && priority.has(t.userId) && (
                        <span className="shrink-0 rounded-full bg-status-shortlisted px-1.5 py-0.5 text-[10px] font-semibold text-status-shortlisted-foreground">
                          Priority
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground sm:hidden">{t.name || t.email}</p>
                    {hasUnseenUserReply(t) ? (
                      <span className="text-[11px] font-medium text-primary">New reply</span>
                    ) : (
                      t.replies.length > 0 && (
                        <span className="text-[11px] text-muted-foreground">{t.replies.length} repl{t.replies.length === 1 ? "y" : "ies"}</span>
                      )
                    )}
                  </td>
                  <td className="hidden px-4 py-3 sm:table-cell">
                    <p className="truncate">{t.name || "Unknown"}</p>
                    <p className="truncate text-xs text-muted-foreground">{t.email}</p>
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">{catLabel(t.category)}</td>
                  <td className="px-4 py-3">
                    <Badge variant={STATUS_BADGE[t.status]}>{TICKET_STATUS_LABELS[t.status]}</Badge>
                  </td>
                  <td className="hidden px-4 py-3 text-xs text-muted-foreground lg:table-cell"><ClientTime iso={t.createdAt} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Detail modal */}
      <Dialog open={active !== null} onOpenChange={(o) => !o && setActiveId(null)}>
        <DialogContent className="sm:max-w-xl">
          {active && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 pr-6">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                    <LifeBuoy className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 truncate">{active.subject}</span>
                </DialogTitle>
                <p className="pl-9 font-mono text-[11px] text-muted-foreground">{ticketRef(active.number)}</p>
              </DialogHeader>

              {/* Fixed-height body: meta/status/reply stay put, only the thread scrolls. */}
              <div className="flex h-[70vh] w-full min-w-0 flex-col gap-4 px-0.5">
                {/* Requester + meta */}
                <div className="shrink-0 rounded-xl border bg-muted/20 p-3">
                  <div className="flex items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                      {initials(active.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{active.name || "Unknown"}</p>
                      <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                        <Mail className="size-3.5 shrink-0" aria-hidden /> {active.email || "—"}
                      </p>
                    </div>
                    <Badge variant={STATUS_BADGE[active.status]}>{TICKET_STATUS_LABELS[active.status]}</Badge>
                  </div>
                  {active.email && (
                    // Make it up to them: a free AI interview code for just this person (coupons spec C28).
                    <Button variant="outline" size="sm" className="mt-2.5 h-11 sm:h-8" onClick={() => router.push(`/jmp-admin/coupons?free_for=${encodeURIComponent(active.email)}`)}>
                      <Gift className="size-3.5" aria-hidden /> Free interview code
                    </Button>
                  )}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span className="rounded-full border bg-background px-2 py-0.5 font-medium text-foreground">{catLabel(active.category)}</span>
                    <span className="rounded-full border bg-background px-2 py-0.5">{active.source}</span>
                    <span className="flex items-center gap-1"><Clock className="size-3 shrink-0" aria-hidden /> <ClientTime iso={active.createdAt} /></span>
                  </div>
                  {active.category === "deletion" && active.cancelledAt && (
                    <div className="mt-2.5 rounded-lg border bg-muted/40 px-3 py-2 text-xs">
                      Canceled by the user on <ClientTime iso={active.cancelledAt} />. Don&apos;t delete this account.
                    </div>
                  )}
                  {active.category === "deletion" && !active.cancelledAt && active.userId && active.status !== "resolved" && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
                      <span className="text-xs">Account deletion request</span>
                      <Button variant="destructive" size="sm" onClick={() => setDeleteUser({ ticketId: active.id, name: active.name || "this user" })}>
                        <UserX className="size-3.5" aria-hidden /> Delete this user
                      </Button>
                    </div>
                  )}
                </div>

                {/* Status control */}
                <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-xl border p-3">
                  <span className="text-xs font-medium">Status</span>
                  <select className={selectCls} value={active.status} onChange={(e) => changeStatus(active.id, e.target.value as TicketStatus)}>
                    {(["open", "in_progress", "resolved"] as TicketStatus[]).map((s) => (
                      <option key={s} value={s}>{TICKET_STATUS_LABELS[s]}</option>
                    ))}
                  </select>
                  <span className="text-[11px] text-muted-foreground">Resolving emails the user the full conversation.</span>
                </div>

                {/* Conversation + reply, merged as a chat panel (support on the right). */}
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border">
                  <div ref={chatScrollRef} className="min-h-0 flex-1 space-y-0 overflow-y-auto bg-muted/20 p-3">
                    {([
                      { id: "message", author: "user" as const, body: active.message, at: active.createdAt },
                      ...active.replies.map((r) => ({ id: r.id, author: r.author, body: r.body, at: r.createdAt })),
                    ]).map((m, i, msgs) => {
                      const day = (s: string) => s.slice(0, 10);
                      const prev = msgs[i - 1];
                      const next = msgs[i + 1];
                      const newDay = !prev || day(prev.at) !== day(m.at);
                      const firstOfGroup = newDay || !prev || prev.author !== m.author;
                      const lastOfGroup = !next || next.author !== m.author || day(next.at) !== day(m.at);
                      const mine = m.author === "admin"; // admin = support = right side
                      return (
                        <div key={m.id} className="animate-in fade-in slide-in-from-bottom-2 duration-300 ease-out">
                          {newDay && (
                            <div className="my-3 flex justify-center">
                              <ClientTime
                                iso={m.at}
                                mode="day"
                                className="rounded-full bg-background/70 px-2.5 py-0.5 text-[10px] font-medium text-muted-foreground ring-1 ring-border"
                              />
                            </div>
                          )}
                          <div
                            className={cn(
                              "flex items-end gap-2",
                              mine ? "justify-end" : "justify-start",
                              !newDay && (firstOfGroup ? "mt-3" : "mt-1"),
                            )}
                          >
                            {!mine && (
                              <div className="w-7 shrink-0 self-end">
                                {lastOfGroup && (
                                  <span className="flex size-7 items-center justify-center rounded-full bg-muted text-[10px] font-semibold uppercase text-muted-foreground">
                                    {initials(active.name)}
                                  </span>
                                )}
                              </div>
                            )}
                            <div className={cn("flex max-w-[82%] flex-col", mine ? "items-end" : "items-start")}>
                              {firstOfGroup && (
                                <span
                                  className={cn(
                                    "mb-1 text-[11px] font-medium",
                                    mine ? "mr-1 text-primary" : "ml-1 text-muted-foreground",
                                  )}
                                >
                                  {mine ? "Support" : active.name || "User"}
                                </span>
                              )}
                              <div
                                className={cn(
                                  "px-3 py-2",
                                  mine ? "rounded-2xl bg-primary text-primary-foreground" : "rounded-2xl border bg-card",
                                  mine ? (lastOfGroup ? "rounded-br-md" : "") : lastOfGroup ? "rounded-bl-md" : "",
                                  !firstOfGroup && (mine ? "rounded-tr-md" : "rounded-tl-md"),
                                )}
                              >
                                {/* Sanitized on write (lib/sanitize) — safe to render. */}
                                <div className={proseCls} dangerouslySetInnerHTML={{ __html: m.body }} />
                                <span
                                  className={cn(
                                    "mt-0.5 flex items-center justify-end gap-1 text-[10px]",
                                    mine ? "text-primary-foreground/70" : "text-muted-foreground",
                                  )}
                                >
                                  <ClientTime iso={m.at} mode="time" />
                                  {mine && <Ticks state={messageTick("admin", m.at, active)} />}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Composer (merged into the chat panel) */}
                  <div className="shrink-0 border-t bg-card p-2.5">
                    <RichText value={reply} onChange={setReply} placeholder="Write a reply. The user is notified in the app." />
                    <div className="mt-2 flex items-center justify-end">
                      <Button onClick={() => sendReply(active.id)} disabled={busy || !richTextToPlain(reply).trim()}>
                        <Send /> {busy ? "Sending…" : "Send reply"}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteUser !== null}
        onOpenChange={(o) => !o && setDeleteUser(null)}
        title={`Delete ${deleteUser?.name ?? "user"}'s account?`}
        description="Permanently removes the account and all its data, including résumé files. This ticket is kept, anonymized, as the record. The user gets a confirmation email. This can't be undone."
        confirmLabel="Delete account"
        destructive
        onConfirm={() => void confirmDeleteUser()}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title={`Delete ${selCount} ticket${selCount === 1 ? "" : "s"}?`}
        description="This permanently removes the selected tickets and their replies. This can't be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={bulkDelete}
      />
    </div>
  );
}
