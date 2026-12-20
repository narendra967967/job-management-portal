"use client";

// Admin → Sales → Coupons & discounts (docs/coupons/spec.md C25–C36): the Codes
// tab (every code, the code modal) and the Analytics tab (every use: filters,
// stat boxes, a table and charts). Changes go through actions/admin-coupons.ts.

import { useEffect, useMemo, useState } from "react";
import { Copy, Download, Eye, Gift, Pause, Pencil, Play, Plus, Search, Square } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { DropdownMenuItem } from "@/components/admin/ui/dropdown-menu";
import { Input } from "@/components/admin/ui/input";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { toast } from "@/components/admin/ui/toast";
import {
  BulkBar,
  DateRangeFields,
  RowActions,
  RowCheckbox,
  SelectAllCheckbox,
  StatBox,
  TableBox,
  TablePagination,
  dateRangeError,
  lastDays,
  tableSelectCls,
  usePagination,
  useRowSelection,
  ymd,
} from "@/components/admin/ui/data-table";
import { AQUA, BLUE, Bars, ChartCard, Columns, ORANGE, bucketKey, buckets, count, money, type Series } from "@/components/admin/ui/chart-blocks";
import { CouponModal } from "@/components/admin/coupons/coupon-modal";
import {
  AUDIENCE_LABELS,
  COUPON_STATUSES,
  KIND_LABELS,
  REFUSAL_LABELS,
  STATUS_LABELS,
  TARGET_LABELS,
  statusOf,
  valueLabel,
  codesOffBanner,
  couponSettingsNote,
  type CodeLimits,
  type Audience,
  type Coupon,
  type CouponKind,
  type CouponStatus,
  type CouponTarget,
} from "@/lib/coupons/model";
import type { CouponAttempt, CouponUse } from "@/lib/coupons/model";
import { couponAnalyticsAction, endCouponNowAction, listCouponsAction, saveCouponAction, setCouponsPausedAction } from "@/actions/admin-coupons";
import { pick, useInitialQuery, useQuerySync } from "@/lib/admin/url-filters";
import { useMounted } from "@/lib/use-mounted";
import { cn, formatDateTime } from "@/lib/utils";

type Tab = "codes" | "analytics";

const STATUS_BADGE: Record<CouponStatus, "success" | "warning" | "neutral" | "danger"> = {
  active: "success",
  scheduled: "warning",
  paused: "neutral",
  ended: "neutral",
  used_up: "neutral",
};

