"use client";

// The code modal (docs/coupons/spec.md C26): every option of a code in one
// place, with a live plain-words summary and the problems that stop a save.

import { useState } from "react";
import { Shuffle } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { Input } from "@/components/admin/ui/input";
import { Field } from "@/components/admin/settings/form-bits";
import { ymd } from "@/components/admin/ui/data-table";
import { InfoTip } from "@/components/ui/info-tip";
import { AI_DURATIONS, DIFFICULTIES, type Difficulty } from "@/lib/mock-interviews/model";
import {
  AUDIENCE_LABELS,
  COUPON_LIMITS,
  KIND_LABELS,
  PAYMENT_TYPE_LABELS,
  TARGET_LABELS,
  couponErrors,
  describeCoupon,
  normalizeCode,
  randomCode,
  type Audience,
  type BillingPeriod,
  type Coupon,
  type CouponKind,
  type CouponTarget,
  type PlanPaymentType,
} from "@/lib/coupons/model";
import { cn } from "@/lib/utils";

type Draft = {
  code: string;
  note: string;
  kind: CouponKind;
  percent: string;
  cap: string;
  amount: string;
  targets: CouponTarget[];
  planIds: string[];
  billing: BillingPeriod[];
  paymentTypes: PlanPaymentType[];
  firstPaymentOnly: boolean;
  difficulty: Difficulty;
  durationMin: number;
  audience: Audience;
  emails: string;
  totalLimit: string;
  perPersonLimit: string;
  minOrder: string;
  starts: string;
  ends: string;
};

const rupeeText = (paise: number | null) => (paise === null ? "" : String(paise / 100));
const toPaise = (s: string) => (s.trim() === "" ? null : Math.round(Number(s) * 100));
const toInt = (s: string) => (s.trim() === "" ? null : Number(s));

function draftOf(c: Coupon | null, preset?: "free_for_one"): Draft {
  if (!c)
    return {
      code: preset ? randomCode() : "",
      note: "",
      kind: preset ? "free_interview" : "percent",
      percent: "",
      cap: "",
      amount: "",
      targets: ["plans", "ai_interviews", "packages"],
      planIds: [],
      billing: ["monthly", "yearly"],
      paymentTypes: ["new", "renew", "upgrade"],
      firstPaymentOnly: false,
      difficulty: "Medium",
      durationMin: 30,
      audience: preset ? "emails" : "anyone",
      emails: "",
      totalLimit: preset ? "1" : "",
      perPersonLimit: "1",
      minOrder: "",
      starts: "",
      ends: "",
    };
  return {
    code: c.code,
    note: c.note,
    kind: c.kind,
    percent: c.kind === "percent" ? String(c.value) : "",
    cap: rupeeText(c.capPaise),
    amount: c.kind === "amount" ? rupeeText(c.value) : "",
    targets: c.targets,
    planIds: c.planIds,
    billing: c.billing,
    paymentTypes: c.paymentTypes,
    firstPaymentOnly: c.firstPaymentOnly,
    difficulty: c.freeInterview?.difficulty ?? "Medium",
    durationMin: c.freeInterview?.durationMin ?? 30,
    audience: c.audience,
    emails: c.emails.join("\n"),
    totalLimit: c.totalLimit === null ? "" : String(c.totalLimit),
    perPersonLimit: c.perPersonLimit === null ? "" : String(c.perPersonLimit),
    minOrder: rupeeText(c.minOrderPaise),
    starts: c.startsAt ? ymd(new Date(c.startsAt)) : "",
    ends: c.endsAt ? ymd(new Date(c.endsAt)) : "",
  };
}

function couponOf(d: Draft) {
  const free = d.kind === "free_interview";
  return {
    code: normalizeCode(d.code),
    note: d.note.trim(),
    kind: d.kind,
    value: d.kind === "percent" ? Number(d.percent || 0) : d.kind === "amount" ? (toPaise(d.amount) ?? 0) : 0,
    capPaise: d.kind === "percent" ? toPaise(d.cap) : null,
    targets: free ? (["ai_interviews"] as CouponTarget[]) : d.targets,
    planIds: d.planIds,
    billing: d.billing,
    paymentTypes: d.paymentTypes,
    firstPaymentOnly: d.firstPaymentOnly,
    freeInterview: free ? { difficulty: d.difficulty, durationMin: d.durationMin } : null,
    audience: d.audience,
    emails: d.audience === "emails" ? [...new Set(d.emails.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))] : [],
    totalLimit: toInt(d.totalLimit),
    perPersonLimit: toInt(d.perPersonLimit),
    startsAt: d.starts ? new Date(`${d.starts}T00:00:00`).toISOString() : null,
    endsAt: d.ends ? new Date(`${d.ends}T23:59:59`).toISOString() : null,
    minOrderPaise: free ? null : toPaise(d.minOrder),
  };
}

