"use client";

// The partner's dashboard (docs/referrals/spec.md F23–F26): their wallet, codes,
// sales with commission, payouts and charts. The same screen behind the private
// link and the /influencer sign-in. Buyers appear as first name + last initial,
// never with contact details (F24, F25).

import { useMemo, useState } from "react";
import { Copy, Download, Eye, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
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
} from "@/components/ui/data-table";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { csvRupees, downloadCsv } from "@/lib/csv";
import { AQUA, BLUE, Bars, ChartCard, Columns, ORANGE, bucketKey, buckets, money, type Series } from "@/components/admin/ui/chart-blocks";
import {
  COMMISSION_STATUS_LABELS,
  earns,
  PAYOUT_METHOD_LABELS,
  TARGETS,
  TARGET_LABELS,
  balances,
  termsLabel,
  type CommissionStatus,
  type Partner,
  type Payout,
  type ReferralCode,
  type Sale,
  type Target,
} from "@/lib/referrals/model";
import { useMounted } from "@/lib/use-mounted";
import { cn, formatDateTime } from "@/lib/utils";

const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const STATUS_TONE: Record<CommissionStatus, string> = {
  pending: "bg-amber-50 text-amber-800",
  available: "bg-primary/10 text-primary",
  paid: "bg-emerald-50 text-emerald-800",
  reversed: "bg-muted text-muted-foreground line-through",
  test: "bg-muted text-muted-foreground",
};
const TARGET_COLOR: Record<Target, string> = { plans: BLUE, packages: ORANGE, ai_interviews: AQUA };