function downloadCsv(name: string, header: string[], lines: string[][]) {
  const cell = (v: string) => {
    const s = v.replace(/^[=+\-@]/, "'$&");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [header, ...lines].map((l) => l.map(cell).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function CouponsAdmin({
  coupons: initial,
  plans,
  appUrl,
  freeFor,
  limits,
}: {
  coupons: Coupon[];
  plans: { id: string; name: string }[];
  appUrl: string;
  /** From a ticket or a user's record: open "Free interview for one person" for this email (C28). */
  freeFor: string | null;
  /** Settings' master values, for the notes on codes they switch off or cut down. */
  limits: CodeLimits;
}) {
  const sp = useInitialQuery();
  const [tab, setTab] = useState<Tab>(() => pick(sp.get("tab"), ["codes", "analytics"] as const, "codes"));
  const [codeFilter, setCodeFilter] = useState(sp.get("code") ?? "all");
  const [coupons, setCoupons] = useState(initial);
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Coupons & discounts" className="inline-flex rounded-xl bg-muted/70 p-1">
        {(
          [
            ["codes", "Codes"],
            ["analytics", "Analytics"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn("min-h-11 rounded-lg px-4 text-sm font-medium sm:min-h-9", tab === id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "codes" ? (
        <CodesTab
          coupons={coupons}
          setCoupons={setCoupons}
          plans={plans}
          appUrl={appUrl}
          freeFor={freeFor}
          limits={limits}
          onSeeUses={(code) => {
            setCodeFilter(code);
            setTab("analytics");
          }}
        />
      ) : (
        <AnalyticsTab coupons={coupons} code={codeFilter} setCode={setCodeFilter} />
      )}
    </div>
  );
}

/* ---------------- Codes ---------------- */

function CodesTab({
  coupons,
  setCoupons,
  plans,
  appUrl,
  freeFor,
  limits,
  onSeeUses,
}: {
  coupons: Coupon[];
  setCoupons: React.Dispatch<React.SetStateAction<Coupon[]>>;
  plans: { id: string; name: string }[];
  appUrl: string;
  freeFor: string | null;
  limits: CodeLimits;
  onSeeUses: (code: string) => void;
}) {
  const offBanner = codesOffBanner(limits, "coupons");
  const mounted = useMounted();
  const sp = useInitialQuery();
  const [query, setQuery] = useState(sp.get("q") ?? "");
  const [status, setStatus] = useState<"all" | CouponStatus>(() => pick(sp.get("status"), ["all", ...COUPON_STATUSES], "all"));
  const [kind, setKind] = useState<"all" | CouponKind>("all");
  const [target, setTarget] = useState<"all" | CouponTarget>("all");
  const [editing, setEditing] = useState<{ coupon: Coupon | null; preset?: "free_for_one"; email?: string } | null>(() =>
    freeFor ? { coupon: null, preset: "free_for_one", email: freeFor } : null,
  );
  const [confirm, setConfirm] = useState<{ title: string; description: string; label: string; run: () => void } | null>(null);
  useQuerySync({ q: query.trim(), status }, { status: "all" });

  const now = mounted ? Date.now() : 0;
  const statusOfC = (c: Coupon) => (mounted ? statusOf(c, now) : "active");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return coupons.filter(
      (c) =>
        (status === "all" || statusOfC(c) === status) &&
        (kind === "all" || c.kind === kind) &&
        (target === "all" || c.targets.includes(target)) &&
        (!needle || [c.code, c.note, ...c.emails].some((v) => v.toLowerCase().includes(needle))),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupons, query, status, kind, target, mounted]);
  const selection = useRowSelection(filtered.map((c) => c.id));
  const paging = usePagination(filtered, `${query}|${status}|${kind}|${target}`);
  const n = (s: CouponStatus) => String(coupons.filter((c) => statusOfC(c) === s).length);
  const planNames = Object.fromEntries(plans.map((p) => [p.id, p.name]));

  const refresh = async () => setCoupons(await listCouponsAction());
  const pause = async (ids: string[], paused: boolean) => {
    const r = await setCouponsPausedAction(ids, paused);
    if (r.ok) toast.success(paused ? (ids.length === 1 ? "Code paused" : `${ids.length} codes paused`) : "Code resumed");
    else toast.error("Not changed", r.error);
    await refresh();
  };
  const endNow = async (id: string) => {
    const r = await endCouponNowAction(id);
    if (r.ok) toast.success("Code ended", "Its uses so far stay on record.");
    else toast.error("Not ended", r.error);
    await refresh();
  };
  // The link opens the page where the code is used; the app keeps the code for the visit (C17).
  const copyLink = (c: Coupon) => {
    const path = c.targets.includes("plans") ? "/settings?tab=plan" : c.targets.includes("packages") && c.kind !== "free_interview" ? "/mock-interviews/packages?" : "/mock-interviews/ai/new?";
    void navigator.clipboard?.writeText(`${appUrl}${path}${path.endsWith("?") ? "" : "&"}code=${encodeURIComponent(c.code)}`);
    toast.success("Link copied", "It opens Jobtiva with the code filled in at checkout.");
  };

  return (
    <div className="space-y-4">
      {offBanner && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {offBanner}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative w-full sm:w-auto sm:max-w-xs sm:min-w-48 sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Code, note or email" aria-label="Search codes" className="h-9 pl-8" />
        </div>
        <select aria-label="Kind" className={tableSelectCls} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="all">All kinds</option>
          {(Object.keys(KIND_LABELS) as CouponKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABELS[k]}
            </option>
          ))}
        </select>
        <select aria-label="Works on" className={tableSelectCls} value={target} onChange={(e) => setTarget(e.target.value as typeof target)}>
          <option value="all">Works on anything</option>
          {(Object.keys(TARGET_LABELS) as CouponTarget[]).map((t) => (
            <option key={t} value={t}>
              {TARGET_LABELS[t]}
            </option>
          ))}
        </select>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" className="h-11 sm:h-9" onClick={() => setEditing({ coupon: null, preset: "free_for_one" })}>
            <Gift className="size-4" /> Free interview for one person
          </Button>
          <Button className="h-11 sm:h-9" onClick={() => setEditing({ coupon: null })}>
            <Plus className="size-4" /> New code
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatBox label="All codes" value={String(coupons.length)} active={status === "all"} onClick={() => setStatus("all")} />
        {COUPON_STATUSES.map((s) => (
          <StatBox key={s} label={STATUS_LABELS[s]} value={n(s)} active={status === s} onClick={() => setStatus(status === s ? "all" : s)} />
        ))}
      </div>

      <BulkBar selection={selection}>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            downloadCsv(
              "coupon-codes.csv",
              ["Code", "Note", "Discount", "Works on", "Who", "Uses", "Limit", "Status", "Revenue (INR)", "Discount given (INR)", "Starts", "Ends"],
              coupons
                .filter((c) => selection.isSelected(c.id))
                .map((c) => [
                  c.code,
                  c.note,
                  valueLabel(c),
                  c.targets.map((t) => TARGET_LABELS[t]).join("; "),
                  AUDIENCE_LABELS[c.audience],
                  String(c.uses),
                  c.totalLimit === null ? "" : String(c.totalLimit),
                  STATUS_LABELS[statusOfC(c)],
                  String(c.revenuePaise / 100),
                  String(c.discountPaise / 100),
                  c.startsAt ?? "",
                  c.endsAt ?? "",
                ]),
            )
          }
        >
          <Download className="size-4" /> Export CSV
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void pause([...selection.selected], true);
            selection.clear();
          }}
        >
          <Pause className="size-4" /> Pause
        </Button>
      </BulkBar>

      <TableBox minWidth={1040}>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="w-10 px-3 py-2.5">
              <SelectAllCheckbox selection={selection} />
            </th>
            <th className="px-4 py-2.5 font-medium">Code</th>
            <th className="px-4 py-2.5 font-medium">Discount</th>
            <th className="px-4 py-2.5 font-medium">Works on</th>
            <th className="px-4 py-2.5 font-medium">Who</th>
            <th className="px-4 py-2.5 text-right font-medium">Uses</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="px-4 py-2.5 text-right font-medium">Brought in</th>
            <th className="px-4 py-2.5 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {paging.paged.map((c) => {
            const st = statusOfC(c);
            return (
              <tr key={c.id} className={cn("border-b border-border align-top last:border-0 hover:bg-muted/40", selection.isSelected(c.id) && "bg-primary/5")}>
                <td className="px-3 py-3">
                  <RowCheckbox selection={selection} id={c.id} label={c.code} />
                </td>
                <td className="max-w-[14rem] px-4 py-2.5">
                  <button type="button" onClick={() => setEditing({ coupon: c })} className="font-mono text-sm font-semibold hover:underline">
                    {c.code}
                  </button>
                  {c.note && <span className="block truncate text-xs text-muted-foreground">{c.note}</span>}
                </td>
                <td className="px-4 py-2.5">
                  {valueLabel(c)}
                  {couponSettingsNote(c, limits) && <span className="block text-xs text-amber-700">{couponSettingsNote(c, limits)}</span>}
                </td>
                <td className="px-4 py-2.5 text-xs">{c.kind === "free_interview" ? TARGET_LABELS.ai_interviews : c.targets.map((t) => TARGET_LABELS[t]).join(", ")}</td>
                <td className="px-4 py-2.5 text-xs">
                  {AUDIENCE_LABELS[c.audience]}
                  {c.audience === "emails" && <span className="block text-muted-foreground">{c.emails.length === 1 ? c.emails[0] : `${c.emails.length} people`}</span>}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {c.uses}
                  {c.totalLimit !== null && <span className="text-muted-foreground"> / {c.totalLimit}</span>}
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap">
                  <Badge variant={STATUS_BADGE[st]}>{STATUS_LABELS[st]}</Badge>
                  {(c.endsAt || c.startsAt) && (
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {mounted ? (st === "scheduled" && c.startsAt ? `Starts ${formatDateTime(c.startsAt)}` : c.endsAt ? `${st === "ended" ? "Ended" : "Ends"} ${formatDateTime(c.endsAt)}` : "") : ""}
                    </span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
                  {money(c.revenuePaise)}
                  <span className="block text-xs text-muted-foreground">{money(c.discountPaise)} off</span>
                </td>
                <td className="px-4 py-2 text-right">
                  <RowActions label={c.code}>
                    <DropdownMenuItem onClick={() => setEditing({ coupon: c })}>
                      <Pencil /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onSeeUses(c.code)}>
                      <Eye /> See uses
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => copyLink(c)}>
                      <Copy /> Copy checkout link
                    </DropdownMenuItem>
                    {st !== "ended" && (
                      <DropdownMenuItem onClick={() => void pause([c.id], !c.paused)}>
                        {c.paused ? <Play /> : <Pause />} {c.paused ? "Resume" : "Pause"}
                      </DropdownMenuItem>
                    )}
                    {st !== "ended" && (
                      <DropdownMenuItem
                        destructive
                        onClick={() =>
                          setConfirm({
                            title: `End ${c.code} now?`,
                            description: "Nobody can use it after this. Uses so far stay on record.",
                            label: "End now",
                            run: () => void endNow(c.id),
                          })
                        }
                      >
                        <Square /> End now
                      </DropdownMenuItem>
                    )}
                  </RowActions>
                </td>
              </tr>
            );
          })}
          {filtered.length === 0 && (
            <tr>
              <td colSpan={9} className="px-4 py-10 text-center text-sm text-muted-foreground">
                No codes match these filters.
              </td>
            </tr>
          )}
        </tbody>
      </TableBox>
      <TablePagination paging={paging} />

      <CouponModal
        open={editing !== null}
        coupon={editing?.coupon ?? null}
        preset={editing?.preset}
        presetEmail={editing?.email}
        plans={plans}
        planNames={planNames}
        existingCodes={coupons.filter((c) => c.id !== editing?.coupon?.id).map((c) => c.code)}
        onClose={() => setEditing(null)}
        onSave={async (draft) => {
          const r = await saveCouponAction(draft);
          if (!r.ok) return r.error;
          setCoupons((cur) => (cur.some((c) => c.id === r.coupon.id) ? cur.map((c) => (c.id === r.coupon.id ? r.coupon : c)) : [r.coupon, ...cur]));
          setEditing(null);
          toast.success(draft.id ? "Code saved" : "Code created", r.coupon.code);
          return null;
        }}
      />
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        confirmLabel={confirm?.label}
        destructive
        onConfirm={() => confirm?.run()}
      />
    </div>
  );
}

