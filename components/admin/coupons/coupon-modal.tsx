"use client";

// The code modal (docs/coupons/spec.md C26): every option of a code in one
// place, with a live plain-words summary. Each field is checked as you leave it
// (and all of them on Save), with the problem shown under the field; the rules
// are couponErrors in lib/coupons/model.ts, which the server will run too.

import { useState } from "react";
import { CircleAlert, Loader2, Shuffle } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { LossNote } from "@/components/admin/coupons/loss-note";
import { termsOfCode } from "@/lib/coupons/profit";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";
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
  type CouponField,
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

export const rupeeText = (paise: number | null) => (paise === null ? "" : String(paise / 100));
export const toPaise = (s: string) => (s.trim() === "" ? null : Math.round(Number(s) * 100));
export const toInt = (s: string) => (s.trim() === "" ? null : Number(s));
/** Whole numbers only, as typed (no "e", "-" or "."). */
export const digits = (v: string) => v.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 7);
/** Rupees: digits and up to 2 decimals. */
export const money = (v: string) => (v.replace(/[^\d.]/g, "").match(/^\d{0,6}(\.\d{0,2})?/)?.[0] ?? "");

function draftOf(c: Coupon | null, preset?: "free_for_one", presetEmail?: string): Draft {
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
      emails: presetEmail ?? "",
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
    firstPaymentOnly: !free && d.targets.includes("plans") && d.firstPaymentOnly,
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

/** What the modal sends to saveCouponAction. */
export type CouponDraft = ReturnType<typeof couponOf> & { id: string | null };

/** Top to bottom, for jumping to the first problem on Save. */
const FIELD_ORDER: CouponField[] = ["code", "note", "percent", "cap", "amount", "targets", "billing", "paymentTypes", "firstPaymentOnly", "emails", "totalLimit", "perPersonLimit", "minOrder", "starts", "ends"];

export function Chips<T extends string | number>({
  options,
  value,
  onToggle,
  label,
  invalid,
  disabled,
}: {
  options: { id: T; label: string }[];
  value: T[];
  onToggle: (id: T) => void;
  label: string;
  invalid?: boolean;
  disabled?: boolean;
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
            disabled={disabled}
            onClick={() => onToggle(o.id)}
            className={cn(
              "min-h-11 rounded-lg border px-3 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-9",
              on ? "border-primary bg-primary/10 font-medium text-primary" : "border-border text-muted-foreground hover:text-foreground",
              invalid && !on && "border-destructive/60",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** A labeled field: the hint underneath, or the problem in its place. Also used by the referral code modal. */
export function FieldBox<F extends string>({
  field,
  label,
  hint,
  error,
  onTouch,
  className,
  children,
}: {
  field: F;
  label: string;
  hint?: string;
  error?: string;
  onTouch: (f: F) => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div data-field={field} className={cn("space-y-1.5", className)} onBlur={() => onTouch(field)}>
      <Label htmlFor={`cf-${field}`} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
      {error ? (
        <p id={`cf-${field}-msg`} role="alert" className="flex items-start gap-1 text-[11px] text-destructive">
          <CircleAlert className="mt-px size-3 shrink-0" aria-hidden />
          {error}
        </p>
      ) : (
        hint && (
          <p id={`cf-${field}-msg`} className="text-[11px] text-muted-foreground">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

/** Problem under a group of choice chips (shown straight away). */
export function GroupError({ field, message }: { field: string; message?: string }) {
  return message ? (
    <p data-field={field} role="alert" className="flex items-start gap-1 text-[11px] text-destructive">
      <CircleAlert className="mt-px size-3 shrink-0" aria-hidden />
      {message}
    </p>
  ) : null;
}

export const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

export function CouponModal({
  open,
  coupon,
  preset,
  presetEmail,
  plans,
  planNames,
  existingCodes,
  onClose,
  onSave,
}: {
  open: boolean;
  coupon: Coupon | null;
  preset?: "free_for_one";
  presetEmail?: string;
  plans: { id: string; name: string }[];
  planNames: Record<string, string>;
  existingCodes: string[];
  onClose: () => void;
  /** Saves on the server; returns the problem to show, or null when saved. */
  onSave: (c: CouponDraft) => Promise<string | null>;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        {open && <ModalBody key={coupon?.id ?? preset ?? "new"} coupon={coupon} preset={preset} presetEmail={presetEmail} plans={plans} planNames={planNames} existingCodes={existingCodes} onClose={onClose} onSave={onSave} />}
      </DialogContent>
    </Dialog>
  );
}

function ModalBody({
  coupon,
  preset,
  presetEmail,
  plans,
  planNames,
  existingCodes,
  onClose,
  onSave,
}: {
  coupon: Coupon | null;
  preset?: "free_for_one";
  presetEmail?: string;
  plans: { id: string; name: string }[];
  planNames: Record<string, string>;
  existingCodes: string[];
  onClose: () => void;
  /** Saves on the server; returns the problem to show, or null when saved. */
  onSave: (c: CouponDraft) => Promise<string | null>;
}) {
  const [d, setD] = useState<Draft>(() => draftOf(coupon, preset, presetEmail));
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState("");
  const [touched, setTouched] = useState<Set<CouponField>>(() => new Set());
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((cur) => ({ ...cur, [k]: v }));
  const touch = (f: CouponField) => setTouched((cur) => (cur.has(f) ? cur : new Set(cur).add(f)));
  const c = couponOf(d);
  const used = (coupon?.uses ?? 0) > 0;
  const errors = couponErrors(c, { existingCodes, usesSoFar: coupon?.uses ?? 0, saved: coupon ? { startsAt: coupon.startsAt, endsAt: coupon.endsAt } : undefined });
  // The date pickers start at today (a running code keeps its own earlier start).
  const today = ymd(new Date());
  const savedStart = coupon?.startsAt ? ymd(new Date(coupon.startsAt)) : null;
  // A field's problem shows once you've left it, or after Save; choice chips show at once.
  const err = (f: CouponField) => ((tried || touched.has(f)) && errors[f]) || undefined;
  const count = Object.keys(errors).length;
  const free = d.kind === "free_interview";
  const plansOn = !free && d.targets.includes("plans");

  const save = async () => {
    setTried(true);
    setServerError("");
    const first = FIELD_ORDER.find((f) => errors[f]);
    if (first) {
      const el = document.querySelector<HTMLElement>(`[data-field="${first}"]`);
      el?.scrollIntoView({ block: "center" });
      el?.querySelector<HTMLElement>("input, textarea, button")?.focus({ preventScroll: true });
      return;
    }
    setSaving(true);
    const problem = await onSave({ ...c, id: coupon?.id ?? null }).catch(() => "Couldn't save the code. Check your connection and try again.");
    setSaving(false);
    if (problem) setServerError(problem);
  };

  const inputProps = (field: CouponField) => ({ id: `cf-${field}`, "aria-invalid": err(field) ? true : undefined, "aria-describedby": `cf-${field}-msg` });
  return (
    <>
      <DialogHeader>
        <DialogTitle>{coupon ? `Edit ${coupon.code}` : preset ? "Free interview for one person" : "New code"}</DialogTitle>
      </DialogHeader>

      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldBox field="code" error={err("code")} onTouch={touch} label="Code" hint={used ? "Can't be changed after the code has been used." : "3 to 30 letters, digits or hyphens. Not case-sensitive."}>
            <div className="flex gap-2">
              <Input
                {...inputProps("code")}
                value={d.code}
                disabled={used}
                onChange={(e) => set("code", e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
                maxLength={COUPON_LIMITS.codeMax}
                autoComplete="off"
                spellCheck={false}
                className="font-mono"
                placeholder="e.g. LAUNCH20"
              />
              {!used && (
                <Button type="button" variant="outline" className="h-9 shrink-0" onClick={() => set("code", randomCode())} aria-label="Make a random code">
                  <Shuffle className="size-4" />
                </Button>
              )}
            </div>
          </FieldBox>
          <FieldBox field="note" error={err("note")} onTouch={touch} label="Note (only admins see it)" hint={d.note.length > COUPON_LIMITS.noteMax - 40 ? `${d.note.length} of ${COUPON_LIMITS.noteMax}` : undefined}>
            <Input {...inputProps("note")} value={d.note} onChange={(e) => set("note", e.target.value)} maxLength={COUPON_LIMITS.noteMax} placeholder="e.g. ticket, campaign or partner" />
          </FieldBox>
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
              <FieldBox field="percent" error={err("percent")} onTouch={touch} label="Percentage off" hint={`A whole number, 1 to ${COUPON_LIMITS.percentMax}.`}>
                <Input {...inputProps("percent")} inputMode="numeric" disabled={used} value={d.percent} onChange={(e) => set("percent", digits(e.target.value).slice(0, 2))} placeholder="e.g. 20" />
              </FieldBox>
              <FieldBox field="cap" error={err("cap")} onTouch={touch} label="Most it takes off, ₹" hint="Empty for no cap.">
                <Input {...inputProps("cap")} inputMode="decimal" disabled={used} value={d.cap} onChange={(e) => set("cap", money(e.target.value))} placeholder="e.g. 200" />
              </FieldBox>
            </div>
          )}
          {d.kind === "amount" && (
            <FieldBox field="amount" error={err("amount")} onTouch={touch} label="Amount off, ₹" hint="Taken off the price shown." className="sm:max-w-[50%]">
              <Input {...inputProps("amount")} inputMode="decimal" disabled={used} value={d.amount} onChange={(e) => set("amount", money(e.target.value))} placeholder="e.g. 100" />
            </FieldBox>
          )}
          {free && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">Level</p>
                <Chips label="Level" disabled={used} options={DIFFICULTIES.map((x) => ({ id: x, label: x }))} value={[d.difficulty]} onToggle={(x) => set("difficulty", x)} />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">Length</p>
                <Chips label="Length" disabled={used} options={AI_DURATIONS.map((x) => ({ id: x as number, label: `${x} min` }))} value={[d.durationMin]} onToggle={(x) => set("durationMin", x)} />
              </div>
            </div>
          )}
        </section>

        {!free && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Works on</h3>
            <Chips label="Works on" invalid={!!errors.targets} options={(Object.keys(TARGET_LABELS) as CouponTarget[]).map((t) => ({ id: t, label: TARGET_LABELS[t] }))} value={d.targets} onToggle={(t) => set("targets", toggle(d.targets, t))} />
            <GroupError field="targets" message={errors.targets} />
            {plansOn && (
              <div className="space-y-3 rounded-xl border border-border p-3">
                {plans.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs text-muted-foreground">Plans</p>
                    <Chips label="Plans" options={plans.map((p) => ({ id: p.id, label: p.name }))} value={d.planIds} onToggle={(id) => set("planIds", toggle(d.planIds, id))} />
                    <p className="text-[11px] text-muted-foreground">None picked means any paid plan.</p>
                  </div>
                )}
                <div className="space-y-1.5">
                  <p className="text-xs text-muted-foreground">Billing</p>
                  <Chips
                    label="Billing"
                    invalid={!!errors.billing}
                    options={[
                      { id: "monthly" as BillingPeriod, label: "Monthly" },
                      { id: "yearly" as BillingPeriod, label: "Yearly" },
                    ]}
                    value={d.billing}
                    onToggle={(b) => set("billing", toggle(d.billing, b))}
                  />
                  <GroupError field="billing" message={errors.billing} />
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs text-muted-foreground">Payments</p>
                  <Chips label="Payments" invalid={!!errors.paymentTypes} options={(Object.keys(PAYMENT_TYPE_LABELS) as PlanPaymentType[]).map((p) => ({ id: p, label: PAYMENT_TYPE_LABELS[p] }))} value={d.paymentTypes} onToggle={(p) => set("paymentTypes", toggle(d.paymentTypes, p))} />
                  <GroupError field="paymentTypes" message={errors.paymentTypes} />
                </div>
                <div className="space-y-1">
                  <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-0">
                    <input type="checkbox" className="size-4 accent-primary" checked={d.firstPaymentOnly} onChange={(e) => set("firstPaymentOnly", e.target.checked)} />
                    First plan payment only
                    <InfoTip label="About first payment">Works only if the person has never paid for a plan before.</InfoTip>
                  </label>
                  <GroupError field="firstPaymentOnly" message={errors.firstPaymentOnly} />
                </div>
              </div>
            )}
          </section>
        )}

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Who can use it</h3>
          <Chips label="Who" options={(Object.keys(AUDIENCE_LABELS) as Audience[]).map((a) => ({ id: a, label: AUDIENCE_LABELS[a] }))} value={[d.audience]} onToggle={(a) => set("audience", a)} />
          {d.audience === "new_users" && <p className="text-xs text-muted-foreground">People who have never paid for anything.</p>}
          {d.audience === "emails" && (
            <FieldBox field="emails" error={err("emails")} onTouch={touch} label="Emails" hint={`One per line, or separated by commas. Up to ${COUPON_LIMITS.emailsMax}. They must sign in with these emails.`}>
              <textarea
                {...inputProps("emails")}
                value={d.emails}
                onChange={(e) => set("emails", e.target.value)}
                rows={3}
                spellCheck={false}
                className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm"
                placeholder="name@example.com"
              />
            </FieldBox>
          )}
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Limits</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <FieldBox field="totalLimit" error={err("totalLimit")} onTouch={touch} label="Total uses" hint={used ? `Used ${coupon?.uses} times so far. Empty for no limit.` : "Empty for no limit."}>
              <Input {...inputProps("totalLimit")} inputMode="numeric" value={d.totalLimit} onChange={(e) => set("totalLimit", digits(e.target.value))} />
            </FieldBox>
            <FieldBox field="perPersonLimit" error={err("perPersonLimit")} onTouch={touch} label="Uses per person" hint="Empty for no limit.">
              <Input {...inputProps("perPersonLimit")} inputMode="numeric" value={d.perPersonLimit} onChange={(e) => set("perPersonLimit", digits(e.target.value))} />
            </FieldBox>
            {!free && (
              <FieldBox field="minOrder" error={err("minOrder")} onTouch={touch} label="Minimum order, ₹" hint="Empty for none.">
                <Input {...inputProps("minOrder")} inputMode="decimal" value={d.minOrder} onChange={(e) => set("minOrder", money(e.target.value))} />
              </FieldBox>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldBox field="starts" error={err("starts")} onTouch={touch} label="Starts" hint="Empty starts right away.">
              <Input {...inputProps("starts")} type="date" min={savedStart && savedStart < today ? savedStart : today} value={d.starts} onChange={(e) => set("starts", e.target.value)} />
            </FieldBox>
            <FieldBox field="ends" error={err("ends")} onTouch={touch} label="Ends" hint="Ends at the end of this day. Empty never ends.">
              <Input {...inputProps("ends")} type="date" min={d.starts && d.starts > today ? d.starts : today} value={d.ends} onChange={(e) => set("ends", e.target.value)} />
            </FieldBox>
          </div>
        </section>

        <div className="rounded-xl bg-primary/5 px-3 py-2.5 text-sm">
          <span className="font-mono font-semibold">{c.code || "CODE"}</span>: {describeCoupon({ ...c, paused: false }, planNames)}
        </div>
        <LossNote terms={termsOfCode(c)} />
      </div>

      <DialogFooter className="items-center">
        {tried && count > 0 ? (
          <p role="alert" className="mr-auto text-xs text-destructive">
            Fix {count === 1 ? "the field" : `the ${count} fields`} marked in red.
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
          {coupon ? "Save changes" : "Create code"}
        </Button>
      </DialogFooter>
    </>
  );
}
