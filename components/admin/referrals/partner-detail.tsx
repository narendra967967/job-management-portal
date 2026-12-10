"use client";

// Admin → Referrals → Partners → one partner (docs/referrals/spec.md F28): profile, wallet,
// the private link (copy, reissue, turn off), the sign-in invite, their codes,
// sales and payouts. Build step 1: sample data, changes kept in the browser.

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Copy, KeyRound, Link2, Link2Off, Mail, Pencil, Plus, RefreshCw, Wallet } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { toast } from "@/components/admin/ui/toast";
import { DateRangeFields, StatBox, dateRangeError, lastDays, tableSelectCls, ymd } from "@/components/admin/ui/data-table";
import { money } from "@/components/admin/ui/chart-blocks";
import { AdminSalesTable, CodesTable, PartnerModal, PayoutDialog, PayoutsTable, ReverseDialog } from "@/components/admin/referrals/referral-bits";
import { ReferralCodeModal } from "@/components/admin/referrals/referral-code-modal";
import { useReferralStore, type ReferralData } from "@/components/admin/referrals/use-referral-store";
import { COMMISSION_STATUS_LABELS, PARTNER_STATUS_LABELS, type CommissionStatus, type ReferralCode, type Sale } from "@/lib/referrals/model";
import { useMounted } from "@/lib/use-mounted";

const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

