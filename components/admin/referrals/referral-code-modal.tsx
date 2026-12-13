"use client";

// The referral code modal (docs/referrals/spec.md F4–F6, F29): which partner,
// the code, and for each of plans, packages and single interviews its own
// discount and commission, plus the same conditions as a coupon. Each field is
// checked as you leave it and all of them on Save (referralCodeErrors).

import { useState } from "react";
import { CircleAlert, Loader2, Shuffle } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { LossNote } from "@/components/admin/coupons/loss-note";
import { termsOfCode } from "@/lib/coupons/profit";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { Input } from "@/components/admin/ui/input";
import { tableSelectCls, ymd } from "@/components/admin/ui/data-table";
import { InfoTip } from "@/components/ui/info-tip";
import { Chips, FieldBox, GroupError, digits, money, rupeeText, toInt, toPaise, toggle } from "@/components/admin/coupons/coupon-modal";
import { COUPON_LIMITS, PAYMENT_TYPE_LABELS, normalizeCode, randomCode, type BillingPeriod, type PlanPaymentType } from "@/lib/coupons/model";
import {
  REFERRAL_LIMITS,
  TARGETS,
  TARGET_LABELS,
  defaultTerms,
  referralCodeErrors,
  termsLabel,
  type Partner,
  type ReferralCode,
  type ReferralCodeField,
  type Target,
  type TargetTerms,
} from "@/lib/referrals/model";
import { cn } from "@/lib/utils";

type TermsDraft = { on: boolean; kind: "percent" | "amount"; value: string; cap: string; commission: string };
type Draft = {
  partnerId: string;
  code: string;
  note: string;
  terms: Record<Target, TermsDraft>;
  planIds: string[];
  billing: BillingPeriod[];
  paymentTypes: PlanPaymentType[];
  firstPaymentOnly: boolean;
  audience: "anyone" | "new_users";
  totalLimit: string;
  perPersonLimit: string;
  minOrder: string;
  starts: string;
  ends: string;
};

const termsDraft = (t: TargetTerms): TermsDraft => ({
  on: t.on,
  kind: t.discountKind,
  value: t.discountKind === "percent" ? String(t.discountValue) : rupeeText(t.discountValue),
  cap: rupeeText(t.capPaise),
  commission: String(t.commissionPercent),
});
const termsOf = (d: TermsDraft): TargetTerms => ({
  on: d.on,
  discountKind: d.kind,
  discountValue: d.kind === "percent" ? Number(d.value || 0) : (toPaise(d.value) ?? 0),
  capPaise: d.kind === "percent" ? toPaise(d.cap) : null,
  commissionPercent: Number(d.commission || 0),
});
/** Commission: digits and one decimal. */
const percent1 = (v: string) => v.replace(/[^\d.]/g, "").match(/^\d{0,2}(\.\d?)?/)?.[0] ?? "";

function draftOf(c: ReferralCode | null, partnerId: string): Draft {
  const t = c?.terms ?? defaultTerms();
  return {
    partnerId: c?.partnerId ?? partnerId,
    code: c?.code ?? "",
    note: c?.note ?? "",
    terms: { plans: termsDraft(t.plans), packages: termsDraft(t.packages), ai_interviews: termsDraft(t.ai_interviews) },
    planIds: c?.planIds ?? [],
    billing: c?.billing ?? ["monthly", "yearly"],
    paymentTypes: c?.paymentTypes ?? ["new", "renew", "upgrade"],
    firstPaymentOnly: c?.firstPaymentOnly ?? false,
    audience: c?.audience ?? "anyone",
    totalLimit: c?.totalLimit == null ? "" : String(c.totalLimit),
    perPersonLimit: c ? (c.perPersonLimit == null ? "" : String(c.perPersonLimit)) : "1",
    minOrder: rupeeText(c?.minOrderPaise ?? null),
    starts: c?.startsAt ? ymd(new Date(c.startsAt)) : "",
    ends: c?.endsAt ? ymd(new Date(c.endsAt)) : "",
  };
}

function codeOf(d: Draft) {
  return {
    code: normalizeCode(d.code),
    note: d.note.trim(),
    terms: { plans: termsOf(d.terms.plans), packages: termsOf(d.terms.packages), ai_interviews: termsOf(d.terms.ai_interviews) },
    planIds: d.planIds,
    billing: d.billing,
    paymentTypes: d.paymentTypes,
    firstPaymentOnly: d.terms.plans.on && d.firstPaymentOnly,
    audience: d.audience,
    totalLimit: toInt(d.totalLimit),
    perPersonLimit: toInt(d.perPersonLimit),
    minOrderPaise: toPaise(d.minOrder),
    startsAt: d.starts ? new Date(`${d.starts}T00:00:00`).toISOString() : null,
    endsAt: d.ends ? new Date(`${d.ends}T23:59:59`).toISOString() : null,
  };
}