function Chips<T extends string | number>({
  options,
  value,
  onToggle,
  label,
}: {
  options: { id: T; label: string }[];
  value: T[];
  onToggle: (id: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o.id);
        return (
          <button
            key={String(o.id)}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(o.id)}
            className={cn(
              "min-h-11 rounded-lg border px-3 text-sm transition-colors sm:min-h-9",
              on ? "border-primary bg-primary/10 font-medium text-primary" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

export function CouponModal({
  open,
  coupon,
  preset,
  plans,
  planNames,
  existingCodes,
  onClose,
  onSave,
}: {
  open: boolean;
  coupon: Coupon | null;
  preset?: "free_for_one";
  plans: { id: string; name: string }[];
  planNames: Record<string, string>;
  existingCodes: string[];
  onClose: () => void;
  onSave: (c: Coupon) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        {open && <ModalBody key={coupon?.id ?? preset ?? "new"} coupon={coupon} preset={preset} plans={plans} planNames={planNames} existingCodes={existingCodes} onClose={onClose} onSave={onSave} />}
      </DialogContent>
    </Dialog>
  );
}

function ModalBody({
  coupon,
  preset,
  plans,
  planNames,
  existingCodes,
  onClose,
  onSave,
}: {
  coupon: Coupon | null;
  preset?: "free_for_one";
  plans: { id: string; name: string }[];
  planNames: Record<string, string>;
  existingCodes: string[];
  onClose: () => void;
  onSave: (c: Coupon) => void;
}) {
  const [d, setD] = useState<Draft>(() => draftOf(coupon, preset));
  const [tried, setTried] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((cur) => ({ ...cur, [k]: v }));
  const c = couponOf(d);
  const used = (coupon?.uses ?? 0) > 0;
  const errors = [
    ...couponErrors(c),
    ...(existingCodes.includes(c.code) ? ["Another code already uses that name."] : []),
    ...(c.emails.length > COUPON_LIMITS.emailsMax ? [`Up to ${COUPON_LIMITS.emailsMax} emails per code.`] : []),
  ];
  const free = d.kind === "free_interview";
  const plansOn = !free && d.targets.includes("plans");

  const save = () => {
    setTried(true);
    if (errors.length) return;
    onSave({
      ...c,
      id: coupon?.id ?? `c-${Date.now()}`,
      paused: coupon?.paused ?? false,
      createdAt: coupon?.createdAt ?? new Date().toISOString(),
      uses: coupon?.uses ?? 0,
      revenuePaise: coupon?.revenuePaise ?? 0,
      discountPaise: coupon?.discountPaise ?? 0,
    });
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{coupon ? `Edit ${coupon.code}` : preset ? "Free interview for one person" : "New code"}</DialogTitle>
      </DialogHeader>

      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Code" hint={used ? "Can't be changed after the code has been used." : "Letters, digits and hyphens. Not case-sensitive."}>
            <div className="flex gap-2">
              <Input value={d.code} disabled={used} onChange={(e) => set("code", e.target.value.toUpperCase())} maxLength={COUPON_LIMITS.codeMax} className="font-mono" placeholder="LAUNCH20" />
              {!used && (
                <Button type="button" variant="outline" className="h-9 shrink-0" onClick={() => set("code", randomCode())} aria-label="Make a random code">
                  <Shuffle className="size-4" />
                </Button>
              )}
            </div>
          </Field>
          <Field label="Note (only admins see it)">
            <Input value={d.note} onChange={(e) => set("note", e.target.value)} maxLength={COUPON_LIMITS.noteMax} placeholder="Ticket, campaign or partner" />
          </Field>
        </div>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Discount</h3>
          {used ? (
            <p className="text-sm">
              {KIND_LABELS[d.kind]} <InfoTip label="Why it's locked">What a code takes off can&apos;t change after someone has used it. End it and make a new one instead.</InfoTip>
            </p>
          ) : (
            <Chips label="Kind" options={(Object.keys(KIND_LABELS) as CouponKind[]).map((k) => ({ id: k, label: KIND_LABELS[k] }))} value={[d.kind]} onToggle={(k) => set("kind", k)} />
          )}
          {d.kind === "percent" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Percentage off" hint={`1 to ${COUPON_LIMITS.percentMax}.`}>
                <Input type="number" inputMode="numeric" min={1} max={COUPON_LIMITS.percentMax} disabled={used} value={d.percent} onChange={(e) => set("percent", e.target.value)} placeholder="20" />
              </Field>
              <Field label="Most it takes off, ₹" hint="Empty for no cap.">
                <Input type="number" inputMode="decimal" min={1} disabled={used} value={d.cap} onChange={(e) => set("cap", e.target.value)} placeholder="200" />
              </Field>
            </div>
          )}
          {d.kind === "amount" && (
            <Field label="Amount off, ₹" hint="Taken off the price shown, GST included." className="sm:max-w-[50%]">
              <Input type="number" inputMode="decimal" min={1} disabled={used} value={d.amount} onChange={(e) => set("amount", e.target.value)} placeholder="100" />
            </Field>
          )}
          {free && (
            <div className="space-y-3">
              <Field label="Level">
                <Chips label="Level" options={DIFFICULTIES.map((x) => ({ id: x, label: x }))} value={[d.difficulty]} onToggle={(x) => !used && set("difficulty", x)} />
              </Field>
              <Field label="Length">
                <Chips label="Length" options={AI_DURATIONS.map((x) => ({ id: x as number, label: `${x} min` }))} value={[d.durationMin]} onToggle={(x) => !used && set("durationMin", x)} />
              </Field>
            </div>
          )}
        </section>

        {!free && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Works on</h3>
            <Chips label="Works on" options={(Object.keys(TARGET_LABELS) as CouponTarget[]).map((t) => ({ id: t, label: TARGET_LABELS[t] }))} value={d.targets} onToggle={(t) => set("targets", toggle(d.targets, t))} />
            {plansOn && (
              <div className="space-y-3 rounded-xl border border-border p-3">
                {plans.length > 0 && (
                  <Field label="Plans" hint="None picked means any paid plan.">
                    <Chips label="Plans" options={plans.map((p) => ({ id: p.id, label: p.name }))} value={d.planIds} onToggle={(id) => set("planIds", toggle(d.planIds, id))} />
                  </Field>
                )}
                <Field label="Billing">
                  <Chips
                    label="Billing"
                    options={[
                      { id: "monthly" as BillingPeriod, label: "Monthly" },
                      { id: "yearly" as BillingPeriod, label: "Yearly" },
                    ]}
                    value={d.billing}
                    onToggle={(b) => set("billing", toggle(d.billing, b))}
                  />
                </Field>
                <Field label="Payments">
                  <Chips label="Payments" options={(Object.keys(PAYMENT_TYPE_LABELS) as PlanPaymentType[]).map((p) => ({ id: p, label: PAYMENT_TYPE_LABELS[p] }))} value={d.paymentTypes} onToggle={(p) => set("paymentTypes", toggle(d.paymentTypes, p))} />
                </Field>
                <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-0">
                  <input type="checkbox" className="size-4 accent-primary" checked={d.firstPaymentOnly} onChange={(e) => set("firstPaymentOnly", e.target.checked)} />
                  First plan payment only
                  <InfoTip label="About first payment">Works only if the person has never paid for a plan before.</InfoTip>
                </label>
              </div>
            )}
          </section>
        )}

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Who can use it</h3>
          <Chips label="Who" options={(Object.keys(AUDIENCE_LABELS) as Audience[]).map((a) => ({ id: a, label: AUDIENCE_LABELS[a] }))} value={[d.audience]} onToggle={(a) => set("audience", a)} />
          {d.audience === "new_users" && <p className="text-xs text-muted-foreground">People who have never paid for anything.</p>}
          {d.audience === "emails" && (
            <Field label="Emails" hint="One per line, or separated by commas. They must sign in with these emails.">
              <textarea
                value={d.emails}
                onChange={(e) => set("emails", e.target.value)}
                rows={3}
                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                placeholder="name@example.com"
              />
            </Field>
          )}
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Limits</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Total uses" hint="Empty for no limit.">
              <Input type="number" inputMode="numeric" min={1} value={d.totalLimit} onChange={(e) => set("totalLimit", e.target.value)} />
            </Field>
            <Field label="Uses per person" hint="Empty for no limit.">
              <Input type="number" inputMode="numeric" min={1} value={d.perPersonLimit} onChange={(e) => set("perPersonLimit", e.target.value)} />
            </Field>
            {!free && (
              <Field label="Minimum order, ₹" hint="Empty for none.">
                <Input type="number" inputMode="decimal" min={1} value={d.minOrder} onChange={(e) => set("minOrder", e.target.value)} />
              </Field>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Starts" hint="Empty starts right away.">
              <Input type="date" value={d.starts} onChange={(e) => set("starts", e.target.value)} />
            </Field>
            <Field label="Ends" hint="Ends at the end of this day. Empty never ends.">
              <Input type="date" value={d.ends} onChange={(e) => set("ends", e.target.value)} />
            </Field>
          </div>
        </section>

        <div className="rounded-xl bg-primary/5 px-3 py-2.5 text-sm">
          <span className="font-mono font-semibold">{c.code || "CODE"}</span>: {describeCoupon({ ...c, paused: false }, planNames)}
        </div>
        {tried && errors.length > 0 && (
          <ul className="list-disc space-y-0.5 pl-5 text-sm text-destructive" role="alert">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" className="h-11 sm:h-9" onClick={onClose}>
          Cancel
        </Button>
        <Button className="h-11 sm:h-9" onClick={save}>
          {coupon ? "Save changes" : "Create code"}
        </Button>
      </DialogFooter>
    </>
  );
}
