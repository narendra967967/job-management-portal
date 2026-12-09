"use client";

// Admin → Users (client grid). Data comes from the server page; mutations go
// through Server Actions and then router.refresh() re-pulls the list.

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Search,
  MoreHorizontal,
  Pencil,
  KeyRound,
  UserCheck,
  UserX,
  Eye,
  Trash2,
  ChevronLeft,
  ChevronRight,
  X,
  Forward,
  CalendarPlus,
  MailPlus,
  ShieldCheck,
  Gift,
} from "lucide-react";
import { USER_ROLES, USER_ROLE_VALUES, roleDef } from "@/lib/admin/user-roles";
import { Button } from "@/components/admin/ui/button";
import { toast } from "@/components/admin/ui/toast";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";
import { PlanBadge } from "@/components/admin/ui/plan-badge";
import { Badge } from "@/components/admin/ui/badge";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/admin/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/admin/ui/dialog";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { PasswordField, isPasswordValid, generatePassword } from "@/components/admin/ui/password-field";
import { UserFormDialog, type UserFormValues } from "@/components/admin/users/user-form-dialog";
import type { AdminUserRow, PlanOption } from "@/lib/admin/users-data";
import {
  createAdminUserAction,
  updateAdminUserAction,
  deleteAdminUserAction,
  setAdminUserStatusAction,
  resetAdminUserPasswordAction,
  renewAdminUserAction,
  resendSetPasswordEmailAction,
} from "@/actions/admin-users";
import { cn } from "@/lib/utils";
import { useMounted } from "@/lib/use-mounted";
import { timeAgo } from "@/lib/email-intake-model";
import { resetUserForwardingAction } from "@/actions/admin-email-intake";
import { FilterChip } from "@/components/admin/ui/data-table";
import { dateParam, pick, rangeLabel, useInitialQuery, useQuerySync } from "@/lib/admin/url-filters";
import { funnelLabel, isFunnelKey, stoppedAt, type FunnelKey } from "@/lib/admin/dashboard-model";

const initials = (n: string) => n.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();

/** An ISO time falls on a local day within [from, to] (either end may be open). */
function inDays(iso: string, r: { from: string; to: string }) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  const day = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return (!r.from || day >= r.from) && (!r.to || day <= r.to);
}

function daysUntil(iso: string) {
  return Math.ceil((new Date(iso + "T00:00:00").getTime() - Date.now()) / 86400000);
}
function ExpiryCell({ iso, onPlan }: { iso: string | null; onPlan?: boolean }) {
  // On a plan with no expiry = never expires; no plan at all = nothing to show.
  if (!iso) return <span className="text-muted-foreground">{onPlan ? "Never" : "—"}</span>;
  const d = daysUntil(iso);
  let tone = "text-foreground";
  let note = "";
  if (d < 0) {
    tone = "text-destructive font-medium";
    note = "expired";
  } else if (d <= 30) {
    tone = "text-status-shortlisted-foreground font-medium";
    note = `${d}d left`;
  }
  return (
    <span className={tone}>
      {iso}
      {note && <span className="ml-1 text-[10px]">({note})</span>}
    </span>
  );
}

const selectCls =
  "h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const checkboxCls = "size-4 shrink-0 cursor-pointer rounded border-input accent-primary";

