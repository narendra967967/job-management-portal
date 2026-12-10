"use client";

// Admin → Sales → Referrals (docs/referrals/spec.md F27–F31): Partners, Codes,
// Payouts and Analytics. Build step 1: sample data, changes kept in the browser.

import { useMemo, useState } from "react";
import Link from "next/link";
import { Copy, Download, Eye, Pause, Pencil, Play, Plus, Search, Wallet } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { DropdownMenuItem } from "@/components/admin/ui/dropdown-menu";
import { Input } from "@/components/admin/ui/input";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { toast } from "@/components/admin/ui/toast";
import { DateRangeFields, RowActions, StatBox, TableBox, TablePagination, dateRangeError, lastDays, tableSelectCls, usePagination, ymd } from "@/components/admin/ui/data-table";
import { AQUA, BLUE, Bars, ChartCard, Columns, ORANGE, bucketKey, buckets, count, money, type Series } from "@/components/admin/ui/chart-blocks";
import { AdminSalesTable, CodesTable, PartnerModal, PayoutDialog, ReverseDialog } from "@/components/admin/referrals/referral-bits";
import { ReferralCodeModal } from "@/components/admin/referrals/referral-code-modal";
import { useReferralStore, type ReferralData } from "@/components/admin/referrals/use-referral-store";
import { COMMISSION_STATUS_LABELS, PARTNER_STATUS_LABELS, PAYOUT_METHOD_LABELS, TARGETS, TARGET_LABELS, type CommissionStatus, type Partner, type PartnerStatus, type ReferralCode, type Sale, type Target } from "@/lib/referrals/model";
import { pick, useInitialQuery } from "@/lib/admin/url-filters";
import { useMounted } from "@/lib/use-mounted";
import { cn } from "@/lib/utils";

type Tab = "partners" | "codes" | "payouts" | "analytics";
const TABS: [Tab, string][] = [
  ["partners", "Partners"],
  ["codes", "Codes"],
  ["payouts", "Payouts"],
  ["analytics", "Analytics"],
];
const STATUS_BADGE: Record<PartnerStatus, "success" | "neutral" | "warning"> = { active: "success", paused: "warning", ended: "neutral" };

