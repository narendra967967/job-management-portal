"use client";

// Admin → Engagement → Referrals (docs/referrals/spec.md F27–F31): Partners,
// Codes, Payouts and Analytics, each its own page under the Referrals menu.

import { codesOffBanner, type AdminCodeLimits } from "@/lib/coupons/model";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Copy, Download, Eye, Pause, Pencil, Play, Plus, Search, Wallet } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { DropdownMenuItem } from "@/components/admin/ui/dropdown-menu";
import { Input } from "@/components/admin/ui/input";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { BulkBar, DateRangeFields, RowActions, RowCheckbox, SelectAllCheckbox, StatBox, TableBox, TablePagination, dateRangeError, lastDays, tableSelectCls, usePagination, useRowSelection, ymd } from "@/components/admin/ui/data-table";
import { AQUA, BLUE, Bars, ChartCard, Columns, ORANGE, bucketKey, buckets, count, money, type Series } from "@/components/admin/ui/chart-blocks";
import { AdminSalesTable, CODE_STATE_LABELS, CodesTable, PartnerModal, PayoutDialog, PayoutsTable, ReverseDialog, codeState, type CodeState } from "@/components/admin/referrals/referral-bits";
import { PartnerAvatar } from "@/components/referrals/partner-photo";
import { ReferralCodeModal } from "@/components/admin/referrals/referral-code-modal";
import { useReferralStore, type ReferralData } from "@/components/admin/referrals/use-referral-store";
import { earns, partnerTypeLabel, PARTNER_TYPES, PARTNER_TYPE_LABELS, type PartnerType, COMMISSION_STATUS_LABELS, PARTNER_STATUS_LABELS, PAYOUT_METHOD_LABELS, TARGETS, TARGET_LABELS, type CommissionStatus, type Partner, type PartnerStatus, type PayoutMethod, type ReferralCode, type Sale, type Target } from "@/lib/referrals/model";
import { useMounted } from "@/lib/use-mounted";
import { cn } from "@/lib/utils";
import { csvRupees, downloadCsv } from "@/lib/csv";

export type ReferralView = "partners" | "codes" | "payouts" | "analytics";
const STATUS_BADGE: Record<PartnerStatus, "success" | "neutral" | "warning"> = { active: "success", paused: "warning", ended: "neutral" };