export function UsersClient({
  initialUsers,
  plans,
  initialQuery = "",
  signedInIds = null,
}: {
  initialUsers: AdminUserRow[];
  plans: PlanOption[];
  initialQuery?: string;
  /** Who signed in during the link's dates (worked out on the server, as the dashboard counts it). */
  signedInIds?: string[] | null;
}) {
  const router = useRouter();
  const users = initialUsers;

  // Filters can arrive in the link (dashboard numbers, bookmarks) and are kept
  // in it as they change: ?q=&status=&plan=&expiry=&joinedFrom=&joinedTo=
  // &signedInFrom=&signedInTo=&step=&gmail=&inactiveSince=
  const sp = useInitialQuery();
  const [query, setQuery] = useState(sp.get("q") ?? initialQuery);
  const [fStatus, setFStatus] = useState(() => pick(sp.get("status"), ["all", "active", "inactive"] as const, "all"));
  const [fPlan, setFPlan] = useState(() => {
    const p = sp.get("plan");
    return p === "paid" || p === "free" || plans.some((o) => o.id === p) ? (p as string) : "all";
  });
  const [fExpiry, setFExpiry] = useState(() => pick(sp.get("expiry"), ["all", "active", "soon", "expired", "none"] as const, "all"));
  // Only from dashboard links, shown as chips.
  const [gmail, setGmail] = useState(() => pick(sp.get("gmail"), ["all", "failing"] as const, "all"));
  const [inactiveSince, setInactiveSince] = useState(() => dateParam(sp.get("inactiveSince")));
  const signedInSet = useMemo(() => (signedInIds ? new Set(signedInIds) : null), [signedInIds]);
  const [joined, setJoined] = useState({ from: dateParam(sp.get("joinedFrom")), to: dateParam(sp.get("joinedTo")) });
  const [signedIn, setSignedIn] = useState({ from: dateParam(sp.get("signedInFrom")), to: dateParam(sp.get("signedInTo")) });
  // The Role filter; also set by dashboard links (role=user), which count customers only.
  const [role, setRole] = useState<"all" | (typeof USER_ROLE_VALUES)[number]>(() => pick(sp.get("role"), ["all", ...USER_ROLE_VALUES] as const, "all"));
  const [step, setStep] = useState<FunnelKey | null>(() => {
    const v = sp.get("step");
    return isFunnelKey(v) ? v : null;
  });
  useQuerySync(
    {
      q: query.trim(),
      status: fStatus,
      plan: fPlan,
      expiry: fExpiry,
      joinedFrom: joined.from,
      joinedTo: joined.to,
      signedInFrom: signedIn.from,
      signedInTo: signedIn.to,
      step,
      role,
      gmail,
      inactiveSince,
    },
    { status: "all", plan: "all", expiry: "all", role: "all", gmail: "all" },
  );
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminUserRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUserRow | null>(null);
  // Set when the server says this user cancelled a deletion request.
  const [cancelledTarget, setCancelledTarget] = useState<{ user: AdminUserRow; note: string } | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<AdminUserRow | null>(null);
  const [fwdResetTarget, setFwdResetTarget] = useState<AdminUserRow | null>(null);
  const [resetPw, setResetPw] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [renewTarget, setRenewTarget] = useState<AdminUserRow | null>(null);
  const [renewDays, setRenewDays] = useState("30");
  const [renewBusy, setRenewBusy] = useState(false);

  function say(msg: string) {
    toast.success(msg);
  }
  function sayErr(msg: string) {
    toast.error(msg);
  }

  async function doResendWelcome(u: AdminUserRow) {
    const res = await resendSetPasswordEmailAction(u.id);
    if (!res.ok) return sayErr(res.error);
    say(`Set-password email sent to ${u.email}. The link works for 1 hour.`);
  }

  async function doResetForwarding(u: AdminUserRow) {
    const res = await resetUserForwardingAction(u.id);
    if (!res.ok) return sayErr(res.error);
    say(`Forwarding address reset for ${u.name}.`);
    router.refresh();
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (q && !u.name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) return false;
      if (fStatus !== "all" && u.status !== fStatus) return false;
      if (role !== "all" && u.role !== role) return false;
      if (fPlan === "paid" ? u.planFree : fPlan === "free" ? !u.planFree : fPlan !== "all" && u.planId !== fPlan) return false;
      if ((joined.from || joined.to) && !inDays(u.createdAt, joined)) return false;
      if ((signedIn.from || signedIn.to) && !(signedInSet ? signedInSet.has(u.id) : u.lastLoginAt && inDays(u.lastLoginAt, signedIn))) return false;
      if (gmail === "failing" && !u.gmailFailing) return false;
      if (inactiveSince && !(u.status === "inactive" && inDays(u.updatedAt, { from: inactiveSince, to: "" }))) return false;
      if (
        step &&
        !stoppedAt(step, {
          emailVerified: u.emailVerified,
          forwardingReceived: !!u.forwarding?.firstReceivedAt,
          hasResume: u.hasResume,
          leads: u.leads,
          paid: !u.planFree,
        })
      )
        return false;
      if (fExpiry !== "all") {
        const d = u.expiresAt ? daysUntil(u.expiresAt) : null;
        if (fExpiry === "none" && u.expiresAt !== null) return false;
        if (fExpiry === "expired" && !(d !== null && d < 0)) return false;
        if (fExpiry === "soon" && !(d !== null && d >= 0 && d <= 30)) return false;
        if (fExpiry === "active" && d !== null && d < 0) return false;
      }
      return true;
    });
  }, [users, query, fStatus, fPlan, fExpiry, joined, signedIn, signedInSet, step, role, gmail, inactiveSince]);

  useEffect(() => setPage(1), [query, fStatus, fPlan, fExpiry, joined, signedIn, step, role, gmail, inactiveSince, pageSize]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * pageSize;
  const paged = filtered.slice(start, start + pageSize);

  const filteredIds = filtered.map((u) => u.id);
  const allSelected = filteredIds.length > 0 && filteredIds.every((id) => selected.has(id));
  const someSelected = filteredIds.some((id) => selected.has(id)) && !allSelected;
  const headerRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (headerRef.current) headerRef.current.indeterminate = someSelected;
  }, [someSelected]);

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
  function clearSelection() {
    setSelected(new Set());
  }

  async function toggleStatus(u: AdminUserRow) {
    const next = u.status === "active" ? "inactive" : "active";
    const res = await setAdminUserStatusAction(u.id, next);
    if (res.ok) {
      say(`${u.name} ${next === "active" ? "activated" : "deactivated"}.`);
      router.refresh();
    } else sayErr(res.error);
  }

  async function bulkStatus(status: "active" | "inactive") {
    const ids = [...selected];
    const results = await Promise.all(ids.map((id) => setAdminUserStatusAction(id, status)));
    const failed = results.filter((r) => !r.ok).length;
    clearSelection();
    router.refresh();
    if (failed) sayErr(`${failed} of ${ids.length} couldn't be updated.`);
    else say(`${status === "active" ? "Activated" : "Deactivated"} ${ids.length} user(s).`);
  }

  async function saveUser(v: UserFormValues): Promise<{ ok: boolean; error?: string }> {
    const res = editing
      ? await updateAdminUserAction({
          id: editing.id,
          name: v.name,
          mobile: v.mobile,
          role: v.role,
          status: v.status,
          planId: v.planId,
        })
      : await createAdminUserAction({
          name: v.name,
          email: v.email,
          password: v.password,
          mobile: v.mobile,
          role: v.role,
          status: v.status,
          planId: v.planId,
        });
    if (res.ok) {
      if (editing) say(`Updated ${v.name}.`);
      else if ("emailed" in res && !res.emailed) sayErr(`Added ${v.name}, but the invite email couldn't be sent.`);
      else say(`Added ${v.name} and emailed a set-password invite.`);
      router.refresh();
    }
    return res;
  }

  async function doDelete(u: AdminUserRow, confirmCancelled = false) {
    const res = await deleteAdminUserAction(u.id, confirmCancelled);
    if (res.ok) {
      say(`Deleted ${u.name}.`);
      router.refresh();
    } else if (res.code === "CANCELLED_REQUEST") {
      setCancelledTarget({ user: u, note: res.error });
    } else sayErr(res.error);
  }

  async function doBulkDelete() {
    const ids = [...selected];
    const results = await Promise.all(ids.map((id) => deleteAdminUserAction(id)));
    const skipped = results.filter((r) => !r.ok && r.code === "CANCELLED_REQUEST").length;
    const failed = results.filter((r) => !r.ok).length - skipped;
    clearSelection();
    router.refresh();
    if (skipped) sayErr(`${skipped} skipped: they canceled their deletion request. Delete them one by one if you're sure.`);
    else if (failed) sayErr(`${failed} of ${ids.length} couldn't be deleted.`);
    else say(`Deleted ${ids.length} user(s).`);
  }

  async function doResetPassword() {
    if (!resetTarget) return;
    setResetBusy(true);
    const res = await resetAdminUserPasswordAction(resetTarget.id, resetPw);
    setResetBusy(false);
    if (res.ok) {
      say(`Password reset for ${resetTarget.name}.`);
      setResetTarget(null);
    } else sayErr(res.error);
  }

  async function doRenew() {
    if (!renewTarget) return;
    setRenewBusy(true);
    const res = await renewAdminUserAction(renewTarget.id, renewDays);
    setRenewBusy(false);
    if (res.ok) {
      say(`Renewed ${renewTarget.name} for ${renewDays} days.`);
      setRenewTarget(null);
    } else sayErr(res.error);
  }

  const selCount = selected.size;

  return (
    <div className="space-y-4">
      {/* Filter / search bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full min-w-[14rem] sm:w-auto sm:flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or email…" className="h-9 pl-8" />
        </div>
        <select className={selectCls} value={role} onChange={(e) => setRole(e.target.value as typeof role)} aria-label="Filter role">
          <option value="all">All roles ({users.length})</option>
          {USER_ROLES.map((r) => (
            <option key={r.value} value={r.value}>
              {r.plural} ({users.filter((u) => u.role === r.value).length})
            </option>
          ))}
        </select>
        <select className={selectCls} value={fStatus} onChange={(e) => setFStatus(e.target.value as typeof fStatus)} aria-label="Filter status">
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <select className={selectCls} value={fPlan} onChange={(e) => setFPlan(e.target.value)} aria-label="Filter plan">
          <option value="all">All plans</option>
          <option value="paid">Any paid plan</option>
          <option value="free">Free plans</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select className={selectCls} value={fExpiry} onChange={(e) => setFExpiry(e.target.value as typeof fExpiry)} aria-label="Filter expiry">
          <option value="all">Any expiry</option>
          <option value="active">Not expired</option>
          <option value="soon">Expiring ≤30d</option>
          <option value="expired">Expired</option>
          <option value="none">No expiry</option>
        </select>
        <Button className="ml-auto gap-1.5" onClick={() => { setEditing(null); setFormOpen(true); }}>
          <Plus className="size-4" aria-hidden />
          Add user
        </Button>
      </div>

      {(joined.from || joined.to || signedIn.from || signedIn.to || step || gmail !== "all" || inactiveSince) && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Filters from the link">
          {(joined.from || joined.to) && (
            <FilterChip label={`Joined ${rangeLabel(joined.from, joined.to)}`} onClear={() => setJoined({ from: "", to: "" })} />
          )}
          {(signedIn.from || signedIn.to) && (
            <FilterChip label={`Signed in ${rangeLabel(signedIn.from, signedIn.to)}`} onClear={() => setSignedIn({ from: "", to: "" })} />
          )}
          {step && <FilterChip label={`Stopped at: ${funnelLabel(step)}`} onClear={() => setStep(null)} />}
          {gmail === "failing" && <FilterChip label="Gmail sync failing" onClear={() => setGmail("all")} />}
          {inactiveSince && (
            <FilterChip label={`Deactivated since ${rangeLabel(inactiveSince, inactiveSince)}`} onClear={() => setInactiveSince("")} />
          )}

        </div>
      )}

      {/* Bulk action bar */}
      {selCount > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <span className="font-medium">{selCount} selected</span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => bulkStatus("active")}>
              <UserCheck className="size-4" /> Activate
            </Button>
            <Button variant="outline" size="sm" onClick={() => bulkStatus("inactive")}>
              <UserX className="size-4" /> Deactivate
            </Button>
            <Button variant="destructive" size="sm" onClick={() => setBulkDeleteOpen(true)}>
              <Trash2 className="size-4" /> Delete
            </Button>
            <Button variant="ghost" size="sm" onClick={clearSelection}>
              <X className="size-4" /> Clear
            </Button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[920px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="w-10 px-3 py-2.5">
                <input ref={headerRef} type="checkbox" className={checkboxCls} checked={allSelected} onChange={toggleAll} aria-label="Select all" />
              </th>
              <th className="px-4 py-2.5 font-medium">User</th>
              <th className="px-4 py-2.5 font-medium">Role</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Plan</th>
              <th className="px-4 py-2.5 font-medium">Expires</th>
              <th className="hidden px-4 py-2.5 font-medium md:table-cell">Leads</th>
              <th className="hidden px-4 py-2.5 font-medium md:table-cell">Forwarding</th>
              <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Last login</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {paged.map((u) => (
              <tr
                key={u.id}
                className={cn(
                  "border-b border-border last:border-0 hover:bg-muted/40",
                  roleDef(u.role).staff && "bg-primary/[0.035]",
                  selected.has(u.id) && "bg-primary/5",
                )}
              >
                <td className={cn("px-3 py-3", roleDef(u.role).staff && "shadow-[inset_3px_0_0_var(--color-primary)]")}>
                  <input type="checkbox" className={checkboxCls} checked={selected.has(u.id)} onChange={() => toggleOne(u.id)} aria-label={`Select ${u.name}`} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initials(u.name)}</span>
                    <div className="min-w-0">
                      <p className="truncate font-medium">{u.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {u.email}
                        {!u.emailVerified && <span className="ml-1.5 text-[10px] text-status-shortlisted-foreground">· not verified</span>}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  {roleDef(u.role).staff ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      <ShieldCheck className="size-3.5" aria-hidden />
                      {roleDef(u.role).label}
                    </span>
                  ) : (
                    <Badge variant="neutral">{roleDef(u.role).label}</Badge>
                  )}
                </td>
                <td className="px-4 py-3">
                  <button type="button" onClick={() => toggleStatus(u)} title="Click to toggle" className="cursor-pointer">
                    <Badge variant={u.status === "active" ? "success" : "neutral"}>
                      {u.status === "active" ? "Active" : "Inactive"}
                    </Badge>
                  </button>
                </td>
                <td className="hidden px-4 py-3 sm:table-cell">
                  {u.planName ? (
                    <PlanBadge name={u.planName} accent={u.planAccent} />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-4 py-3 text-xs"><ExpiryCell iso={u.expiresAt} onPlan={!!u.planName} /></td>
                <td className="hidden px-4 py-3 tabular-nums md:table-cell">{u.leads}</td>
                <td className="hidden px-4 py-3 md:table-cell"><ForwardingCell f={u.forwarding} /></td>
                <td className="hidden px-4 py-3 text-muted-foreground lg:table-cell">{u.lastLogin}</td>
                <td className="px-4 py-3 text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger aria-label={`Actions for ${u.name}`} className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                      <MoreHorizontal className="size-4" aria-hidden />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      <DropdownMenuItem onClick={() => { setEditing(u); setFormOpen(true); }}><Pencil /> Edit</DropdownMenuItem>
                      {u.planName && u.expiresAt && (
                        <DropdownMenuItem onClick={() => { setRenewTarget(u); setRenewDays("30"); }}><CalendarPlus /> Renew</DropdownMenuItem>
                      )}
                      {!u.lastLoginAt && (
                        <DropdownMenuItem onClick={() => void doResendWelcome(u)}><MailPlus /> Send set-password email</DropdownMenuItem>
                      )}
                      {/* A free AI interview code for just this person (coupons spec C28). */}
                      <DropdownMenuItem onClick={() => router.push(`/jmp-admin/coupons?free_for=${encodeURIComponent(u.email)}`)}><Gift /> Free interview code</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => { setResetTarget(u); setResetPw(""); }}><KeyRound /> Reset password</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setFwdResetTarget(u)}><Forward /> Reset forwarding address</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => toggleStatus(u)}>
                        {u.status === "active" ? (<><UserX /> Deactivate</>) : (<><UserCheck /> Activate</>)}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => say(`"View as user" isn't wired yet.`)}><Eye /> View as user</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem destructive onClick={() => setDeleteTarget(u)}><Trash2 /> Delete</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-sm text-muted-foreground">No users match your filters.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {filtered.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-muted-foreground">
            Showing {start + 1}–{Math.min(start + pageSize, filtered.length)} of {filtered.length}
          </span>
          <label className="flex items-center gap-1.5 text-muted-foreground">
            Rows
            <select className={selectCls + " h-8"} value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
              <option>10</option><option>25</option><option>50</option>
            </select>
          </label>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={current <= 1} onClick={() => setPage(current - 1)}><ChevronLeft className="size-4" /> Prev</Button>
            <span className="text-muted-foreground">Page {current} of {pageCount}</span>
            <Button variant="outline" size="sm" disabled={current >= pageCount} onClick={() => setPage(current + 1)}>Next <ChevronRight className="size-4" /></Button>
          </div>
        </div>
      )}

      <UserFormDialog open={formOpen} onOpenChange={setFormOpen} user={editing} plans={plans} onSave={saveUser} />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={`Delete ${deleteTarget?.name ?? "user"}?`}
        description="Permanently removes the account and all of their data. This can't be undone. Consider deactivating instead."
        confirmLabel="Delete permanently"
        destructive
        onConfirm={() => { if (deleteTarget) void doDelete(deleteTarget); }}
      />

      <ConfirmDialog
        open={cancelledTarget !== null}
        onOpenChange={(o) => !o && setCancelledTarget(null)}
        title={`Delete ${cancelledTarget?.user.name ?? "user"} anyway?`}
        description={`${cancelledTarget?.note ?? ""} They chose to keep their account. Delete it only if you have another reason.`}
        confirmLabel="Delete anyway"
        destructive
        onConfirm={() => { if (cancelledTarget) void doDelete(cancelledTarget.user, true); setCancelledTarget(null); }}
      />

      <ConfirmDialog
        open={fwdResetTarget !== null}
        onOpenChange={(o) => !o && setFwdResetTarget(null)}
        title={`Reset forwarding address for ${fwdResetTarget?.name ?? "user"}?`}
        description="Their current address stops working immediately. They will need to add the new address in Gmail and update their filter."
        confirmLabel="Reset address"
        destructive
        onConfirm={() => { if (fwdResetTarget) void doResetForwarding(fwdResetTarget); setFwdResetTarget(null); }}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title={`Delete ${selCount} user(s)?`}
        description="Permanently removes the selected accounts and all of their data. This can't be undone."
        confirmLabel="Delete permanently"
        destructive
        onConfirm={() => void doBulkDelete()}
      />

      {/* Renew */}
      <RenewDialog
        target={renewTarget}
        days={renewDays}
        onDays={setRenewDays}
        busy={renewBusy}
        onClose={() => setRenewTarget(null)}
        onConfirm={() => void doRenew()}
      />

      {/* Reset password */}
      <Dialog open={resetTarget !== null} onOpenChange={(o) => !o && setResetTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset password</DialogTitle>
            <DialogDescription>For {resetTarget?.name}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label>New password</Label>
            <div className="flex items-start gap-2">
              <PasswordField
                className="flex-1 min-w-0"
                value={resetPw}
                onChange={setResetPw}
                placeholder="Create a strong password"
              />
              <Button variant="outline" className="shrink-0" onClick={() => setResetPw(generatePassword())}>Generate</Button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetTarget(null)}>Cancel</Button>
            <Button disabled={!isPasswordValid(resetPw) || resetBusy} onClick={() => void doResetPassword()}>
              {resetBusy ? "Saving…" : "Set password"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const RENEW_PRESETS = [30, 90, 180, 365];
const DAY_MS = 24 * 60 * 60 * 1000;
const fmtDate = (t: number) => new Date(t).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });

