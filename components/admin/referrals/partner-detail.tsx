"use client";

// Admin → Referrals → Partners → one partner (docs/referrals/spec.md F28): their
// profile (photo, what they do, contacts, links), what they've earned, how they
// get to their dashboard, and their sales, codes and payouts.

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarDays, Copy, Hourglass, KeyRound, Link2, Link2Off, Lock, Mail, Pause, Pencil, Phone, Play, Plus, RefreshCw, Wallet } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { toast } from "@/components/admin/ui/toast";
import { DateRangeFields, dateRangeError, lastDays, tableSelectCls, ymd } from "@/components/admin/ui/data-table";
import { PhotoButton } from "@/components/referrals/photo-button";
import { EarningsSplit, PromoLinks, RecordTabs } from "@/components/referrals/profile-bits";
import { money } from "@/components/admin/ui/chart-blocks";
import { AdminSalesTable, CodesTable, PartnerModal, PayoutDialog, PayoutsTable, ReverseDialog } from "@/components/admin/referrals/referral-bits";
import { ReferralCharts } from "@/components/admin/referrals/referral-charts";
import { ReferralCodeModal } from "@/components/admin/referrals/referral-code-modal";
import { useReferralStore, type ReferralData } from "@/components/admin/referrals/use-referral-store";
import { COMMISSION_STATUS_LABELS, PARTNER_STATUS_LABELS, earns, partnerTypeLabel, type CommissionStatus, type ReferralCode, type Sale } from "@/lib/referrals/model";
import { useMounted } from "@/lib/use-mounted";
import { cn } from "@/lib/utils";

const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

const TABS = [
  { id: "sales", label: "Sales" },
  { id: "codes", label: "Codes" },
  { id: "payouts", label: "Payouts" },
] as const;