export function ReferralsAdmin({
  view: tab,
  initial,
  plans,
  couponCodes,
  defaultHoldDays,
  appUrl,
}: {
  view: ReferralView;
  initial: ReferralData;
  plans: { id: string; name: string }[];
  /** Coupon names, so a referral code can't take one (F7). */
  couponCodes: string[];
  defaultHoldDays: number;
  appUrl: string;
}) {
  const store = useReferralStore(initial, couponCodes);
  const { partners, codes, sales, payouts } = store.data;
  const [editPartner, setEditPartner] = useState<{ partner: Partner | null } | null>(null);
  const [editCode, setEditCode] = useState<{ code: ReferralCode | null } | null>(null);
  const [payoutFor, setPayoutFor] = useState<{ partnerId?: string } | null>(null);
  const [reversing, setReversing] = useState<Sale | null>(null);
  const [ending, setEnding] = useState<ReferralCode | null>(null);

  const offBanner = codesOffBanner(store.data.limits, "referrals");
  return (
    <div className="space-y-4">
      {offBanner && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {offBanner}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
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
          onPauseMany={store.pausePartners}
          onPayout={(p) => setPayoutFor({ partnerId: p.id })}
        />
      )}
      {tab === "codes" && <CodesView codes={codes} partners={partners} sales={sales} limits={store.data.limits} onEdit={(c) => setEditCode({ code: c })} onPause={store.pauseCode} onPauseMany={store.pauseCodes} onEnd={setEnding} />}
      {tab === "payouts" && <PayoutsView payouts={payouts} partners={partners} />}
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
  onPauseMany,
  onPayout,
}: {
  partners: Partner[];
  codes: ReferralCode[];
  balanceOf: (id: string) => ReturnType<ReturnType<typeof useReferralStore>["balanceOf"]>;
  appUrl: string;
  onEdit: (p: Partner) => void;
  onStatus: (p: Partner, s: PartnerStatus) => void;
  onPauseMany: (ids: string[]) => void;
  onPayout: (p: Partner) => void;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | PartnerStatus>("all");
  const [owed, setOwed] = useState<"all" | "available" | "pending">("all");
  const [type, setType] = useState<"all" | PartnerType>("all");
  const filtered = partners.filter((p) => {
    const b = balanceOf(p.id);
    return (
      (status === "all" || p.status === status) &&
      (type === "all" || p.type === type) &&
      (owed === "all" || (owed === "available" ? b.availablePaise > 0 : b.pendingPaise > 0)) &&
      (!query.trim() || [p.name, p.email, p.note, partnerTypeLabel(p)].some((v) => v.toLowerCase().includes(query.trim().toLowerCase())))
    );
  });
  const paging = usePagination(filtered, `${query}|${status}|${owed}|${type}`);
  const selection = useRowSelection(filtered.map((p) => p.id));
  const n = (s: PartnerStatus) => String(partners.filter((p) => p.status === s).length);
  void appUrl;
  const exportSelected = () =>
    downloadCsv(
      "referral-partners.csv",
      ["Name", "What they do", "Email", "Mobile", "Status", "Hold days", "Codes", "Sales", "Brought in (INR)", "Earned (INR)", "Pending (INR)", "Available (INR)", "Paid (INR)"],
      filtered
        .filter((p) => selection.isSelected(p.id))
        .map((p) => {
          const b = balanceOf(p.id);
          return [p.name, partnerTypeLabel(p), p.email, p.phone, PARTNER_STATUS_LABELS[p.status], p.holdDays, codes.filter((c) => c.partnerId === p.id).length, b.sales, csvRupees(b.revenuePaise), csvRupees(b.earnedPaise), csvRupees(b.pendingPaise), csvRupees(b.availablePaise), csvRupees(b.paidPaise)];
        }),
    );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative w-full sm:w-auto sm:max-w-xs sm:min-w-48 sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, email or note" aria-label="Search partners" className="h-9 pl-8" />
        </div>
        <select aria-label="What they do" className={tableSelectCls} value={type} onChange={(e) => setType(e.target.value as typeof type)}>
          <option value="all">Any kind of partner</option>
          {PARTNER_TYPES.map((t) => (
            <option key={t} value={t}>
              {PARTNER_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <select aria-label="Money owed" className={tableSelectCls} value={owed} onChange={(e) => setOwed(e.target.value as typeof owed)}>
          <option value="all">Any balance</option>
          <option value="available">Has money available</option>
          <option value="pending">Has money pending</option>
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatBox label="All partners" value={String(partners.length)} active={status === "all"} onClick={() => setStatus("all")} />
        {(["active", "paused", "ended"] as PartnerStatus[]).map((s) => (
          <StatBox key={s} label={PARTNER_STATUS_LABELS[s]} value={n(s)} active={status === s} onClick={() => setStatus(status === s ? "all" : s)} />
        ))}
      </div>
      <BulkBar selection={selection}>
        <Button variant="outline" size="sm" onClick={exportSelected}>
          <Download className="size-4" /> Export CSV
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            onPauseMany([...selection.selected]);
            selection.clear();
          }}
        >
          <Pause className="size-4" /> Pause
        </Button>
      </BulkBar>
      <TableBox minWidth={1160}>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="w-10 px-3 py-2.5">
              <SelectAllCheckbox selection={selection} />
            </th>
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
              <tr key={p.id} className={cn("border-b border-border align-top last:border-0 hover:bg-muted/40", selection.isSelected(p.id) && "bg-primary/5")}>
                <td className="px-3 py-3">
                  <RowCheckbox selection={selection} id={p.id} label={p.name} />
                </td>
                <td className="max-w-[16rem] px-4 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <PartnerAvatar name={p.name} photo={p.photo} />
                    <div className="min-w-0">
                      <Link href={`/jmp-admin/referrals/partners/${p.id}`} className="font-medium hover:underline">
                        {p.name}
                      </Link>
                      <span className="block truncate text-xs text-muted-foreground">{p.email}</span>
                      {p.type && <span className="block truncate text-xs text-muted-foreground">{partnerTypeLabel(p)}</span>}
                    </div>
                  </div>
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
                    <DropdownMenuItem render={<Link href={`/jmp-admin/referrals/partners/${p.id}`} />}>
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
                    {/* A private link is shown once when made, on the partner's page (F21). */}
                    <DropdownMenuItem render={<Link href={`/jmp-admin/referrals/partners/${p.id}`} />}>
                      <Copy /> Private link…
                    </DropdownMenuItem>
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
              <td colSpan={11} className="px-4 py-10 text-center text-sm text-muted-foreground">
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

/* ---------------- Codes ---------------- */

function CodesView({
  codes,
  partners,
  sales,
  onEdit,
  onPause,
  onPauseMany,
  onEnd,
  limits,
}: {
  codes: ReferralCode[];
  partners: Partner[];
  sales: Sale[];
  limits: AdminCodeLimits;
  onEdit: (c: ReferralCode) => void;
  onPause: (c: ReferralCode) => void;
  onPauseMany: (ids: string[]) => void;
  onEnd: (c: ReferralCode) => void;
}) {
  const mounted = useMounted();
  const [query, setQuery] = useState("");
  const [partner, setPartner] = useState("all");
  const [target, setTarget] = useState<"all" | Target>("all");
  const [state, setState] = useState<"all" | CodeState>("all");
  const stateOf = (c: ReferralCode) => (mounted ? codeState(c) : "active");
  const filtered = codes.filter(
    (c) =>
      (partner === "all" || c.partnerId === partner) &&
      (target === "all" || c.terms[target].on) &&
      (state === "all" || stateOf(c) === state) &&
      (!query.trim() || [c.code, c.note, partners.find((p) => p.id === c.partnerId)?.name ?? ""].some((v) => v.toLowerCase().includes(query.trim().toLowerCase()))),
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative w-full sm:w-auto sm:max-w-xs sm:min-w-48 sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Code, note or partner" aria-label="Search codes" className="h-9 pl-8" />
        </div>
        <select aria-label="Partner" className={tableSelectCls} value={partner} onChange={(e) => setPartner(e.target.value)}>
          <option value="all">All partners</option>
          {partners.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select aria-label="Works on" className={tableSelectCls} value={target} onChange={(e) => setTarget(e.target.value as typeof target)}>
          <option value="all">Works on anything</option>
          {TARGETS.map((t) => (
            <option key={t} value={t}>
              {TARGET_LABELS[t]}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <StatBox label="All codes" value={String(codes.length)} active={state === "all"} onClick={() => setState("all")} />
        {(Object.keys(CODE_STATE_LABELS) as CodeState[]).map((s) => (
          <StatBox key={s} label={CODE_STATE_LABELS[s]} value={String(codes.filter((c) => stateOf(c) === s).length)} active={state === s} onClick={() => setState(state === s ? "all" : s)} />
        ))}
      </div>
      <CodesTable codes={filtered} partners={partners} sales={sales} showPartner onEdit={onEdit} onPause={onPause} onPauseMany={onPauseMany} onEnd={onEnd} resetKey={`${query}|${partner}|${target}|${state}`} fileName="referral-codes.csv" limits={limits} />
    </div>
  );
}

/* ---------------- Payouts ---------------- */

function PayoutsView({ payouts, partners }: { payouts: ReferralData["payouts"]; partners: Partner[] }) {
  const [query, setQuery] = useState("");
  const [partner, setPartner] = useState("all");
  const [method, setMethod] = useState<"all" | PayoutMethod>("all");
  // A log of money paid out: last 7 days by default, both dates required (data table rule).
  const [fromInput, setFromInput] = useState(lastDays(7).from);
  const [toInput, setToInput] = useState(lastDays(7).to);
  const rangeError = dateRangeError(fromInput, toInput);
  const range = rangeError ? lastDays(7) : { from: fromInput, to: toInput };
  const inRange = payouts.filter((p) => {
    const d = ymd(new Date(p.paidOn));
    return d >= range.from && d <= range.to;
  });
  const filtered = inRange.filter(
    (p) =>
      (partner === "all" || p.partnerId === partner) &&
      (method === "all" || p.method === method) &&
      (!query.trim() || [p.reference, p.note, partners.find((x) => x.id === p.partnerId)?.name ?? ""].some((v) => v.toLowerCase().includes(query.trim().toLowerCase()))),
  );
  const total = filtered.reduce((n, p) => n + p.amountPaise, 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative w-full sm:w-auto sm:max-w-xs sm:min-w-48 sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Reference, note or partner" aria-label="Search payouts" className="h-9 pl-8" />
        </div>
        <select aria-label="Partner" className={tableSelectCls} value={partner} onChange={(e) => setPartner(e.target.value)}>
          <option value="all">All partners</option>
          {partners.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select aria-label="Method" className={tableSelectCls} value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
          <option value="all">Any method</option>
          {(Object.keys(PAYOUT_METHOD_LABELS) as PayoutMethod[]).map((m) => (
            <option key={m} value={m}>
              {PAYOUT_METHOD_LABELS[m]}
            </option>
          ))}
        </select>
        <DateRangeFields from={fromInput} to={toInput} onFrom={setFromInput} onTo={setToInput} error={rangeError} />
      </div>
      {rangeError && <p className="-mt-2 text-xs text-destructive">{rangeError}</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatBox label="Payouts" value={count(filtered.length)} active={method === "all"} onClick={() => setMethod("all")} />
        <StatBox label="Paid out" value={money(total)} active={false} onClick={() => setMethod("all")} />
        <StatBox label="By bank transfer" value={count(inRange.filter((p) => p.method === "bank").length)} active={method === "bank"} onClick={() => setMethod(method === "bank" ? "all" : "bank")} />
        <StatBox label="By UPI" value={count(inRange.filter((p) => p.method === "upi").length)} active={method === "upi"} onClick={() => setMethod(method === "upi" ? "all" : "upi")} />
      </div>
      <PayoutsTable payouts={filtered} partners={partners} showPartner resetKey={`${query}|${partner}|${method}|${range.from}|${range.to}`} fileName={`referral-payouts-${range.from}-to-${range.to}.csv`} />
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
  const live = filtered.filter(earns);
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
        <StatBox label="Reversed" value={count(filtered.filter((s) => s.status === "reversed").length)} active={status === "reversed"} onClick={() => setStatus(status === "reversed" ? "all" : "reversed")} />
      </div>
      <AdminSalesTable sales={filtered} partners={partners} showPartner onReverse={onReverse} resetKey={`${query}|${partner}|${code}|${target}|${status}|${range.from}|${range.to}`} fileName={`referral-sales-${range.from}-to-${range.to}.csv`} />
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