/** Renew a user's plan by N days — from their current expiry if it's ahead, else from today. */
function RenewDialog({
  target,
  days,
  onDays,
  busy,
  onClose,
  onConfirm,
}: {
  target: AdminUserRow | null;
  days: string;
  onDays: (v: string) => void;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const n = Number(days);
  const valid = Number.isInteger(n) && n >= 1 && n <= 3650;
  // Row expiry is a date (YYYY-MM-DD); end of that day is close enough for a preview.
  const current = target?.expiresAt ? new Date(`${target.expiresAt}T23:59:59`).getTime() : null;
  const base = Math.max(Date.now(), current ?? 0);
  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Renew plan</DialogTitle>
          <DialogDescription>For {target?.name}{target?.planName ? ` · ${target.planName}` : ""}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="renew-days">Renew for (days)</Label>
            <Input
              id="renew-days"
              type="number"
              inputMode="numeric"
              min={1}
              max={3650}
              value={days}
              onChange={(e) => onDays(e.target.value.replace(/\D/g, "").slice(0, 4))}
              aria-invalid={!valid}
              className="w-32"
            />
            <div className="flex flex-wrap gap-1.5">
              {RENEW_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onDays(String(p))}
                  className={cn(
                    "min-h-9 rounded-md border px-2.5 text-xs font-medium transition-colors",
                    days === String(p) ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted",
                  )}
                >
                  {p} days
                </button>
              ))}
            </div>
            {!valid && <p className="text-xs text-destructive">Enter 1 to 3650 days.</p>}
          </div>
          <dl className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/30 p-3 text-xs">
            <div>
              <dt className="text-muted-foreground">Current expiry</dt>
              <dd className="font-medium">
                {current ? fmtDate(current) : "—"}
                {current && current < Date.now() && <span className="ml-1 text-destructive">(expired)</span>}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">New expiry</dt>
              <dd className="font-medium text-primary">{valid ? fmtDate(base + n * DAY_MS) : "—"}</dd>
            </div>
          </dl>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!valid || busy} onClick={onConfirm}>{busy ? "Renewing…" : "Renew"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Per-user forwarding status (A4). */
function ForwardingCell({ f }: { f: AdminUserRow["forwarding"] }) {
  const mounted = useMounted(); // relative time uses the clock
  if (f && !f.enabled) return <Badge variant="neutral">Turned off by user</Badge>;
  if (f?.lastReceivedAt) {
    return (
      <span className="flex flex-col gap-0.5">
        <Badge variant="success">Working</Badge>
        <span className="text-[11px] text-muted-foreground">
          {mounted ? `Last alert ${timeAgo(f.lastReceivedAt)}` : "\u00a0"}
        </span>
      </span>
    );
  }
  if (f?.confirmedAt) return <Badge variant="warning">Waiting for alert</Badge>;
  // The address exists from the first visit; a Gmail code means setup began.
  if (f?.gmailCodeAt) return <Badge variant="warning">Not confirmed</Badge>;
  return <Badge variant="neutral">Not set up</Badge>;
}