export function PartnerDashboard({
  partner,
  codes,
  sales,
  payouts,
  appUrl,
  program,
}: {
  partner: Pick<Partner, "name" | "holdDays">;
  codes: ReferralCode[];
  sales: Sale[];
  payouts: Payout[];
  appUrl: string;
  /** Settings → Referrals: codes paused for everyone, and the smallest payout. */
  program: { on: boolean; minPayoutPaise: number };
}) {
  const mounted = useMounted();
  const now = mounted ? Date.now() : 0;
  const wallet = balances(sales, payouts, now || undefined);
  const nextAvailable = mounted
    ? sales
        .filter((s) => s.status === "pending")
        .map((s) => s.availableOn)
        .sort()[0]
    : undefined;

  const [query, setQuery] = useState("");
  const [code, setCode] = useState("all");
  const [target, setTarget] = useState<"all" | Target>("all");
  const [status, setStatus] = useState<"all" | CommissionStatus>("all");
  const [fromInput, setFromInput] = useState(lastDays(7).from);
  const [toInput, setToInput] = useState(lastDays(7).to);
  const rangeError = dateRangeError(fromInput, toInput);
  const range = rangeError ? lastDays(7) : { from: fromInput, to: toInput };

  const inRange = useMemo(
    () =>
      sales.filter((s) => {
        const d = ymd(new Date(s.at));
        return d >= range.from && d <= range.to;
      }),
    [sales, range.from, range.to],
  );
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return inRange.filter(
      (s) =>
        (code === "all" || s.code === code) &&
        (target === "all" || s.target === target) &&
        (status === "all" || s.status === status) &&
        (!needle || [s.buyer, s.item, s.code].some((v) => v.toLowerCase().includes(needle))),
    );
  }, [inRange, query, code, target, status]);
  const paging = usePagination(filtered, `${query}|${code}|${target}|${status}|${range.from}|${range.to}`);
  const payPaging = usePagination(payouts, "payouts");
  const saleSel = useRowSelection(filtered.map((s) => s.id));
  const paySel = useRowSelection(payouts.map((p) => p.id));
  const [details, setDetails] = useState<Sale | null>(null);
  const exportSales = () =>
    downloadCsv(
      `my-sales-${range.from}-to-${range.to}.csv`,
      ["Date", "Buyer", "Bought", "What", "Code", "Price (INR)", "Their discount (INR)", "Paid before GST (INR)", "Commission %", "Commission (INR)", "Status"],
      filtered.filter((s) => saleSel.isSelected(s.id)).map((s) => [s.at, s.buyer, s.item, TARGET_LABELS[s.target], s.code, csvRupees(s.priceBeforePaise), csvRupees(s.discountPaise), csvRupees(s.taxablePaise), s.commissionPercent, csvRupees(s.commissionPaise), COMMISSION_STATUS_LABELS[s.status]]),
    );
  const exportPayouts = () =>
    downloadCsv(
      "my-payouts.csv",
      ["Paid on", "Amount (INR)", "Method", "Reference"],
      payouts.filter((p) => paySel.isSelected(p.id)).map((p) => [p.paidOn.slice(0, 10), csvRupees(p.amountPaise), PAYOUT_METHOD_LABELS[p.method], p.reference]),
    );

  const copyLink = (c: ReferralCode) => {
    void navigator.clipboard?.writeText(`${appUrl}/?code=${encodeURIComponent(c.code)}`);
    toast.success("Link copied", `People who open it have ${c.code} filled in when they pay.`);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">{partner.name}</h1>
        {nextAvailable && <p className="mt-1 text-sm text-muted-foreground">Next commission available on {longDate(nextAvailable)}.</p>}
      </div>

      <section aria-label="Wallet" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatBox label="Sales" value={wallet.sales.toLocaleString("en-IN")} active={false} onClick={() => setStatus("all")} />
        <StatBox label="Brought in" value={money(wallet.revenuePaise)} active={false} onClick={() => setStatus("all")} />
        <StatBox label="Earned" value={money(wallet.earnedPaise)} active={status === "all"} onClick={() => setStatus("all")} />
        <StatBox label="Pending" value={money(wallet.pendingPaise)} active={status === "pending"} onClick={() => setStatus(status === "pending" ? "all" : "pending")} />
        <StatBox label="Available" value={money(wallet.availablePaise)} active={status === "available"} onClick={() => setStatus(status === "available" ? "all" : "available")} />
        <StatBox label="Paid" value={money(wallet.paidPaise)} active={status === "paid"} onClick={() => setStatus(status === "paid" ? "all" : "paid")} />
      </section>
      <p className="-mt-3 text-xs text-muted-foreground">
        Commission is {partner.holdDays === 0 ? "available right away" : `pending for ${partner.holdDays} ${partner.holdDays === 1 ? "day" : "days"}, then available`}. It&apos;s a share of what the buyer paid after your discount, before GST.
        {program.minPayoutPaise > 0 && ` We pay out once your available balance reaches ${money(program.minPayoutPaise)}.`}
      </p>
      {!program.on && (
        <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Referral codes are paused for now, so new purchases with your codes won&apos;t earn commission. What you&apos;ve earned so far stays yours.
        </p>
      )}

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Your codes</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {codes.map((c) => {
            const used = sales.filter((s) => s.codeId === c.id && earns(s)).length;
            const ended = (c.endsAt && mounted && new Date(c.endsAt).getTime() <= now) || c.paused;
            return (
              <div key={c.id} className="rounded-2xl border bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-lg font-semibold">{c.code}</p>
                    <p className="text-xs text-muted-foreground">
                      {used} {used === 1 ? "sale" : "sales"}
                      {c.totalLimit !== null && ` of ${c.totalLimit}`}
                      {c.endsAt && mounted && ` · ${new Date(c.endsAt).getTime() <= now ? "ended" : "ends"} ${longDate(c.endsAt)}`}
                      {c.paused && " · paused"}
                    </p>
                  </div>
                  {!ended && (
                    <button type="button" onClick={() => copyLink(c)} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium hover:bg-muted sm:min-h-9">
                      <Copy className="size-4" aria-hidden /> Copy link
                    </button>
                  )}
                </div>
                <dl className="mt-3 space-y-1 text-sm">
                  {TARGETS.map((t) => (
                    <div key={t} className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{TARGET_LABELS[t]}</dt>
                      <dd className={cn("text-right", !c.terms[t].on && "text-muted-foreground")}>{termsLabel(c.terms[t])}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Sales</h2>
        <div className="flex flex-wrap items-end gap-2">
          <div className="relative w-full sm:w-auto sm:max-w-xs sm:min-w-48 sm:flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buyer, item or code" aria-label="Search sales" className="h-11 pl-8 sm:h-9" />
          </div>
          {codes.length > 1 && (
            <select aria-label="Code" className={cn(tableSelectCls, "h-11 sm:h-9")} value={code} onChange={(e) => setCode(e.target.value)}>
              <option value="all">All codes</option>
              {codes.map((c) => (
                <option key={c.id} value={c.code}>
                  {c.code}
                </option>
              ))}
            </select>
          )}
          <select aria-label="Bought" className={cn(tableSelectCls, "h-11 sm:h-9")} value={target} onChange={(e) => setTarget(e.target.value as typeof target)}>
            <option value="all">Everything</option>
            {TARGETS.map((t) => (
              <option key={t} value={t}>
                {TARGET_LABELS[t]}
              </option>
            ))}
          </select>
          <select aria-label="Commission status" className={cn(tableSelectCls, "h-11 sm:h-9")} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="all">Any status</option>
            {(Object.keys(COMMISSION_STATUS_LABELS) as CommissionStatus[]).map((s) => (
              <option key={s} value={s}>
                {COMMISSION_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
          <DateRangeFields from={fromInput} to={toInput} onFrom={setFromInput} onTo={setToInput} error={rangeError} />
        </div>
        {rangeError && <p className="-mt-1 text-xs text-destructive">{rangeError}</p>}
        <BulkBar selection={saleSel}>
          <button type="button" onClick={exportSales} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border bg-card px-3 text-sm font-medium hover:bg-muted sm:min-h-8">
            <Download className="size-4" aria-hidden /> Export CSV
          </button>
        </BulkBar>
        <TableBox minWidth={980}>
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="w-10 px-3 py-2.5">
                <SelectAllCheckbox selection={saleSel} />
              </th>
              <th className="px-3 py-2.5 font-medium">Date</th>
              <th className="px-3 py-2.5 font-medium">Buyer</th>
              <th className="px-3 py-2.5 font-medium">Bought</th>
              <th className="px-3 py-2.5 font-medium">Code</th>
              <th className="px-3 py-2.5 text-right font-medium">Price</th>
              <th className="px-3 py-2.5 text-right font-medium">Their discount</th>
              <th className="px-3 py-2.5 text-right font-medium">Paid before GST</th>
              <th className="px-3 py-2.5 text-right font-medium">Commission</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-3 py-2.5 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {paging.paged.map((s) => (
              <tr key={s.id} className={cn("border-b align-top last:border-0", saleSel.isSelected(s.id) && "bg-primary/5")}>
                <td className="px-3 py-2.5">
                  <RowCheckbox selection={saleSel} id={s.id} label={`${s.buyer}, ${s.item}`} />
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">{mounted ? formatDateTime(s.at) : ""}</td>
                <td className="px-3 py-2.5">{s.buyer}</td>
                <td className="px-3 py-2.5">
                  {s.item}
                  <span className="block text-xs text-muted-foreground">{TARGET_LABELS[s.target]}</span>
                </td>
                <td className="px-3 py-2.5 font-mono text-xs font-semibold">{s.code}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{money(s.priceBeforePaise)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">−{money(s.discountPaise)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{money(s.taxablePaise)}</td>
                <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                  {money(s.commissionPaise)}
                  <span className="block text-xs font-normal text-muted-foreground">{s.commissionPercent}%</span>
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold", STATUS_TONE[s.status])}>{COMMISSION_STATUS_LABELS[s.status]}</span>
                  {s.status === "pending" && mounted && <span className="block text-[11px] text-muted-foreground">from {longDate(s.availableOn)}</span>}
                  {s.status === "reversed" && s.reversedReason && <span className="block max-w-[12rem] text-[11px] whitespace-normal text-muted-foreground">{s.reversedReason}</span>}
                </td>
                <td className="px-3 py-2 text-right">
                  <RowActions label={`${s.buyer}, ${s.item}`}>
                    <DropdownMenuItem onClick={() => setDetails(s)}>
                      <Eye /> Details
                    </DropdownMenuItem>
                  </RowActions>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={11} className="px-3 py-10 text-center text-sm text-muted-foreground">
                  No sales in these dates.
                </td>
              </tr>
            )}
          </tbody>
        </TableBox>
        <TablePagination paging={paging} />
      </section>

      <PartnerCharts sales={filtered.filter(earns)} from={range.from} to={range.to} showCodes={codes.length > 1} />

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Payouts</h2>
        <BulkBar selection={paySel}>
          <button type="button" onClick={exportPayouts} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border bg-card px-3 text-sm font-medium hover:bg-muted sm:min-h-8">
            <Download className="size-4" aria-hidden /> Export CSV
          </button>
        </BulkBar>
        <TableBox minWidth={640}>
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="w-10 px-3 py-2.5">
                <SelectAllCheckbox selection={paySel} />
              </th>
              <th className="px-3 py-2.5 font-medium">Paid on</th>
              <th className="px-3 py-2.5 text-right font-medium">Amount</th>
              <th className="px-3 py-2.5 font-medium">Method</th>
              <th className="px-3 py-2.5 font-medium">Reference</th>
              <th className="px-3 py-2.5 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {payPaging.paged.map((p) => (
              <tr key={p.id} className={cn("border-b last:border-0", paySel.isSelected(p.id) && "bg-primary/5")}>
                <td className="px-3 py-2.5">
                  <RowCheckbox selection={paySel} id={p.id} label={`payout of ${money(p.amountPaise)}`} />
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">{mounted ? longDate(p.paidOn) : ""}</td>
                <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{money(p.amountPaise)}</td>
                <td className="px-3 py-2.5">{PAYOUT_METHOD_LABELS[p.method]}</td>
                <td className="px-3 py-2.5 font-mono text-xs">{p.reference}</td>
                <td className="px-3 py-2 text-right">
                  <RowActions label={`payout of ${money(p.amountPaise)}`}>
                    <DropdownMenuItem
                      onClick={() => {
                        void navigator.clipboard?.writeText(p.reference);
                        toast.success("Reference copied", p.reference);
                      }}
                    >
                      <Copy /> Copy reference
                    </DropdownMenuItem>
                  </RowActions>
                </td>
              </tr>
            ))}
            {payouts.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-sm text-muted-foreground">
                  No payouts yet.
                </td>
              </tr>
            )}
          </tbody>
        </TableBox>
        <TablePagination paging={payPaging} />
      </section>

      <Dialog open={details !== null} onOpenChange={(o) => !o && setDetails(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Sale details</DialogTitle>
          </DialogHeader>
          {details && (
            <dl className="space-y-1.5 text-sm">
              {(
                [
                  ["Date", mounted ? formatDateTime(details.at) : ""],
                  ["Buyer", details.buyer],
                  ["Bought", `${details.item} (${TARGET_LABELS[details.target]})`],
                  ["Code", details.code],
                  ["Price", money(details.priceBeforePaise)],
                  ["Their discount", `−${money(details.discountPaise)}`],
                  ["They paid (with GST)", money(details.paidPaise)],
                  ["Paid before GST", money(details.taxablePaise)],
                  ["Your commission", `${money(details.commissionPaise)} (${details.commissionPercent}%)`],
                  ["Status", COMMISSION_STATUS_LABELS[details.status]],
                  ...(details.status === "pending" && mounted ? [["Available from", longDate(details.availableOn)]] : []),
                  ...(details.status === "reversed" && details.reversedReason ? [["Reversed because", details.reversedReason]] : []),
                ] as [string, string][]
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-right">{v}</dd>
                </div>
              ))}
            </dl>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PartnerCharts({ sales, from, to, showCodes }: { sales: Sale[]; from: string; to: string; showCodes: boolean }) {
  const d = useMemo(() => {
    const { unit, keys, labels } = buckets(from, to);
    const at = new Map(keys.map((k, i) => [k, i]));
    const values = TARGETS.map(() => keys.map(() => 0));
    for (const s of sales) {
      const i = at.get(bucketKey(new Date(s.at), unit));
      if (i !== undefined) values[TARGETS.indexOf(s.target)][i] += s.commissionPaise;
    }
    const byTarget = TARGETS.map((t) => ({ label: TARGET_LABELS[t], values: [sales.filter((s) => s.target === t).length] }));
    const codes = [...new Set(sales.map((s) => s.code))];
    const byCode = codes.map((c) => ({ label: c, values: [sales.filter((s) => s.code === c).reduce((n, s) => n + s.commissionPaise, 0)] })).sort((a, b) => b.values[0] - a.values[0]);
    return { unit, labels, values, byTarget, byCode };
  }, [sales, from, to]);
  const series: Series[] = TARGETS.map((t) => ({ key: t, label: TARGET_LABELS[t], color: TARGET_COLOR[t] }));
  const per = d.unit;
  const empty = sales.length === 0 && "No sales in these dates.";
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold">Charts</h2>
      <ChartCard
        title="Commission over time"
        info={`Commission earned per ${per}, by what was bought.`}
        legend={series}
        empty={empty}
        table={{ head: [per === "month" ? "Month" : per === "week" ? "Week of" : "Day", ...series.map((s) => s.label)], rows: d.labels.map((l, i) => [l, ...d.values.map((v) => money(v[i]))]) }}
      >
        <Columns grid={{ labels: d.labels, series, values: d.values }} fmt={money} ariaLabel={`Commission per ${per}, by what was bought`} />
      </ChartCard>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
        <ChartCard title="Sales by what was bought" empty={empty} table={{ head: ["Bought", "Sales"], rows: d.byTarget.map((r) => [r.label, String(r.values[0])]) }}>
          <Bars items={d.byTarget} series={[{ key: "n", label: "Sales", color: BLUE }]} fmt={(n) => n.toLocaleString("en-IN")} ariaLabel="Sales by what was bought" />
        </ChartCard>
        {showCodes && (
          <ChartCard title="Commission by code" empty={empty} table={{ head: ["Code", "Commission"], rows: d.byCode.map((r) => [r.label, money(r.values[0])]) }}>
            <Bars items={d.byCode} series={[{ key: "c", label: "Commission", color: BLUE }]} fmt={money} ariaLabel="Commission by code" />
          </ChartCard>
        )}
      </div>
    </section>
  );
}
