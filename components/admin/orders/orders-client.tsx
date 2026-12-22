"use client";

// Admin → Orders & Payments: every plan purchase attempt with its status,
// user, plan, amount and gateway references. Table at every width (inside a
// horizontal scroller on small screens), multi-select with CSV export, an
// action menu per row, pagination, and filters. The date range is required and
// defaults to the last 7 days; the stat boxes double as status filters.
//
// The date range is loaded from the server (listOrdersAction); the other
// filters work on that range in the browser.

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Copy, Download, Eye, MoreHorizontal, Search, Send, X } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Badge } from "@/components/admin/ui/badge";
import { toast } from "@/components/admin/ui/toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/admin/ui/dropdown-menu";
import { OrderDetailsDialog } from "@/components/admin/orders/order-details-dialog";
import { OrdersCharts } from "@/components/admin/orders/orders-charts";
import { FilterChip } from "@/components/admin/ui/data-table";
import { invoiceHref, sendInvoice } from "@/components/admin/orders/invoice-links";
import {
  GATEWAY_LABELS,
  ORDER_STATUS_LABELS,
  PERIOD_LABELS,
  formatPaise,
  type AdminOrderRow,
  type GatewayId,
  type OrderStatus,
} from "@/lib/billing-model";
import { listOrdersAction } from "@/actions/admin-payments";
import { dateParam, pick, useInitialQuery, useQuerySync } from "@/lib/admin/url-filters";
import { cn, formatDateTime } from "@/lib/utils";
import { csvCell } from "@/lib/csv";

const STATUS_VARIANT: Record<OrderStatus, "success" | "danger" | "warning" | "neutral"> = {
  paid: "success",
  failed: "danger",
  created: "warning",
  cancelled: "neutral",
};

const KIND_LABELS = { new: "New", renew: "Renewal", upgrade: "Upgrade", ai_interview: "AI interview", ai_interview_package: "AI interview package" } as const;

const selectCls =
  "h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const checkboxCls = "size-4 shrink-0 cursor-pointer rounded border-input accent-primary";

/** yyyy-mm-dd in the viewer's timezone. */
function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
type StatusFilter = OrderStatus | "all" | "unfinished" | "refunded";
const STATUS_FILTERS: StatusFilter[] = ["all", "unfinished", "created", "paid", "failed", "cancelled", "refunded"];

function defaultRange() {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 6); // today + the 6 days before = 7 days
  return { from: ymd(from), to: ymd(to) };
}