export function ReferralsAdmin({
  initial,
  plans,
  couponCodes,
  defaultHoldDays,
  appUrl,
}: {
  initial: ReferralData;
  plans: { id: string; name: string }[];
  /** Coupon names, so a referral code can't take one (F7). */
  couponCodes: string[];
  defaultHoldDays: number;
  appUrl: string;
}) {
  const sp = useInitialQuery();
  const [tab, setTab] = useState<Tab>(() => pick(sp.get("tab"), ["partners", "codes", "payouts", "analytics"] as const, "partners"));
  const store = useReferralStore(initial, couponCodes);
  const { partners, codes, sales, payouts } = store.data;
  const [editPartner, setEditPartner] = useState<{ partner: Partner | null } | null>(null);
  const [editCode, setEditCode] = useState<{ code: ReferralCode | null } | null>(null);
  const [payoutFor, setPayoutFor] = useState<{ partnerId?: string } | null>(null);
  const [reversing, setReversing] = useState<Sale | null>(null);
  const [ending, setEnding] = useState<ReferralCode | null>(null);

  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800">Sample partners and sales. Saving comes in the backend step.</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Referrals" className="inline-flex flex-wrap rounded-xl bg-muted/70 p-1">
          {TABS.map(([id, label]) => (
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
        <div className="flex flex-wrap gap-2">
          {tab === "partners" && (
            <Button className="h-11 sm:h-9" onClick={() => setEditPartner({ partner: null })}>
              <Plus className="size-4" /> New partner
            </Button>
          )}
          {tab === "codes" && (
            <Button className="h-11 sm:h-9" onClick={() => setEditCode({ code: null })}>
              <Plus className="size-4" /> New code
            </Button>
          )}
          {tab === "payouts" && (
            <Button className="h-11 sm:h-9" onClick={() => setPayoutFor({})}>
              <Wallet className="size-4" /> Record payout
            </Button>
          )}
        </div>
      </div>

      {tab === "partners" && (
        <PartnersTab
          partners={partners}
          codes={codes}
          balanceOf={store.balanceOf}
          appUrl={appUrl}
          onEdit={(p) => setEditPartner({ partner: p })}
          onStatus={(p, s) => store.setPartnerStatus(p.id, s)}
          onPayout={(p) => setPayoutFor({ partnerId: p.id })}
        />
      )}
      {tab === "codes" && <CodesTable codes={codes} partners={partners} sales={sales} showPartner onEdit={(c) => setEditCode({ code: c })} onPause={store.pauseCode} onEnd={setEnding} />}
      {tab === "payouts" && <PayoutsTab payouts={payouts} partners={partners} />}
      {tab === "analytics" && <AnalyticsTab partners={partners} codes={codes} sales={sales} onReverse={setReversing} />}

      <PartnerModal
        open={editPartner !== null}
        partner={editPartner?.partner ?? null}
        defaultHoldDays={defaultHoldDays}
        existingEmails={partners.filter((p) => p.id !== editPartner?.partner?.id).map((p) => p.email)}
        onClose={() => setEditPartner(null)}
        onSave={async (d) => {
          const problem = await store.savePartner(d);
          if (!problem) setEditPartner(null);
          return problem;
        }}
      />
      <ReferralCodeModal
        open={editCode !== null}
        code={editCode?.code ?? null}
        partners={partners}
        plans={plans}
        existingCodes={[...couponCodes, ...codes.filter((c) => c.id !== editCode?.code?.id).map((c) => c.code)]}
        usedBefore={!!editCode?.code && sales.some((s) => s.codeId === editCode.code!.id)}
        onClose={() => setEditCode(null)}
        onSave={async (d) => {
          const problem = await store.saveCode(d);
          if (!problem) setEditCode(null);
          return problem;
        }}
      />
      <PayoutDialog
        open={payoutFor !== null}
        partners={partners.filter((p) => store.balanceOf(p.id).availablePaise > 0)}
        defaultPartnerId={payoutFor?.partnerId}
        availableOf={(id) => store.balanceOf(id).availablePaise}
        onClose={() => setPayoutFor(null)}
        onSave={async (d) => {
          const problem = await store.recordPayout(d);
          if (!problem) setPayoutFor(null);
          return problem;
        }}
      />
      <ReverseDialog
        sale={reversing}
        onClose={() => setReversing(null)}
        onSave={async (id, reason) => {
          const problem = await store.reverse(id, reason);
          if (!problem) setReversing(null);
          return problem;
        }}
      />
      <ConfirmDialog
        open={ending !== null}
        onOpenChange={(o) => !o && setEnding(null)}
        title={`End ${ending?.code ?? ""} now?`}
        description="Nobody can use it after this. Its sales and commission stay on record."
        confirmLabel="End now"
        destructive
        onConfirm={() => ending && store.endCode(ending)}
      />
    </div>
  );
}

/* ---------------- Partners ---------------- */

function PartnersTab({
  partners,
  codes,
  balanceOf,
  appUrl,
  onEdit,
  onStatus,
  onPayout,
}: {
  partners: Partner[];
  codes: ReferralCode[];
  balanceOf: (id: string) => ReturnType<ReturnType<typeof useReferralStore>["balanceOf"]>;
  appUrl: string;
  onEdit: (p: Partner) => void;
  onStatus: (p: Partner, s: PartnerStatus) => void;
  onPayout: (p: Partner) => void;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | PartnerStatus>("all");
  const filtered = partners.filter(
    (p) => (status === "all" || p.status === status) && (!query.trim() || [p.name, p.email, p.note].some((v) => v.toLowerCase().includes(query.trim().toLowerCase()))),
  );
  const paging = usePagination(filtered, `${query}|${status}`);
  const n = (s: PartnerStatus) => String(partners.filter((p) => p.status === s).length);
  const copyLink = () => {
    // Real links carry a long random token (F21); the sample one opens a sample dashboard.
    void navigator.clipboard?.writeText(`${appUrl}/influencer/r/sample-ananya`);
    toast.success("Private link copied", "Sample link. Real links come with the backend step.");
  };
  return (
    <div className="space-y-4">
      <div className="relative w-full sm:max-w-xs">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, email or note" aria-label="Search partners" className="h-9 pl-8" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatBox label="All partners" value={String(partners.length)} active={status === "all"} onClick={() => setStatus("all")} />
        {(["active", "paused", "ended"] as PartnerStatus[]).map((s) => (
          <StatBox key={s} label={PARTNER_STATUS_LABELS[s]} value={n(s)} active={status === s} onClick={() => setStatus(status === s ? "all" : s)} />
        ))}
      </div>
      <TableBox minWidth={1120}>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="px-4 py-2.5 font-medium">Partner</th>
            <th className="px-4 py-2.5 text-right font-medium">Codes</th>
            <th className="px-4 py-2.5 text-right font-medium">Sales</th>
            <th className="px-4 py-2.5 text-right font-medium">Brought in</th>
            <th className="px-4 py-2.5 text-right font-medium">Earned</th>
            <th className="px-4 py-2.5 text-right font-medium">Pending</th>
            <th className="px-4 py-2.5 text-right font-medium">Available</th>
            <th className="px-4 py-2.5 text-right font-medium">Paid</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="px-4 py-2.5 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {paging.paged.map((p) => {
            const b = balanceOf(p.id);
            return (
              <tr key={p.id} className="border-b border-border align-top last:border-0 hover:bg-muted/40">
                <td className="max-w-[16rem] px-4 py-2.5">
                  <Link href={`/jmp-admin/referrals/${p.id}`} className="font-medium hover:underline">
                    {p.name}
                  </Link>
                  <span className="block truncate text-xs text-muted-foreground">{p.email}</span>
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">{codes.filter((c) => c.partnerId === p.id).length}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{b.sales}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{money(b.revenuePaise)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{money(b.earnedPaise)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{money(b.pendingPaise)}</td>
                <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{money(b.availablePaise)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{money(b.paidPaise)}</td>
                <td className="px-4 py-2.5">
                  <Badge variant={STATUS_BADGE[p.status]}>{PARTNER_STATUS_LABELS[p.status]}</Badge>
                </td>
                <td className="px-4 py-2 text-right">
                  <RowActions label={p.name}>
                    <DropdownMenuItem render={<Link href={`/jmp-admin/referrals/${p.id}`} />}>
                      <Eye /> Open
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onEdit(p)}>
                      <Pencil /> Edit
                    </DropdownMenuItem>
                    {b.availablePaise > 0 && (
                      <DropdownMenuItem onClick={() => onPayout(p)}>
                        <Wallet /> Record payout
                      </DropdownMenuItem>
                    )}
                    {p.linkActive && (
                      <DropdownMenuItem onClick={copyLink}>
                        <Copy /> Copy private link
                      </DropdownMenuItem>
                    )}
                    {p.status === "active" && (
                      <DropdownMenuItem onClick={() => onStatus(p, "paused")}>
                        <Pause /> Pause
                      </DropdownMenuItem>
                    )}
                    {p.status === "paused" && (
                      <DropdownMenuItem onClick={() => onStatus(p, "active")}>
                        <Play /> Resume
                      </DropdownMenuItem>
                    )}
                  </RowActions>
                </td>
              </tr>
            );
          })}
          {filtered.length === 0 && (
            <tr>
              <td colSpan={10} className="px-4 py-10 text-center text-sm text-muted-foreground">
                No partners match these filters.
              </td>
            </tr>
          )}
        </tbody>
      </TableBox>
      <TablePagination paging={paging} />
    </div>
  );
}