function AccessIcon({ icon: Icon, on }: { icon: typeof KeyRound; on: boolean }) {
  return (
    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", on ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>
      <Icon className="size-4" aria-hidden />
    </span>
  );
}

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
  // A new private link is shown once, right after it's made (only its hash is kept).
  const [newLink, setNewLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [inviting, setInviting] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("sales");
  const records = useRef<HTMLElement>(null);
  // Sales: last 7 days by default, both dates required (data table rule).
  const [saleStatus, setSaleStatus] = useState<"all" | CommissionStatus>("all");
  const [fromInput, setFromInput] = useState(lastDays(7).from);
  const [toInput, setToInput] = useState(lastDays(7).to);
  const rangeError = dateRangeError(fromInput, toInput);
  const range = rangeError ? lastDays(7) : { from: fromInput, to: toInput };
  const shownSales = mine.sales.filter((x) => {
    const d = ymd(new Date(x.at));
    return d >= range.from && d <= range.to && (saleStatus === "all" || x.status === saleStatus);
  });
  /** An earnings box opens the sales behind its number, so the dates go back to when they joined. */
  const showSales = (st: "all" | CommissionStatus) => {
    setTab("sales");
    setSaleStatus(st);
    setFromInput(ymd(new Date(p.createdAt)));
    setToInput(lastDays(7).to);
    records.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  const linkExpired = !!p.linkExpiresAt && mounted && new Date(p.linkExpiresAt).getTime() <= Date.now();

  void appUrl;
  const copyNewLink = () => {
    if (!newLink) return;
    void navigator.clipboard?.writeText(newLink.url);
    toast.success("Private link copied", `Send it to ${p.name}. It won't be shown again.`);
  };

  return (
    <div className="space-y-5">
      <Link href="/jmp-admin/referrals/partners" aria-label="Back to partners" title="Back to partners" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground sm:min-h-0">
        <ArrowLeft className="size-4" aria-hidden /> Back
      </Link>

      {/* Who they are */}
      <section aria-label="Profile" className="overflow-hidden rounded-2xl border bg-card">
        <div className="h-20 bg-gradient-to-r from-primary/35 via-primary/15 to-primary/5 sm:h-28" aria-hidden />
        <div className="relative px-4 pt-px pb-5 sm:px-6">
          <PhotoButton partner={p} onSave={(f) => store.savePhoto(p, f)} onRemove={() => store.removePhoto(p)} onProblem={(title, detail) => toast.error(title, detail)} />

          <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1 className="text-2xl font-semibold tracking-tight break-words">{p.name}</h1>
            <Badge variant={p.status === "active" ? "success" : p.status === "paused" ? "warning" : "neutral"}>{PARTNER_STATUS_LABELS[p.status]}</Badge>
          </div>
          {p.type ? (
            <p className="mt-0.5 text-sm font-medium text-primary">{partnerTypeLabel(p)}</p>
          ) : (
            <button type="button" onClick={() => setEditing(true)} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline sm:min-h-0">
              <Plus className="size-3.5" aria-hidden /> Add what they do
            </button>
          )}

          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
            <li className="flex min-w-0 items-center gap-1.5">
              <Mail className="size-4 shrink-0" aria-hidden />
              <a href={`mailto:${p.email}`} className="truncate hover:text-foreground hover:underline">
                {p.email}
              </a>
            </li>
            {p.phone && (
              <li className="flex items-center gap-1.5">
                <Phone className="size-4 shrink-0" aria-hidden />
                <a href={`tel:+91${p.phone}`} className="hover:text-foreground hover:underline">
                  +91 {p.phone}
                </a>
              </li>
            )}
            <li className="flex items-center gap-1.5">
              <CalendarDays className="size-4 shrink-0" aria-hidden /> Partner since {mounted ? longDate(p.createdAt) : ""}
            </li>
            <li className="flex items-center gap-1.5">
              <Hourglass className="size-4 shrink-0" aria-hidden /> {p.holdDays === 0 ? "No hold on commission" : `${p.holdDays}-day hold on commission`}
            </li>
          </ul>

          <PromoLinks links={p.links} />

          {p.note && (
            <p className="mt-4 flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm break-words text-muted-foreground" title="Only admins see this">
              <Lock className="mt-0.5 size-3.5 shrink-0" aria-label="Only admins see this note" /> {p.note}
            </p>
          )}

          {/* Top right from tablets up; under the details on a phone. */}
          <div className="mt-4 flex items-center gap-2 sm:absolute sm:top-4 sm:right-6">
            <Button variant="outline" className="h-11 sm:h-9" onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Edit profile
            </Button>
            {p.status !== "ended" && (
              <Button variant="outline" className="h-11 sm:h-9" onClick={() => void store.setPartnerStatus(p.id, p.status === "active" ? "paused" : "active")}>
                {p.status === "active" ? <Pause className="size-4" /> : <Play className="size-4" />}
                {p.status === "active" ? "Pause" : "Resume"}
              </Button>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* What they've earned */}
        <section className="rounded-2xl border bg-card p-4 sm:p-6 lg:col-span-2">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-sm text-muted-foreground">Available to pay</h2>
              <p className="mt-0.5 text-3xl font-semibold tracking-tight tabular-nums">{money(b.availablePaise)}</p>
            </div>
            <Button className="h-11 sm:h-9" disabled={b.availablePaise <= 0} onClick={() => setPaying(true)}>
              <Wallet className="size-4" /> Record payout
            </Button>
          </div>
          <EarningsSplit balance={b} onPick={showSales} />
        </section>

        {/* How they get to their dashboard */}
        <section className="rounded-2xl border bg-card p-4 text-sm sm:p-6">
          <h2 className="text-base font-semibold">Dashboard access</h2>
          <div className="mt-4">
            <div className="flex items-start gap-3">
              <AccessIcon icon={KeyRound} on={!!p.lastSignInAt} />
              <div className="min-w-0 flex-1">
                <h3 className="font-medium">Sign-in</h3>
                <p className="text-muted-foreground">
                  {p.lastSignInAt && mounted ? `Last signed in ${longDate(p.lastSignInAt)}` : p.invitedAt && mounted ? `Invited ${longDate(p.invitedAt)}, not signed in yet` : "Not invited yet"}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 h-11 sm:h-8"
                  disabled={inviting}
                  onClick={async () => {
                    setInviting(true);
                    await store.sendInvite(p);
                    setInviting(false);
                  }}
                >
                  <Mail className="size-4" /> {p.invitedAt ? "Send a new sign-in email" : "Send sign-in invite"}
                </Button>
              </div>
            </div>
            <div className="mt-5 flex items-start gap-3 border-t pt-5">
              <AccessIcon icon={Link2} on={p.linkActive && !linkExpired} />
              <div className="min-w-0 flex-1">
                <h3 className="font-medium">Private link</h3>
                <p className="text-muted-foreground">
                  {!p.linkActive ? (p.linkExpiresAt ? "Turned off" : "Not made yet") : linkExpired ? "Expired" : p.linkExpiresAt && mounted ? `Works until ${longDate(p.linkExpiresAt)}` : "Works"}
                </p>
                {newLink && (
                  <div className="mt-2 space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-2.5">
                    <p className="text-xs">Copy it now: for safety it isn&apos;t shown again.</p>
                    <p className="font-mono text-[11px] break-all">{newLink.url}</p>
                    <Button size="sm" className="h-11 sm:h-8" onClick={copyNewLink}>
                      <Copy className="size-4" /> Copy link
                    </Button>
                  </div>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" className="h-11 sm:h-8" onClick={() => setReissue(true)}>
                    <RefreshCw className="size-4" /> {p.linkActive && p.linkExpiresAt ? "New link" : "Make a link"}
                  </Button>
                  {p.linkActive && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-11 sm:h-8"
                      onClick={() => {
                        setNewLink(null);
                        void store.turnOffLink(p.id);
                      }}
                    >
                      <Link2Off className="size-4" /> Turn off
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Their records */}
      <section ref={records} className="scroll-mt-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <RecordTabs label={`${p.name}'s records`} tabs={TABS} value={tab} onChange={setTab} />
          {tab === "codes" && (
            <Button className="h-11 sm:h-9" onClick={() => setEditCode({ code: null })}>
              <Plus className="size-4" /> New code
            </Button>
          )}
        </div>

        <div id="partner-records" role="tabpanel" aria-labelledby={`tab-${tab}`} className="space-y-3">
          {tab === "codes" && <CodesTable codes={mine.codes} partners={partners} sales={mine.sales} showPartner={false} onEdit={(c) => setEditCode({ code: c })} onPause={store.pauseCode} onPauseMany={store.pauseCodes} onEnd={setEnding} resetKey={partnerId} fileName={`referral-codes-${p.name}.csv`} limits={store.data.limits} />}
          {tab === "sales" && (
            <>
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
              <ReferralCharts
                sales={shownSales.filter(earns)}
                from={range.from}
                to={range.to}
                emptyText={shownSales.some((x) => x.status === "test") ? "Only test payments here, and those aren't counted." : undefined}
              />
            </>
          )}
          {tab === "payouts" && <PayoutsTable onSaveProof={store.saveProof} payouts={mine.payouts} partners={partners} showPartner={false} resetKey={partnerId} fileName={`referral-payouts-${p.name}.csv`} />}
        </div>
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
        balanceOf={store.balanceOf}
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
        title="Make a new private link?"
        description={`${p.linkActive && p.linkExpiresAt ? "The current link stops working right away. " : ""}The new one works for ${linkLifetimeDays} days and is shown once, for you to send to ${p.name}.`}
        confirmLabel="Make link"
        onConfirm={async () => {
          const r = await store.reissueLink(p.id);
          if (r) setNewLink(r);
        }}
      />
    </div>
  );
}