export type ReferralCodeDraft = ReturnType<typeof codeOf> & { id: string | null; partnerId: string };

const ORDER: ReferralCodeField[] = ["code", "note", "targets", ...TARGETS.flatMap((t) => [`${t}.discount`, `${t}.cap`, `${t}.commission`] as ReferralCodeField[]), "billing", "paymentTypes", "firstPaymentOnly", "totalLimit", "perPersonLimit", "minOrder", "starts", "ends"];

export function ReferralCodeModal({
  open,
  code,
  partners,
  defaultPartnerId,
  plans,
  existingCodes,
  usedBefore,
  onClose,
  onSave,
}: {
  open: boolean;
  code: ReferralCode | null;
  partners: Pick<Partner, "id" | "name" | "status">[];
  defaultPartnerId?: string;
  plans: { id: string; name: string }[];
  /** Every coupon and referral code name, except this one's. */
  existingCodes: string[];
  /** This code has sales: its name and terms are locked (they're on orders). */
  usedBefore: boolean;
  onClose: () => void;
  onSave: (d: ReferralCodeDraft) => Promise<string | null>;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        {open && (
          <Body
            key={code?.id ?? "new"}
            code={code}
            partners={partners}
            defaultPartnerId={defaultPartnerId ?? partners.find((p) => p.status === "active")?.id ?? ""}
            plans={plans}
            existingCodes={existingCodes}
            usedBefore={usedBefore}
            onClose={onClose}
            onSave={onSave}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Body({
  code,
  partners,
  defaultPartnerId,
  plans,
  existingCodes,
  usedBefore,
  onClose,
  onSave,
}: {
  code: ReferralCode | null;
  partners: Pick<Partner, "id" | "name" | "status">[];
  defaultPartnerId: string;
  plans: { id: string; name: string }[];
  existingCodes: string[];
  usedBefore: boolean;
  onClose: () => void;
  onSave: (d: ReferralCodeDraft) => Promise<string | null>;
}) {
  const [d, setD] = useState<Draft>(() => draftOf(code, defaultPartnerId));
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState("");
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((cur) => ({ ...cur, [k]: v }));
  const setTerm = (t: Target, patch: Partial<TermsDraft>) => setD((cur) => ({ ...cur, terms: { ...cur.terms, [t]: { ...cur.terms[t], ...patch } } }));
  const touch = (f: string) => setTouched((cur) => (cur.has(f) ? cur : new Set(cur).add(f)));
  const c = codeOf(d);
  const errors = referralCodeErrors(c, { existingCodes, saved: code ? { startsAt: code.startsAt, endsAt: code.endsAt } : undefined });
  const err = (f: ReferralCodeField) => ((tried || touched.has(f)) && errors[f]) || undefined;
  const count = Object.keys(errors).length + (d.partnerId ? 0 : 1);
  const ip = (f: string) => ({ id: `cf-${f}`, "aria-invalid": err(f as ReferralCodeField) ? true : undefined, "aria-describedby": `cf-${f}-msg` });

  const save = async () => {
    setTried(true);
    setServerError("");
    const first = ORDER.find((f) => errors[f]);
    if (first || !d.partnerId) {
      const el = document.querySelector<HTMLElement>(`[data-field="${first ?? "partner"}"]`);
      el?.scrollIntoView({ block: "center" });
      el?.querySelector<HTMLElement>("input, select, button")?.focus({ preventScroll: true });
      return;
    }
    setSaving(true);
    const problem = await onSave({ ...c, id: code?.id ?? null, partnerId: d.partnerId }).catch(() => "Couldn't save the code. Try again.");
    setSaving(false);
    if (problem) setServerError(problem);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{code ? `Edit ${code.code}` : "New referral code"}</DialogTitle>
      </DialogHeader>

      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <div data-field="partner" className="space-y-1.5">
            <label htmlFor="cf-partner" className="text-xs text-muted-foreground">
              Partner
            </label>
            <select id="cf-partner" disabled={!!code} className={cn(tableSelectCls, "h-9 w-full")} value={d.partnerId} onChange={(e) => set("partnerId", e.target.value)} aria-invalid={tried && !d.partnerId ? true : undefined}>
              <option value="">Pick a partner</option>
              {partners
                .filter((p) => p.status !== "ended" || p.id === d.partnerId)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.status === "paused" ? " (paused)" : ""}
                  </option>
                ))}
            </select>
            {tried && !d.partnerId && <GroupError field="partner" message="Pick who this code belongs to." />}
          </div>
          <FieldBox field="code" label="Code" error={err("code")} onTouch={touch} hint={usedBefore ? "Locked: it's on orders already." : "3 to 30 letters, digits or hyphens."}>
            <div className="flex gap-2">
              <Input {...ip("code")} value={d.code} disabled={usedBefore} onChange={(e) => set("code", e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))} maxLength={COUPON_LIMITS.codeMax} autoComplete="off" className="font-mono" placeholder="e.g. ANANYA15" />
              {!usedBefore && (
                <Button type="button" variant="outline" className="h-9 shrink-0" onClick={() => set("code", randomCode("REF"))} aria-label="Make a random code">
                  <Shuffle className="size-4" />
                </Button>
              )}
            </div>
          </FieldBox>
          <FieldBox field="note" label="Note (only admins see it)" error={err("note")} onTouch={touch}>
            <Input {...ip("note")} value={d.note} onChange={(e) => set("note", e.target.value)} maxLength={REFERRAL_LIMITS.noteMax} placeholder="e.g. Instagram campaign" />
          </FieldBox>
        </div>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">
            Discount and commission{" "}
            <InfoTip label="About commission">Commission is a share of what the buyer paid after this discount, before GST.</InfoTip>
          </h3>
          <GroupError field="targets" message={errors.targets} />
          <div className="grid gap-3 lg:grid-cols-3">
            {TARGETS.map((t) => {
              const x = d.terms[t];
              return (
                <div key={t} className={cn("space-y-3 rounded-xl border p-3", x.on ? "border-primary/40" : "border-border opacity-70")}>
                  <label className="flex min-h-11 items-center justify-between gap-2 text-sm font-medium sm:min-h-0">
                    {TARGET_LABELS[t]}
                    <input type="checkbox" className="size-4 accent-primary" checked={x.on} disabled={usedBefore} onChange={(e) => setTerm(t, { on: e.target.checked })} />
                  </label>
                  {x.on && (
                    <>
                      <Chips
                        label={`${TARGET_LABELS[t]} discount kind`}
                        disabled={usedBefore}
                        options={[
                          { id: "percent" as const, label: "% off" },
                          { id: "amount" as const, label: "₹ off" },
                        ]}
                        value={[x.kind]}
                        onToggle={(k) => setTerm(t, { kind: k, value: "" })}
                      />
                      <FieldBox field={`${t}.discount`} label={x.kind === "percent" ? "Discount, %" : "Discount, ₹"} error={err(`${t}.discount`)} onTouch={touch}>
                        <Input {...ip(`${t}.discount`)} inputMode={x.kind === "percent" ? "numeric" : "decimal"} disabled={usedBefore} value={x.value} onChange={(e) => setTerm(t, { value: x.kind === "percent" ? digits(e.target.value).slice(0, 2) : money(e.target.value) })} placeholder={x.kind === "percent" ? "e.g. 10" : "e.g. 100"} />
                      </FieldBox>
                      {x.kind === "percent" && (
                        <FieldBox field={`${t}.cap`} label="Most it takes off, ₹" hint="Empty for no cap." error={err(`${t}.cap`)} onTouch={touch}>
                          <Input {...ip(`${t}.cap`)} inputMode="decimal" disabled={usedBefore} value={x.cap} onChange={(e) => setTerm(t, { cap: money(e.target.value) })} />
                        </FieldBox>
                      )}
                      <FieldBox field={`${t}.commission`} label="Commission, %" hint={`0 to ${REFERRAL_LIMITS.commissionMax}.`} error={err(`${t}.commission`)} onTouch={touch}>
                        <Input {...ip(`${t}.commission`)} inputMode="decimal" disabled={usedBefore} value={x.commission} onChange={(e) => setTerm(t, { commission: percent1(e.target.value) })} placeholder="e.g. 15" />
                      </FieldBox>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {d.terms.plans.on && (
          <section className="space-y-3 rounded-xl border p-3">
            <h3 className="text-sm font-semibold">Plans</h3>
            {plans.length > 0 && (
              <div className="space-y-1.5">
                <Chips label="Plans" options={plans.map((p) => ({ id: p.id, label: p.name }))} value={d.planIds} onToggle={(id) => set("planIds", toggle(d.planIds, id))} />
                <p className="text-[11px] text-muted-foreground">None picked means any paid plan.</p>
              </div>
            )}
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground">Billing</p>
              <Chips label="Billing" invalid={!!errors.billing} options={[{ id: "monthly" as BillingPeriod, label: "Monthly" }, { id: "yearly" as BillingPeriod, label: "Yearly" }]} value={d.billing} onToggle={(b) => set("billing", toggle(d.billing, b))} />
              <GroupError field="billing" message={errors.billing} />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground">Payments</p>
              <Chips label="Payments" invalid={!!errors.paymentTypes} options={(Object.keys(PAYMENT_TYPE_LABELS) as PlanPaymentType[]).map((p) => ({ id: p, label: PAYMENT_TYPE_LABELS[p] }))} value={d.paymentTypes} onToggle={(p) => set("paymentTypes", toggle(d.paymentTypes, p))} />
              <GroupError field="paymentTypes" message={errors.paymentTypes} />
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-0">
              <input type="checkbox" className="size-4 accent-primary" checked={d.firstPaymentOnly} onChange={(e) => set("firstPaymentOnly", e.target.checked)} />
              First plan payment only
            </label>
            <GroupError field="firstPaymentOnly" message={errors.firstPaymentOnly} />
          </section>
        )}

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Who and limits</h3>
          <Chips label="Who" options={[{ id: "anyone" as const, label: "Anyone with the code" }, { id: "new_users" as const, label: "New users only" }]} value={[d.audience]} onToggle={(a) => set("audience", a)} />
          <div className="grid gap-3 sm:grid-cols-3">
            <FieldBox field="totalLimit" label="Total uses" hint="Empty for no limit." error={err("totalLimit")} onTouch={touch}>
              <Input {...ip("totalLimit")} inputMode="numeric" value={d.totalLimit} onChange={(e) => set("totalLimit", digits(e.target.value))} />
            </FieldBox>
            <FieldBox field="perPersonLimit" label="Uses per person" hint="Empty for no limit." error={err("perPersonLimit")} onTouch={touch}>
              <Input {...ip("perPersonLimit")} inputMode="numeric" value={d.perPersonLimit} onChange={(e) => set("perPersonLimit", digits(e.target.value))} />
            </FieldBox>
            <FieldBox field="minOrder" label="Minimum order, ₹" hint="Empty for none." error={err("minOrder")} onTouch={touch}>
              <Input {...ip("minOrder")} inputMode="decimal" value={d.minOrder} onChange={(e) => set("minOrder", money(e.target.value))} />
            </FieldBox>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldBox field="starts" label="Starts" hint="Empty starts right away." error={err("starts")} onTouch={touch}>
              <Input {...ip("starts")} type="date" min={ymd(new Date())} value={d.starts} onChange={(e) => set("starts", e.target.value)} />
            </FieldBox>
            <FieldBox field="ends" label="Ends" hint="Ends at the end of this day. Empty never ends." error={err("ends")} onTouch={touch}>
              <Input {...ip("ends")} type="date" min={d.starts || ymd(new Date())} value={d.ends} onChange={(e) => set("ends", e.target.value)} />
            </FieldBox>
          </div>
        </section>

        <div className="rounded-xl bg-primary/5 px-3 py-2.5 text-sm">
          <p className="font-mono font-semibold">{c.code || "CODE"}</p>
          <ul className="mt-1 space-y-0.5 text-xs">
            {TARGETS.map((t) => (
              <li key={t}>
                <span className="text-muted-foreground">{TARGET_LABELS[t]}:</span> {termsLabel(c.terms[t])}
              </li>
            ))}
          </ul>
        </div>
        <LossNote terms={termsOfCode({ code: c.code, kind: "referral", value: 0, capPaise: null, targets: [], minOrderPaise: c.minOrderPaise, referralTerms: c.terms })} />
      </div>

      <DialogFooter className="items-center">
        {tried && count > 0 ? (
          <p role="alert" className="mr-auto flex items-center gap-1 text-xs text-destructive">
            <CircleAlert className="size-3.5" aria-hidden /> Fix {count === 1 ? "the field" : `the ${count} fields`} marked in red.
          </p>
        ) : (
          serverError && (
            <p role="alert" className="mr-auto text-xs text-destructive">
              {serverError}
            </p>
          )
        )}
        <Button variant="outline" className="h-11 sm:h-9" onClick={onClose}>
          Cancel
        </Button>
        <Button className="h-11 sm:h-9" onClick={() => void save()} disabled={saving}>
          {saving && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
          {code ? "Save changes" : "Create code"}
        </Button>
      </DialogFooter>
    </>
  );
}