/* ---------------- Analytics ---------------- */

const OTHER = "#9ca3af";
/** Who used a code. Deleted accounts have no email left, so each of their uses counts as its own person. */
const personOf = (u: CouponUse) => u.user.email || u.id;

function AnalyticsTab({ coupons, code, setCode }: { coupons: Coupon[]; code: string; setCode: (c: string) => void }) {
  const mounted = useMounted();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"all" | CouponKind>("all");
  const [target, setTarget] = useState<"all" | CouponTarget>("all");
  const [result, setResult] = useState<"all" | CouponUse["status"]>("all");
  const [audience, setAudience] = useState<"all" | Audience>("all");
  const [mode, setMode] = useState<"all" | "live" | "test">("all");
  const [box, setBox] = useState<"all" | "free">("all");
  const [fromInput, setFromInput] = useState(lastDays(7).from);
  const [toInput, setToInput] = useState(lastDays(7).to);
  const rangeError = dateRangeError(fromInput, toInput);
  const range = rangeError ? lastDays(7) : { from: fromInput, to: toInput };
  useQuerySync({ code: code === "all" ? "" : code }, {});

  // Load the range from the server: the viewer's local day bounds, as instants.
  const [data, setData] = useState<{ uses: CouponUse[]; attempts: CouponAttempt[]; capped: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    const from = new Date(`${range.from}T00:00:00`);
    const to = new Date(`${range.to}T23:59:59.999`);
    couponAnalyticsAction({ from: from.toISOString(), to: to.toISOString() }).then((r) => live && setData(r ?? { uses: [], attempts: [], capped: false }));
    return () => {
      live = false;
    };
  }, [range.from, range.to]);
  const uses = useMemo(() => data?.uses ?? [], [data]);
  const attempts = data?.attempts ?? [];

  const inRange = (iso: string) => {
    const d = ymd(new Date(iso));
    return d >= range.from && d <= range.to;
  };
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return uses.filter(
      (u) =>
        inRange(u.at) &&
        (code === "all" || u.code === code) &&
        (kind === "all" || u.kind === kind) &&
        (target === "all" || u.target === target) &&
        (result === "all" || u.status === result) &&
        (audience === "all" || u.audience === audience) &&
        (mode === "all" || u.mode === mode) &&
        (box === "all" || u.kind === "free_interview") &&
        (!needle || [u.user.name, u.user.email, u.code, u.invoiceNo ?? ""].some((v) => v.toLowerCase().includes(needle))),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uses, query, code, kind, target, result, audience, mode, box, range.from, range.to]);
  const usedRows = filtered.filter((u) => u.status === "used");
  const stats = {
    uses: usedRows.length,
    people: new Set(usedRows.map(personOf)).size,
    revenue: usedRows.reduce((n, u) => n + u.paidPaise, 0),
    discount: usedRows.reduce((n, u) => n + u.discountPaise, 0),
    free: usedRows.filter((u) => u.kind === "free_interview").length,
  };
  const selection = useRowSelection(filtered.map((u) => u.id));
  const paging = usePagination(filtered, `${query}|${code}|${kind}|${target}|${result}|${audience}|${mode}|${box}|${range.from}|${range.to}`);
  const codes = [...new Set(coupons.map((c) => c.code))].sort();
  const attemptsIn = attempts.filter((a) => inRange(a.at) && (code === "all" || a.code === code));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative w-full sm:w-auto sm:max-w-xs sm:min-w-48 sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, email, code or invoice" aria-label="Search uses" className="h-9 pl-8" />
        </div>
        <select aria-label="Code" className={tableSelectCls} value={code} onChange={(e) => setCode(e.target.value)}>
          <option value="all">All codes</option>
          {codes.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select aria-label="Kind" className={tableSelectCls} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="all">All kinds</option>
          {(Object.keys(KIND_LABELS) as CouponKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABELS[k]}
            </option>
          ))}
        </select>
        <select aria-label="Used on" className={tableSelectCls} value={target} onChange={(e) => setTarget(e.target.value as typeof target)}>
          <option value="all">Used on anything</option>
          {(Object.keys(TARGET_LABELS) as CouponTarget[]).map((t) => (
            <option key={t} value={t}>
              {TARGET_LABELS[t]}
            </option>
          ))}
        </select>
        <select aria-label="Result" className={tableSelectCls} value={result} onChange={(e) => setResult(e.target.value as typeof result)}>
          <option value="all">Any result</option>
          <option value="used">Used</option>
          <option value="held">Held at checkout</option>
          <option value="released">Released (not paid)</option>
        </select>
        <select aria-label="Who" className={tableSelectCls} value={audience} onChange={(e) => setAudience(e.target.value as typeof audience)}>
          <option value="all">Anyone</option>
          {(Object.keys(AUDIENCE_LABELS) as Audience[]).map((a) => (
            <option key={a} value={a}>
              {AUDIENCE_LABELS[a]}
            </option>
          ))}
        </select>
        <select aria-label="Payment mode" className={tableSelectCls} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
          <option value="all">Live and test</option>
          <option value="live">Live</option>
          <option value="test">Test</option>
        </select>
        <DateRangeFields from={fromInput} to={toInput} onFrom={setFromInput} onTo={setToInput} error={rangeError} />
      </div>
      {rangeError && <p className="-mt-2 text-xs text-destructive">{rangeError}</p>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatBox label="Uses" value={count(stats.uses)} active={box === "all" && result === "used"} onClick={() => setResult(result === "used" ? "all" : "used")} />
        <StatBox label="People" value={count(stats.people)} active={false} onClick={() => setResult("used")} />
        <StatBox label="Revenue with codes" value={money(stats.revenue)} active={false} onClick={() => setResult("used")} />
        <StatBox label="Discount given" value={money(stats.discount)} active={false} onClick={() => setResult("used")} />
        <StatBox label="Free interviews" value={count(stats.free)} active={box === "free"} onClick={() => setBox(box === "free" ? "all" : "free")} />
      </div>

      <BulkBar selection={selection}>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            downloadCsv(
              `coupon-uses-${range.from}-to-${range.to}.csv`,
              ["When", "Name", "Email", "Code", "Used on", "Price before (INR)", "Off (INR)", "Paid (INR)", "Result", "Mode", "Invoice"],
              filtered
                .filter((u) => selection.isSelected(u.id))
                .map((u) => [u.at, u.user.name, u.user.email, u.code, TARGET_LABELS[u.target], String(u.pricePaise / 100), String(u.discountPaise / 100), String(u.paidPaise / 100), u.status, u.mode, u.invoiceNo ?? ""]),
            )
          }
        >
          <Download className="size-4" /> Export CSV
        </Button>
      </BulkBar>

      <TableBox minWidth={980}>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="w-10 px-3 py-2.5">
              <SelectAllCheckbox selection={selection} />
            </th>
            <th className="px-4 py-2.5 font-medium">When</th>
            <th className="px-4 py-2.5 font-medium">Who</th>
            <th className="px-4 py-2.5 font-medium">Code</th>
            <th className="px-4 py-2.5 font-medium">Used on</th>
            <th className="px-4 py-2.5 text-right font-medium">Price</th>
            <th className="px-4 py-2.5 text-right font-medium">Off</th>
            <th className="px-4 py-2.5 text-right font-medium">Paid</th>
            <th className="px-4 py-2.5 font-medium">Result</th>
          </tr>
        </thead>
        <tbody>
          {paging.paged.map((u) => (
            <tr key={u.id} className={cn("border-b border-border align-top last:border-0 hover:bg-muted/40", selection.isSelected(u.id) && "bg-primary/5")}>
              <td className="px-3 py-3">
                <RowCheckbox selection={selection} id={u.id} label={`${u.user.name}, ${u.code}`} />
              </td>
              <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">{mounted ? formatDateTime(u.at) : ""}</td>
              <td className="max-w-[14rem] px-4 py-2.5">
                <span className="block truncate">{u.user.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{u.user.email}</span>
              </td>
              <td className="px-4 py-2.5 font-mono text-xs font-semibold">{u.code}</td>
              <td className="px-4 py-2.5 text-xs">{TARGET_LABELS[u.target]}</td>
              <td className="px-4 py-2.5 text-right tabular-nums">{money(u.pricePaise)}</td>
              <td className="px-4 py-2.5 text-right text-emerald-700 tabular-nums">−{money(u.discountPaise)}</td>
              <td className="px-4 py-2.5 text-right tabular-nums">
                {u.kind === "free_interview" ? "Free" : u.status === "used" ? money(u.paidPaise) : "-"}
                {u.invoiceNo && <span className="block text-xs text-muted-foreground">{u.invoiceNo}</span>}
              </td>
              <td className="px-4 py-2.5 whitespace-nowrap">
                <Badge variant={u.status === "used" ? "success" : u.status === "held" ? "warning" : "neutral"}>{u.status === "used" ? "Used" : u.status === "held" ? "Held" : "Released"}</Badge>
                {u.mode === "test" && <span className="ml-1 text-xs text-muted-foreground">test</span>}
              </td>
            </tr>
          ))}
          {filtered.length === 0 && (
            <tr>
              <td colSpan={9} className="px-4 py-10 text-center text-sm text-muted-foreground">
                {data ? "No code uses match these filters." : "Loading…"}
              </td>
            </tr>
          )}
        </tbody>
      </TableBox>
      <TablePagination paging={paging} />

      <CouponCharts uses={filtered} attempts={attemptsIn} from={range.from} to={range.to} />
    </div>
  );
}