/* ---------------- Payouts ---------------- */

function PayoutsTab({ payouts, partners }: { payouts: ReferralData["payouts"]; partners: Partner[] }) {
  const mounted = useMounted();
  const [partner, setPartner] = useState("all");
  const filtered = payouts.filter((p) => partner === "all" || p.partnerId === partner).sort((a, b) => b.paidOn.localeCompare(a.paidOn));
  const paging = usePagination(filtered, partner);
  const nameOf = (id: string) => partners.find((p) => p.id === id)?.name ?? "";
  const exportCsv = () => {
    const rows = [["Paid on", "Partner", "Amount (INR)", "Method", "Reference", "Note"], ...filtered.map((p) => [p.paidOn.slice(0, 10), nameOf(p.partnerId), String(p.amountPaise / 100), PAYOUT_METHOD_LABELS[p.method], p.reference, p.note])];
    const csv = rows.map((r) => r.map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v.replace(/^[=+\-@]/, "'$&"))).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "referral-payouts.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <select aria-label="Partner" className={tableSelectCls} value={partner} onChange={(e) => setPartner(e.target.value)}>
          <option value="all">All partners</option>
          {partners.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <Button variant="outline" size="sm" className="ml-auto" onClick={exportCsv} disabled={filtered.length === 0}>
          <Download className="size-4" /> Export CSV
        </Button>
      </div>
      <TableBox minWidth={760}>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="px-4 py-2.5 font-medium">Paid on</th>
            <th className="px-4 py-2.5 font-medium">Partner</th>
            <th className="px-4 py-2.5 text-right font-medium">Amount</th>
            <th className="px-4 py-2.5 font-medium">Method</th>
            <th className="px-4 py-2.5 font-medium">Reference</th>
            <th className="px-4 py-2.5 font-medium">Note</th>
          </tr>
        </thead>
        <tbody>
          {paging.paged.map((p) => (
            <tr key={p.id} className="border-b border-border last:border-0 hover:bg-muted/40">
              <td className="px-4 py-2.5 whitespace-nowrap">{mounted ? new Date(p.paidOn).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : ""}</td>
              <td className="px-4 py-2.5">
                <Link href={`/jmp-admin/referrals/${p.partnerId}`} className="hover:underline">
                  {nameOf(p.partnerId)}
                </Link>
              </td>
              <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{money(p.amountPaise)}</td>
              <td className="px-4 py-2.5">{PAYOUT_METHOD_LABELS[p.method]}</td>
              <td className="px-4 py-2.5 font-mono text-xs">{p.reference}</td>
              <td className="px-4 py-2.5 text-xs text-muted-foreground">{p.note}</td>
            </tr>
          ))}
          {filtered.length === 0 && (
            <tr>
              <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                No payouts yet.
              </td>
            </tr>
          )}
        </tbody>
      </TableBox>
      <TablePagination paging={paging} />
    </div>
  );
}