export function PartnerDetail({
  partnerId,
  initial,
  plans,
  couponCodes,
  defaultHoldDays,
  linkLifetimeDays,
  appUrl,
}: {
  partnerId: string;
  initial: ReferralData;
  plans: { id: string; name: string }[];
  couponCodes: string[];
  defaultHoldDays: number;
  linkLifetimeDays: number;
  appUrl: string;
}) {
  const mounted = useMounted();
  const store = useReferralStore(initial, couponCodes);
  const { partners, codes, sales, payouts } = store.data;
  const p = partners.find((x) => x.id === partnerId)!;
  const mine = { codes: codes.filter((c) => c.partnerId === partnerId), sales: sales.filter((s) => s.partnerId === partnerId), payouts: payouts.filter((x) => x.partnerId === partnerId) };
  const b = store.balanceOf(partnerId);
  const [editing, setEditing] = useState(false);
  const [editCode, setEditCode] = useState<{ code: ReferralCode | null } | null>(null);
  const [paying, setPaying] = useState(false);
  const [reversing, setReversing] = useState<Sale | null>(null);
  const [ending, setEnding] = useState<ReferralCode | null>(null);
  const [reissue, setReissue] = useState(false);
  // Sales: last 7 days by default, both dates required; the wallet boxes filter by status (data table rule).
  const [saleStatus, setSaleStatus] = useState<"all" | CommissionStatus>("all");
  const [fromInput, setFromInput] = useState(lastDays(7).from);
  const [toInput, setToInput] = useState(lastDays(7).to);
  const rangeError = dateRangeError(fromInput, toInput);
  const range = rangeError ? lastDays(7) : { from: fromInput, to: toInput };
  const shownSales = mine.sales.filter((x) => {
    const d = ymd(new Date(x.at));
    return d >= range.from && d <= range.to && (saleStatus === "all" || x.status === saleStatus);
  });
  const boxFilter = (st: "all" | CommissionStatus) => setSaleStatus(saleStatus === st ? "all" : st);
  const linkExpired = !!p.linkExpiresAt && mounted && new Date(p.linkExpiresAt).getTime() <= Date.now();

  const copyLink = () => {
    void navigator.clipboard?.writeText(`${appUrl}/influencer/r/sample-ananya`);
    toast.success("Private link copied", "Sample link. Real links come with the backend step.");
  };

  return (
    <div className="space-y-6">
      <Link href="/jmp-admin/referrals/partners" aria-label="Back to partners" title="Back to partners" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground sm:min-h-0">
        <ArrowLeft className="size-4" aria-hidden /> Back
      </Link>
      <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800">Sample partner. Saving comes in the backend step.</p>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold">
            {p.name} <Badge variant={p.status === "active" ? "success" : p.status === "paused" ? "warning" : "neutral"}>{PARTNER_STATUS_LABELS[p.status]}</Badge>
          </h1>
          <p className="text-sm text-muted-foreground">{p.email}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="h-11 sm:h-9" onClick={() => setEditing(true)}>
            <Pencil className="size-4" /> Edit
          </Button>
          <Button className="h-11 sm:h-9" disabled={b.availablePaise <= 0} onClick={() => setPaying(true)}>
            <Wallet className="size-4" /> Record payout
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatBox label="Sales" value={String(b.sales)} active={false} onClick={() => setSaleStatus("all")} />
        <StatBox label="Brought in" value={money(b.revenuePaise)} active={false} onClick={() => setSaleStatus("all")} />
        <StatBox label="Earned" value={money(b.earnedPaise)} active={saleStatus === "all"} onClick={() => setSaleStatus("all")} />
        <StatBox label="Pending" value={money(b.pendingPaise)} active={saleStatus === "pending"} onClick={() => boxFilter("pending")} />
        <StatBox label="Available" value={money(b.availablePaise)} active={saleStatus === "available"} onClick={() => boxFilter("available")} />
        <StatBox label="Paid" value={money(b.paidPaise)} active={saleStatus === "paid"} onClick={() => boxFilter("paid")} />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
          <h2 className="font-semibold">Profile</h2>
          <dl className="space-y-1.5">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Mobile</dt>
              <dd>{p.phone ? `+91 ${p.phone}` : "Not given"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Hold</dt>
              <dd>
                {p.holdDays} {p.holdDays === 1 ? "day" : "days"}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Partner since</dt>
              <dd>{mounted ? longDate(p.createdAt) : ""}</dd>
            </div>
          </dl>
          {p.links.length > 0 && (
            <ul className="space-y-1 pt-1">
              {p.links.map((l) => (
                <li key={l} className="truncate">
                  <a href={l} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                    {l.replace(/^https?:\/\//, "")}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {p.note && <p className="pt-1 text-xs text-muted-foreground">{p.note}</p>}
        </section>

        <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
          <h2 className="flex items-center gap-1.5 font-semibold">
            <Link2 className="size-4" aria-hidden /> Private link
          </h2>
          <p className="text-muted-foreground">
            {!p.linkActive ? "Turned off." : linkExpired ? "Expired. Reissue it to send them a new one." : p.linkExpiresAt && mounted ? `Works until ${longDate(p.linkExpiresAt)}.` : "Works."}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {p.linkActive && !linkExpired && (
              <Button variant="outline" size="sm" onClick={copyLink}>
                <Copy className="size-4" /> Copy
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => setReissue(true)}>
              <RefreshCw className="size-4" /> {p.linkActive ? "Reissue" : "Turn on"}
            </Button>
            {p.linkActive && (
              <Button variant="outline" size="sm" onClick={() => store.updatePartner(p.id, { linkActive: false }, "Private link turned off")}>
                <Link2Off className="size-4" /> Turn off
              </Button>
            )}
          </div>
        </section>

        <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
          <h2 className="flex items-center gap-1.5 font-semibold">
            <KeyRound className="size-4" aria-hidden /> Sign-in
          </h2>
          <p className="text-muted-foreground">
            {p.lastSignInAt && mounted ? `Last signed in ${longDate(p.lastSignInAt)}.` : p.invitedAt && mounted ? `Invited ${longDate(p.invitedAt)}, not signed in yet.` : "Not invited yet."}
          </p>
          <Button variant="outline" size="sm" onClick={() => store.updatePartner(p.id, { invitedAt: new Date().toISOString() }, `Sign-in email sent to ${p.email}`)}>
            <Mail className="size-4" /> {p.invitedAt ? "Send a new sign-in email" : "Send sign-in invite"}
          </Button>
        </section>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Codes</h2>
          <Button variant="outline" size="sm" onClick={() => setEditCode({ code: null })}>
            <Plus className="size-4" /> New code
          </Button>
        </div>
        <CodesTable codes={mine.codes} partners={partners} sales={mine.sales} showPartner={false} onEdit={(c) => setEditCode({ code: c })} onPause={store.pauseCode} onPauseMany={store.pauseCodes} onEnd={setEnding} resetKey={partnerId} fileName={`referral-codes-${p.name}.csv`} />
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Sales</h2>
        <div className="flex flex-wrap items-end gap-2">
          <select aria-label="Commission status" className={tableSelectCls} value={saleStatus} onChange={(e) => setSaleStatus(e.target.value as typeof saleStatus)}>
            <option value="all">Any status</option>
            {(Object.keys(COMMISSION_STATUS_LABELS) as CommissionStatus[]).map((st) => (
              <option key={st} value={st}>
                {COMMISSION_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
          <DateRangeFields from={fromInput} to={toInput} onFrom={setFromInput} onTo={setToInput} error={rangeError} />
        </div>
        {rangeError && <p className="-mt-1 text-xs text-destructive">{rangeError}</p>}
        <AdminSalesTable sales={shownSales} partners={partners} showPartner={false} onReverse={setReversing} resetKey={`${saleStatus}|${range.from}|${range.to}`} fileName={`referral-sales-${p.name}-${range.from}-to-${range.to}.csv`} />
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Payouts</h2>
        <PayoutsTable payouts={mine.payouts} partners={partners} showPartner={false} resetKey={partnerId} fileName={`referral-payouts-${p.name}.csv`} />
      </section>

      <PartnerModal
        open={editing}
        partner={p}
        defaultHoldDays={defaultHoldDays}
        existingEmails={partners.filter((x) => x.id !== p.id).map((x) => x.email)}
        onClose={() => setEditing(false)}
        onSave={async (d) => {
          const problem = await store.savePartner(d);
          if (!problem) setEditing(false);
          return problem;
        }}
      />
      <ReferralCodeModal
        open={editCode !== null}
        code={editCode?.code ?? null}
        partners={partners}
        defaultPartnerId={partnerId}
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
        open={paying}
        partners={[p]}
        defaultPartnerId={p.id}
        availableOf={(id) => store.balanceOf(id).availablePaise}
        onClose={() => setPaying(false)}
        onSave={async (d) => {
          const problem = await store.recordPayout(d);
          if (!problem) setPaying(false);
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
      <ConfirmDialog
        open={reissue}
        onOpenChange={setReissue}
        title={p.linkActive ? "Reissue the private link?" : "Turn the private link on?"}
        description={`${p.linkActive ? "The current link stops working right away. " : ""}The new one works for ${linkLifetimeDays} days. Send it to ${p.name} yourself.`}
        confirmLabel={p.linkActive ? "Reissue" : "Turn on"}
        onConfirm={() =>
          store.updatePartner(p.id, { linkActive: true, linkExpiresAt: new Date(Date.now() + linkLifetimeDays * 86_400_000).toISOString() }, p.linkActive ? "New private link made" : "Private link turned on")
        }
      />
    </div>
  );
}