/* ---------------- charts (C34) ---------------- */

function CouponCharts({ uses, attempts, from, to }: { uses: CouponUse[]; attempts: CouponAttempt[]; from: string; to: string }) {
  const d = useMemo(() => {
    const { unit, keys, labels } = buckets(from, to);
    const at = new Map(keys.map((k, i) => [k, i]));
    const idx = (iso: string) => at.get(bucketKey(new Date(iso), unit)) ?? -1;
    const zero = () => keys.map(() => 0);
    const used = uses.filter((u) => u.status === "used");

    // 1. Revenue and discount over time.
    const paid = zero();
    const off = zero();
    for (const u of used) {
      const i = idx(u.at);
      if (i >= 0) {
        paid[i] += u.paidPaise;
        off[i] += u.discountPaise;
      }
    }
    // 2. Top codes by revenue, with their discount (top 7 + Other).
    const byCode = new Map<string, [number, number]>();
    for (const u of used) {
      const v = byCode.get(u.code) ?? [0, 0];
      v[0] += u.paidPaise;
      v[1] += u.discountPaise;
      byCode.set(u.code, v);
    }
    let codeItems = [...byCode.entries()].map(([label, v]) => ({ label, values: [...v] })).sort((a, b) => b.values[0] - a.values[0]);
    if (codeItems.length > 8) codeItems = [...codeItems.slice(0, 7), { label: "Other codes", values: codeItems.slice(7).reduce((acc, it) => [acc[0] + it.values[0], acc[1] + it.values[1]], [0, 0]) }];
    // 3. Revenue by what codes were used on.
    const targets = Object.keys(TARGET_LABELS) as CouponTarget[];
    const byTarget = targets.map((t) => ({ label: TARGET_LABELS[t], values: [used.filter((u) => u.target === t).reduce((n, u) => n + u.paidPaise, 0)] }));
    // 4. Uses over time, by code: the top 3 and the rest as Other.
    const topCodes = [...new Set(used.map((u) => u.code))].sort((a, b) => used.filter((u) => u.code === b).length - used.filter((u) => u.code === a).length).slice(0, 3);
    const useSeries: Series[] = [
      ...topCodes.map((c, i) => ({ key: c, label: c, color: [BLUE, ORANGE, AQUA][i] })),
      ...(used.some((u) => !topCodes.includes(u.code)) ? [{ key: "_other", label: "Other codes", color: OTHER }] : []),
    ];
    const useValues = useSeries.map(() => zero());
    for (const u of used) {
      const s = topCodes.indexOf(u.code);
      const i = idx(u.at);
      if (i >= 0) useValues[s >= 0 ? s : useSeries.length - 1][i]++;
    }
    // 5. Codes tried vs accepted, and why refused.
    const accepted = zero();
    const refused = zero();
    const reasons = new Map<string, number>();
    for (const a of attempts) {
      const i = idx(a.at);
      if (i >= 0) (a.accepted ? accepted : refused)[i]++;
      if (!a.accepted && a.reason) reasons.set(REFUSAL_LABELS[a.reason], (reasons.get(REFUSAL_LABELS[a.reason]) ?? 0) + 1);
    }
    const reasonItems = [...reasons.entries()].map(([label, n]) => ({ label, values: [n] })).sort((a, b) => b.values[0] - a.values[0]).slice(0, 8);
    // 6. Free AI interviews given.
    const free = zero();
    for (const u of used) if (u.kind === "free_interview") {
      const i = idx(u.at);
      if (i >= 0) free[i]++;
    }
    // 7. First-time payers vs returning people, per period (each person once).
    const first = zero();
    const back = zero();
    const seen = keys.map(() => new Set<string>());
    for (const u of used) {
      const i = idx(u.at);
      if (i < 0 || seen[i].has(personOf(u))) continue;
      seen[i].add(personOf(u));
      (u.firstTime ? first : back)[i]++;
    }
    // 8. Uses by audience.
    const audiences = Object.keys(AUDIENCE_LABELS) as Audience[];
    const byAudience = audiences.map((a) => ({ label: AUDIENCE_LABELS[a], values: [used.filter((u) => u.audience === a).length] }));
    return { unit, labels, paid, off, codeItems, byTarget, useSeries, useValues, accepted, refused, reasonItems, free, first, back, byAudience, usedCount: used.length, attemptCount: attempts.length };
  }, [uses, attempts, from, to]);

  const per = d.unit === "day" ? "day" : d.unit === "week" ? "week" : "month";
  const head0 = d.unit === "month" ? "Month" : d.unit === "week" ? "Week of" : "Day";
  const timeTable = (series: Series[], values: number[][], fmt: (n: number) => string) => ({ head: [head0, ...series.map((s) => s.label)], rows: d.labels.map((l, i) => [l, ...series.map((_, j) => fmt(values[j][i]))]) });
  const noUses = d.usedCount === 0 && "No code uses in this selection.";
  const moneySeries: Series[] = [
    { key: "paid", label: "Paid", color: BLUE },
    { key: "off", label: "Discount", color: ORANGE },
  ];
  const triedSeries: Series[] = [
    { key: "ok", label: "Accepted", color: BLUE },
    { key: "no", label: "Refused", color: ORANGE },
  ];
  const custSeries: Series[] = [
    { key: "first", label: "First-time", color: BLUE },
    { key: "back", label: "Returning", color: ORANGE },
  ];
  const grid = "grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2";

  return (
    <div className="space-y-6 pt-2">
      <div className="space-y-3">
        <h2 className="text-base font-semibold">Money</h2>
        <ChartCard title="Revenue and discount over time" info={`What people paid with codes and what the codes took off, per ${per}. Together they're the price before the code.`} legend={moneySeries} empty={noUses} table={timeTable(moneySeries, [d.paid, d.off], money)}>
          <Columns grid={{ labels: d.labels, series: moneySeries, values: [d.paid, d.off] }} fmt={money} ariaLabel={`Paid and discount per ${per}`} />
        </ChartCard>
        <div className={grid}>
          <ChartCard title="Top codes by revenue" info="What each code brought in, and what it took off. Top 7, the rest as Other codes." legend={moneySeries} empty={noUses} table={{ head: ["Code", "Paid", "Discount"], rows: d.codeItems.map((c) => [c.label, money(c.values[0]), money(c.values[1])]) }}>
            <Bars items={d.codeItems} series={moneySeries} fmt={money} ariaLabel="Revenue and discount by code" />
          </ChartCard>
          <ChartCard title="Revenue by what codes were used on" empty={noUses} table={{ head: ["Used on", "Paid"], rows: d.byTarget.map((t) => [t.label, money(t.values[0])]) }}>
            <Bars items={d.byTarget} series={[{ key: "v", label: "Paid", color: BLUE }]} fmt={money} ariaLabel="Revenue by what codes were used on" />
          </ChartCard>
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-semibold">Use</h2>
        <div className={grid}>
          <ChartCard title="Uses over time" info={`Uses per ${per}, by code: the three most used and the rest as Other codes.`} legend={d.useSeries} empty={noUses} table={timeTable(d.useSeries, d.useValues, count)}>
            <Columns grid={{ labels: d.labels, series: d.useSeries, values: d.useValues }} fmt={count} ariaLabel={`Code uses per ${per}, by code`} />
          </ChartCard>
          <ChartCard title="Codes tried vs accepted" info={`Every code typed at checkout per ${per}, accepted or refused.`} legend={triedSeries} empty={d.attemptCount === 0 && "No codes were tried in this selection."} table={timeTable(triedSeries, [d.accepted, d.refused], count)}>
            <Columns grid={{ labels: d.labels, series: triedSeries, values: [d.accepted, d.refused] }} fmt={count} ariaLabel={`Codes tried per ${per}, accepted and refused`} />
          </ChartCard>
          <ChartCard title="Why codes were refused" empty={d.reasonItems.length === 0 && "No refused codes in this selection."} table={{ head: ["Reason", "Times"], rows: d.reasonItems.map((r) => [r.label, count(r.values[0])]) }}>
            <Bars items={d.reasonItems} series={[{ key: "n", label: "Times", color: BLUE }]} fmt={count} ariaLabel="Refused codes by reason" />
          </ChartCard>
          <ChartCard title="Free AI interviews given" info={`Interviews booked free with a code, per ${per}.`} empty={d.free.every((n) => n === 0) && "No free interviews in this selection."} table={timeTable([{ key: "f", label: "Free interviews", color: BLUE }], [d.free], count)}>
            <Columns grid={{ labels: d.labels, series: [{ key: "f", label: "Free interviews", color: BLUE }], values: [d.free] }} fmt={count} ariaLabel={`Free AI interviews per ${per}`} />
          </ChartCard>
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-semibold">Customers</h2>
        <div className={grid}>
          <ChartCard title="First-time vs returning" info={`People who used a code per ${per}. First-time means it came with their first payment ever.`} legend={custSeries} empty={noUses} table={timeTable(custSeries, [d.first, d.back], count)}>
            <Columns grid={{ labels: d.labels, series: custSeries, values: [d.first, d.back] }} fmt={count} ariaLabel={`People using codes per ${per}, first-time and returning`} />
          </ChartCard>
          <ChartCard title="Uses by who the code was for" empty={noUses} table={{ head: ["Who", "Uses"], rows: d.byAudience.map((a) => [a.label, count(a.values[0])]) }}>
            <Bars items={d.byAudience} series={[{ key: "n", label: "Uses", color: BLUE }]} fmt={count} ariaLabel="Uses by who the code was for" />
          </ChartCard>
        </div>
      </div>
    </div>
  );
}