export function OrdersClient() {
  const [rows, setRows] = useState<AdminOrderRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [capped, setCapped] = useState(false);
  const mounted = loaded;

  // Filters can arrive in the link (dashboard numbers, bookmarks) and stay in it:
  // ?q=&status=&plan=&gateway=&mode=&from=&to=
  const sp = useInitialQuery();
  const linkRange = (() => {
    const from = dateParam(sp.get("from"));
    const to = dateParam(sp.get("to"));
    return from && to && from <= to ? { from, to } : defaultRange();
  })();
  const [query, setQuery] = useState(sp.get("q") ?? "");
  const [status, setStatus] = useState<StatusFilter>(() =>
    sp.get("status") === "created,failed" ? "unfinished" : pick(sp.get("status"), STATUS_FILTERS, "all"),
  );
  const [plan, setPlan] = useState(sp.get("plan") || "all");
  const [gateway, setGateway] = useState(sp.get("gateway") || "all");
  const [mode, setMode] = useState(() => pick(sp.get("mode"), ["all", "live", "test"] as const, "all"));
  // ?type=ai_interview (from the dashboard's Interview money): interview payments only.
  const [type, setType] = useState(() => pick(sp.get("type"), ["all", "ai_interview"] as const, "all"));
  const [fromInput, setFromInput] = useState(linkRange.from);
  const [toInput, setToInput] = useState(linkRange.to);
  const [range, setRange] = useState(linkRange);
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [details, setDetails] = useState<AdminOrderRow | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  // Both dates are required; the table keeps the last valid range meanwhile.
  const rangeError = !fromInput || !toInput
    ? "Pick both a from and a to date."
    : fromInput > toInput
      ? "The from date must be on or before the to date."
      : "";
  useEffect(() => {
    if (!rangeError) setRange({ from: fromInput, to: toInput });
  }, [fromInput, toInput, rangeError]);

  // Load the range: the viewer's local day bounds, as instants.
  useEffect(() => {
    let live = true;
    const from = new Date(`${range.from}T00:00:00`);
    const to = new Date(`${range.to}T23:59:59.999`);
    listOrdersAction({ from: from.toISOString(), to: to.toISOString() }).then((res) => {
      if (!live) return;
      setRows(res.rows);
      setCapped(res.capped);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [range]);

  // Everything inside the date range: the stat boxes count from this.
  const inRange = useMemo(
    () =>
      rows.filter((r) => {
        const d = ymd(new Date(r.createdAt));
        return d >= range.from && d <= range.to;
      }),
    [rows, range],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return inRange.filter((r) => {
      if (status === "unfinished" ? r.status !== "created" && r.status !== "failed" : status === "refunded" ? r.refundedPaise <= 0 : status !== "all" && r.status !== status) return false;
      if (plan !== "all" && r.planName !== plan) return false;
      if (gateway !== "all" && r.gateway !== gateway) return false;
      if (mode !== "all" && r.mode !== mode) return false;
      if (type !== "all" && r.kind !== type) return false;
      if (!needle) return true;
      return [r.user?.name, r.user?.email, r.planName, r.gatewayOrderId, r.gatewayPaymentId]
        .filter(Boolean)
        .some((v) => (v as string).toLowerCase().includes(needle));
    });
  }, [inRange, query, status, plan, gateway, mode, type]);

  useEffect(() => setPage(1), [query, status, plan, gateway, mode, type, range, pageSize]);
  useQuerySync(
    { q: query.trim(), status, plan, gateway, mode, type, from: range.from, to: range.to },
    { status: "all", plan: "all", gateway: "all", mode: "all", type: "all" },
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * pageSize;
  const paged = filtered.slice(start, start + pageSize);

  const filteredIds = filtered.map((r) => r.id);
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

  const plans = useMemo(() => [...new Set(rows.map((r) => r.planName))].sort(), [rows]);
  const gateways = useMemo(() => [...new Set(rows.map((r) => r.gateway))].sort(), [rows]);

  // The boxes are status filters: they count within the other filters, so a
  // link that narrows to live or interview payments shows matching totals.
  const scoped = inRange.filter(
    (r) =>
      (plan === "all" || r.planName === plan) &&
      (gateway === "all" || r.gateway === gateway) &&
      (mode === "all" || r.mode === mode) &&
      (type === "all" || r.kind === type),
  );
  const paid = scoped.filter((r) => r.status === "paid");
  const stats: { label: string; value: string; status: OrderStatus }[] = [
    { label: "Paid", value: formatPaise(paid.reduce((s, r) => s + r.total, 0), "INR"), status: "paid" },
    { label: "Paid orders", value: String(paid.length), status: "paid" },
    { label: "Failed", value: String(scoped.filter((r) => r.status === "failed").length), status: "failed" },
    { label: "Pending", value: String(scoped.filter((r) => r.status === "created").length), status: "created" },
    { label: "Cancelled", value: String(scoped.filter((r) => r.status === "cancelled").length), status: "cancelled" },
  ];

  async function copy(value: string | null, what: string) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${what} copied`);
    } catch {
      toast.error(`Couldn't copy the ${what.toLowerCase()}`);
    }
  }

  function exportSelected() {
    const chosen = rows.filter((r) => selected.has(r.id));
    const header = ["Date", "User", "Email", "Plan", "Period", "Type", "Status", "Amount", "Currency", "Gateway", "Mode", "Order ID", "Payment ID", "Failure reason"];
    const lines = chosen.map((r) =>
      [
        r.createdAt,
        r.user?.name,
        r.user?.email,
        r.planName,
        r.period ? PERIOD_LABELS[r.period] : "",
        KIND_LABELS[r.kind],
        ORDER_STATUS_LABELS[r.status],
        (r.total / 100).toFixed(2),
        r.currency,
        GATEWAY_LABELS[r.gateway as GatewayId] ?? r.gateway,
        r.mode,
        r.gatewayOrderId,
        r.gatewayPaymentId,
        r.failureReason,
      ]
        .map(csvCell)
        .join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `orders-${range.from}-to-${range.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const selCount = selected.size;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative w-full sm:w-auto sm:min-w-0 sm:max-w-xs sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="User, plan or payment ID"
            aria-label="Search orders"
            className="h-9 pl-8"
          />
        </div>
        <select aria-label="Status" className={selectCls} value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
          <option value="all">All statuses</option>
          <option value="unfinished">Unfinished (pending or failed)</option>
          {(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((s) => (
            <option key={s} value={s}>
              {ORDER_STATUS_LABELS[s]}
            </option>
          ))}
          <option value="refunded">Refunded</option>
        </select>
        <select aria-label="Plan" className={selectCls} value={plan} onChange={(e) => setPlan(e.target.value)}>
          <option value="all">All plans</option>
          {plan !== "all" && !plans.includes(plan) && <option value={plan}>{plan}</option>}
          {plans.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        {type === "ai_interview" && <FilterChip label="AI interview payments only" onClear={() => setType("all")} />}
        <select aria-label="Payment mode" className={selectCls} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
          <option value="all">Live and test</option>
          <option value="live">Live payments</option>
          <option value="test">Test payments</option>
        </select>
        <select aria-label="Gateway" className={selectCls} value={gateway} onChange={(e) => setGateway(e.target.value)}>
          <option value="all">All gateways</option>
          {gateway !== "all" && !gateways.includes(gateway) && <option value={gateway}>{GATEWAY_LABELS[gateway as GatewayId] ?? gateway}</option>}
          {gateways.map((g) => (
            <option key={g} value={g}>
              {GATEWAY_LABELS[g as GatewayId] ?? g}
            </option>
          ))}
        </select>
        <label className="flex flex-col gap-0.5 text-[11px] text-muted-foreground">
          From
          <Input
            type="date"
            required
            value={fromInput}
            max={toInput || undefined}
            onChange={(e) => setFromInput(e.target.value)}
            aria-invalid={!!rangeError}
            className="h-9 w-[9.5rem]"
          />
        </label>
        <label className="flex flex-col gap-0.5 text-[11px] text-muted-foreground">
          To
          <Input
            type="date"
            required
            value={toInput}
            min={fromInput || undefined}
            onChange={(e) => setToInput(e.target.value)}
            aria-invalid={!!rangeError}
            className="h-9 w-[9.5rem]"
          />
        </label>
      </div>
      {rangeError && <p className="-mt-2 text-xs text-destructive">{rangeError}</p>}
      {capped && (
        <p className="-mt-2 text-xs text-muted-foreground">Showing the newest 5,000 orders in this range. Narrow the dates to see the rest.</p>
      )}

      {/* Stat boxes: click to filter by that status, click again to clear */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((s, i) => {
          const active = status === s.status;
          return (
            <button
              key={s.label}
              type="button"
              aria-pressed={active}
              onClick={() => setStatus(active ? "all" : s.status)}
              className={cn(
                "rounded-xl border bg-card px-3 py-2.5 text-left transition-colors hover:border-primary/40",
                i === 0 && "col-span-2 sm:col-span-1", // the money total gets a full row on phones
                active && "border-primary bg-primary/5 ring-2 ring-primary/20",
              )}
            >
              <p className="text-[11px] text-muted-foreground">{s.label}</p>
              <p className="mt-0.5 text-base font-semibold tabular-nums">{mounted ? s.value : "–"}</p>
            </button>
          );
        })}
      </div>

      {/* Bulk actions */}
      {selCount > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <span className="font-medium">{selCount} selected</span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={exportSelected}>
              <Download className="size-4" /> Export CSV
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              <X className="size-4" /> Clear
            </Button>
          </div>
        </div>
      )}

      {/* Table (scrolls sideways inside its box on small screens) */}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[1040px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="w-10 px-3 py-2.5">
                <input ref={headerRef} type="checkbox" className={checkboxCls} checked={allSelected} onChange={toggleAll} aria-label="Select all" />
              </th>
              <th className="px-4 py-2.5 font-medium">Date</th>
              <th className="px-4 py-2.5 font-medium">Invoice</th>
              <th className="px-4 py-2.5 font-medium">User</th>
              <th className="px-4 py-2.5 font-medium">Plan</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 text-right font-medium">Amount</th>
              <th className="px-4 py-2.5 font-medium">Gateway</th>
              <th className="px-4 py-2.5 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {paged.map((r) => (
              <tr
                key={r.id}
                className={cn("border-b border-border align-top last:border-0 hover:bg-muted/40", selected.has(r.id) && "bg-primary/5")}
              >
                <td className="px-3 py-3">
                  <input
                    type="checkbox"
                    className={checkboxCls}
                    checked={selected.has(r.id)}
                    onChange={() => toggleOne(r.id)}
                    aria-label={`Select order ${r.gatewayOrderId ?? r.id}`}
                  />
                </td>
                <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">{formatDateTime(r.createdAt)}</td>
                <td className="px-4 py-2.5 whitespace-nowrap">
                  {r.invoiceNumber ? (
                    <a href={invoiceHref(r.id, false)} target="_blank" rel="noopener" className="font-mono text-xs text-primary underline-offset-4 hover:underline">
                      {r.invoiceNumber}
                    </a>
                  ) : (
                    <span className="text-xs text-muted-foreground">None</span>
                  )}
                </td>
                <td className="px-4 py-2.5">
                  <span className="block truncate">{r.user?.name ?? "Deleted user"}</span>
                  <span className="block truncate text-xs text-muted-foreground">{r.user?.email}</span>
                </td>
                <td className="px-4 py-2.5">
                  <span className="block">{r.planName}</span>
                  <span className="block text-xs whitespace-nowrap text-muted-foreground">
                    {r.period ? `${PERIOD_LABELS[r.period]} · ` : ""}{KIND_LABELS[r.kind]}
                  </span>
                </td>
                <td className="px-4 py-2.5">
                  <Badge variant={STATUS_VARIANT[r.status]}>{ORDER_STATUS_LABELS[r.status]}</Badge>
                  {r.refundedPaise > 0 && (
                    <span className="mt-1 block text-xs whitespace-nowrap text-amber-700">
                      {r.refundedPaise >= r.total ? "Refunded" : `${formatPaise(r.refundedPaise, r.currency)} refunded`}
                    </span>
                  )}
                  {r.failureReason && <span className="mt-1 block text-xs text-muted-foreground">{r.failureReason}</span>}
                </td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">{formatPaise(r.total, r.currency)}</td>
                <td className="px-4 py-2.5 text-xs">
                  <span className="block">
                    {GATEWAY_LABELS[r.gateway as GatewayId] ?? r.gateway}
                    {r.mode === "test" && <span className="ml-1 text-muted-foreground">(test)</span>}
                  </span>
                  <span className="block font-mono text-muted-foreground">{r.gatewayPaymentId ?? r.gatewayOrderId}</span>
                </td>
                <td className="px-4 py-2 text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      aria-label={`Actions for order ${r.gatewayOrderId ?? r.id}`}
                      className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <MoreHorizontal className="size-4" aria-hidden />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onClick={() => {
                          setDetails(r);
                          setDetailsOpen(true);
                        }}
                      >
                        <Eye /> View details
                      </DropdownMenuItem>
                      {r.invoiceNumber && (
                        <>
                          <DropdownMenuItem onClick={() => window.open(invoiceHref(r.id, true), "_self")}>
                            <Download /> Download invoice
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => void sendInvoice(r.id, r.invoiceNumber!)}>
                            <Send /> Send invoice
                          </DropdownMenuItem>
                        </>
                      )}
                      {r.gatewayPaymentId && (
                        <DropdownMenuItem onClick={() => copy(r.gatewayPaymentId, "Payment ID")}>
                          <Copy /> Copy payment ID
                        </DropdownMenuItem>
                      )}
                      {r.gatewayOrderId && (
                        <DropdownMenuItem onClick={() => copy(r.gatewayOrderId, "Order ID")}>
                          <Copy /> Copy order ID
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
            {mounted && filtered.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-sm text-muted-foreground">
                  {inRange.length === 0 ? "No orders in these dates." : "No orders match these filters."}
                </td>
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
              <option>10</option>
              <option>25</option>
              <option>50</option>
            </select>
          </label>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={current <= 1} onClick={() => setPage(current - 1)}>
              <ChevronLeft className="size-4" /> Prev
            </Button>
            <span className="text-muted-foreground">
              Page {current} of {pageCount}
            </span>
            <Button variant="outline" size="sm" disabled={current >= pageCount} onClick={() => setPage(current + 1)}>
              Next <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Charts of the same filtered orders (owner, December 9, 2026). */}
      {loaded && <OrdersCharts rows={filtered} from={range.from} to={range.to} capped={capped} />}

      {/* Always mounted; open toggles (Base UI dialog pattern used across admin). */}
      <OrderDetailsDialog order={details} open={detailsOpen} onOpenChange={setDetailsOpen} />
    </div>
  );
}