/* ---------------- Analytics ---------------- */

function AnalyticsTab({ partners, codes, sales, onReverse }: { partners: Partner[]; codes: ReferralCode[]; sales: Sale[]; onReverse: (s: Sale) => void }) {
  const [query, setQuery] = useState("");
  const [partner, setPartner] = useState("all");
  const [code, setCode] = useState("all");
  const [target, setTarget] = useState<"all" | Target>("all");
  const [status, setStatus] = useState<"all" | CommissionStatus>("all");
  const [fromInput, setFromInput] = useState(lastDays(7).from);
  const [toInput, setToInput] = useState(lastDays(7).to);
  const rangeError = dateRangeError(fromInput, toInput);
  const range = rangeError ? lastDays(7) : { from: fromInput, to: toInput };
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return sales.filter((s) => {
      const d = ymd(new Date(s.at));
      return (
        d >= range.from &&
        d <= range.to &&
        (partner === "all" || s.partnerId === partner) &&
        (code === "all" || s.code === code) &&
        (target === "all" || s.target === target) &&
        (status === "all" || s.status === status) &&
        (!needle || [s.buyerFull?.name ?? s.buyer, s.buyerFull?.email ?? "", s.item, s.code].some((v) => v.toLowerCase().includes(needle)))
      );
    });
  }, [sales, query, partner, code, target, status, range.from, range.to]);
  const live = filtered.filter((s) => s.status !== "reversed");
  const sum = (xs: Sale[], k: "paidPaise" | "discountPaise" | "commissionPaise") => xs.reduce((n, s) => n + s[k], 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative w-full sm:w-auto sm:max-w-xs sm:min-w-48 sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buyer, item or code" aria-label="Search sales" className="h-9 pl-8" />
        </div>
        <select aria-label="Partner" className={tableSelectCls} value={partner} onChange={(e) => setPartner(e.target.value)}>
          <option value="all">All partners</option>
          {partners.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select aria-label="Code" className={tableSelectCls} value={code} onChange={(e) => setCode(e.target.value)}>
          <option value="all">All codes</option>
          {codes
            .filter((c) => partner === "all" || c.partnerId === partner)
            .map((c) => (
              <option key={c.id} value={c.code}>
                {c.code}
              </option>
            ))}
        </select>
        <select aria-label="Bought" className={tableSelectCls} value={target} onChange={(e) => setTarget(e.target.value as typeof target)}>
          <option value="all">Plans, packages and interviews</option>
          {TARGETS.map((t) => (
            <option key={t} value={t}>
              {TARGET_LABELS[t]}
            </option>
          ))}
        </select>
        <select aria-label="Commission status" className={tableSelectCls} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="all">Any status</option>
          {(Object.keys(COMMISSION_STATUS_LABELS) as CommissionStatus[]).map((s) => (
            <option key={s} value={s}>
              {COMMISSION_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        <DateRangeFields from={fromInput} to={toInput} onFrom={setFromInput} onTo={setToInput} error={rangeError} />
      </div>
      {rangeError && <p className="-mt-2 text-xs text-destructive">{rangeError}</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatBox label="Sales" value={count(live.length)} active={status === "all"} onClick={() => setStatus("all")} />
        <StatBox label="Brought in" value={money(sum(live, "paidPaise"))} active={false} onClick={() => setStatus("all")} />
        <StatBox label="Discount given" value={money(sum(live, "discountPaise"))} active={false} onClick={() => setStatus("all")} />
        <StatBox label="Commission" value={money(sum(live, "commissionPaise"))} active={false} onClick={() => setStatus("all")} />
        <StatBox label="Reversed" value={count(filtered.length - live.length)} active={status === "reversed"} onClick={() => setStatus(status === "reversed" ? "all" : "reversed")} />
      </div>
      <AdminSalesTable sales={filtered} partners={partners} showPartner onReverse={onReverse} resetKey={`${query}|${partner}|${code}|${target}|${status}|${range.from}|${range.to}`} />
      <ReferralCharts sales={live} partners={partners} from={range.from} to={range.to} />
    </div>
  );
}

function ReferralCharts({ sales, partners, from, to }: { sales: Sale[]; partners: Partner[]; from: string; to: string }) {
  const d = useMemo(() => {
    const { unit, keys, labels } = buckets(from, to);
    const at = new Map(keys.map((k, i) => [k, i]));
    const revenue = keys.map(() => 0);
    const commission = keys.map(() => 0);
    for (const s of sales) {
      const i = at.get(bucketKey(new Date(s.at), unit));
      if (i === undefined) continue;
      revenue[i] += s.paidPaise;
      commission[i] += s.commissionPaise;
    }
    const byPartner = partners
      .map((p) => ({ label: p.name, values: [sales.filter((s) => s.partnerId === p.id).reduce((n, s) => n + s.paidPaise, 0), sales.filter((s) => s.partnerId === p.id).reduce((n, s) => n + s.commissionPaise, 0)] }))
      .filter((r) => r.values[0] > 0)
      .sort((a, b) => b.values[0] - a.values[0]);
    const byTarget = TARGETS.map((t) => ({ label: TARGET_LABELS[t], values: [sales.filter((s) => s.target === t).reduce((n, s) => n + s.paidPaise, 0)] }));
    const codes = [...new Set(sales.map((s) => s.code))];
    let byCode = codes.map((c) => ({ label: c, values: [sales.filter((s) => s.code === c).length] })).sort((a, b) => b.values[0] - a.values[0]);
    if (byCode.length > 8) byCode = [...byCode.slice(0, 7), { label: "Other codes", values: [byCode.slice(7).reduce((n, r) => n + r.values[0], 0)] }];
    return { unit, labels, revenue, commission, byPartner, byTarget, byCode };
  }, [sales, partners, from, to]);
  const per = d.unit;
  const empty = sales.length === 0 && "No referral sales in this selection.";
  const moneySeries: Series[] = [
    { key: "rev", label: "Brought in", color: BLUE },
    { key: "com", label: "Commission", color: ORANGE },
  ];
  return (
    <div className="space-y-3 pt-2">
      <h2 className="text-base font-semibold">Charts</h2>
      <ChartCard
        title="Revenue and commission over time"
        info={`What buyers paid with referral codes, and the commission it earned, per ${per}.`}
        legend={moneySeries}
        empty={empty}
        table={{ head: [per === "month" ? "Month" : per === "week" ? "Week of" : "Day", "Brought in", "Commission"], rows: d.labels.map((l, i) => [l, money(d.revenue[i]), money(d.commission[i])]) }}
      >
        <Columns grid={{ labels: d.labels, series: moneySeries, values: [d.revenue, d.commission] }} fmt={money} ariaLabel={`Revenue and commission per ${per}`} />
      </ChartCard>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
        <ChartCard title="By partner" legend={moneySeries} empty={empty} table={{ head: ["Partner", "Brought in", "Commission"], rows: d.byPartner.map((r) => [r.label, money(r.values[0]), money(r.values[1])]) }}>
          <Bars items={d.byPartner} series={moneySeries} fmt={money} ariaLabel="Revenue and commission by partner" />
        </ChartCard>
        <ChartCard title="Revenue by what was bought" empty={empty} table={{ head: ["Bought", "Brought in"], rows: d.byTarget.map((r) => [r.label, money(r.values[0])]) }}>
          <Bars items={d.byTarget} series={[{ key: "v", label: "Brought in", color: AQUA }]} fmt={money} ariaLabel="Revenue by what was bought" />
        </ChartCard>
        <ChartCard title="Sales by code" empty={empty} table={{ head: ["Code", "Sales"], rows: d.byCode.map((r) => [r.label, count(r.values[0])]) }}>
          <Bars items={d.byCode} series={[{ key: "n", label: "Sales", color: BLUE }]} fmt={count} ariaLabel="Sales by code" />
        </ChartCard>
      </div>
    </div>
  );
}
