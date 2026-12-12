"use client";

// Settings → Coupons & discounts: master values over every code
// (docs/settings-coupons-referrals.md, C1–C9). They win over what a code
// itself allows, existing codes included; checkout applies them on the server.

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { Field, SubHead, Toggle } from "@/components/admin/settings/form-bits";
import { COUPON_CONFIG_RANGES as R, type CouponConfig, type CouponTarget } from "@/lib/coupons/model";
import { getCouponConfigAction, saveCouponConfigAction } from "@/actions/admin-coupons";

export const CODE_TARGETS: { id: CouponTarget; label: string }[] = [
  { id: "plans", label: "Plans" },
  { id: "ai_interviews", label: "Single AI mock interviews" },
  { id: "packages", label: "AI interview packages" },
];

const digits = (v: string, n = 7) => v.replace(/\D/g, "").slice(0, n);
const between = (v: string, [lo, hi]: readonly [number, number], unit: string) =>
  v === "" || Number(v) < lo || Number(v) > hi ? `Use ${lo} to ${hi.toLocaleString("en-IN")} ${unit}.` : "";

export function NumberField({ label, hint, value, onChange, error, disabled, max = 7 }: { label: string; hint?: string; value: string; onChange: (v: string) => void; error: string; disabled: boolean; max?: number }) {
  return (
    <Field label={label} hint={error ? undefined : hint}>
      <Input inputMode="numeric" disabled={disabled} value={value} onChange={(e) => onChange(digits(e.target.value, max))} aria-invalid={error ? true : undefined} />
      {error && <span className="block text-[11px] text-destructive">{error}</span>}
    </Field>
  );
}

interface Draft {
  couponsEnabled: boolean;
  targets: CouponTarget[];
  freeInterviewEnabled: boolean;
  maxPercent: string;
  maxOffRupees: string;
  linksEnabled: boolean;
  linkDays: string;
  holdMinutes: string;
  wrongTriesPerHour: string;
}

const toDraft = (c: CouponConfig): Draft => ({
  couponsEnabled: c.couponsEnabled,
  targets: c.targets,
  freeInterviewEnabled: c.freeInterviewEnabled,
  maxPercent: String(c.maxPercent),
  maxOffRupees: c.maxOffPaise === null ? "" : String(Math.round(c.maxOffPaise / 100)),
  linksEnabled: c.linksEnabled,
  linkDays: String(c.linkDays),
  holdMinutes: String(c.holdMinutes),
  wrongTriesPerHour: String(c.wrongTriesPerHour),
});

export function CouponsCard() {
  const [d, setD] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    getCouponConfigAction().then((c) => setD(toDraft(c)));
  }, []);
  const set = (patch: Partial<Draft>) => setD((x) => (x ? { ...x, ...patch } : x));

  const err = d
    ? {
        maxPercent: between(d.maxPercent, R.maxPercent, "percent"),
        maxOff: d.maxOffRupees === "" ? "" : between(d.maxOffRupees, [R.maxOffPaise[0] / 100, R.maxOffPaise[1] / 100], "rupees, or leave it empty"),
        linkDays: between(d.linkDays, R.linkDays, "days"),
        holdMinutes: between(d.holdMinutes, R.holdMinutes, "minutes"),
        wrongTries: between(d.wrongTriesPerHour, R.wrongTriesPerHour, "tries"),
      }
    : null;
  const invalid = !err || Object.values(err).some(Boolean);

  const save = async () => {
    if (!d || invalid) return;
    setSaving(true);
    const r = await saveCouponConfigAction({
      couponsEnabled: d.couponsEnabled,
      targets: d.targets,
      freeInterviewEnabled: d.freeInterviewEnabled,
      maxPercent: Number(d.maxPercent),
      maxOffPaise: d.maxOffRupees === "" ? null : Number(d.maxOffRupees) * 100,
      linksEnabled: d.linksEnabled,
      linkDays: Number(d.linkDays),
      holdMinutes: Number(d.holdMinutes),
      wrongTriesPerHour: Number(d.wrongTriesPerHour),
    });
    setSaving(false);
    if (r.ok) toast.success("Coupon settings saved");
    else toast.error("Not saved", r.error);
  };

  const off = !d;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Coupons & discounts</CardTitle>
      </CardHeader>
      <CardContent>
        {!d || !err ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none" aria-label="Loading" />
        ) : (
          <div className="space-y-4">
            <Toggle checked={d.couponsEnabled} onChange={(v) => set({ couponsEnabled: v })} label="Coupon codes" hint="Off: every coupon code is refused at checkout, existing ones included. Referral codes follow Settings → Referrals." />
            <fieldset className="space-y-2" disabled={!d.couponsEnabled}>
              <legend className="mb-1 text-xs text-muted-foreground">Coupon codes work on</legend>
              {CODE_TARGETS.map((t) => (
                <Toggle key={t.id} checked={d.targets.includes(t.id)} onChange={(v) => set({ targets: v ? [...d.targets, t.id] : d.targets.filter((x) => x !== t.id) })} label={t.label} />
              ))}
            </fieldset>
            <Toggle checked={d.freeInterviewEnabled} onChange={(v) => set({ freeInterviewEnabled: v })} label="Free AI interview codes" hint="Off: no free interview code can be used." />

            <SubHead>Limits on every code</SubHead>
            <p className="-mt-2 text-[11px] text-muted-foreground">These cover referral codes too. A code set higher is cut down to the limit at checkout.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField label="Largest discount, % of the price" hint="99 means no limit." value={d.maxPercent} onChange={(v) => set({ maxPercent: v })} error={err.maxPercent} disabled={off} max={2} />
              <NumberField label="Largest discount per order, ₹" hint="Leave empty for no limit." value={d.maxOffRupees} onChange={(v) => set({ maxOffRupees: v })} error={err.maxOff} disabled={off} max={6} />
            </div>

            <SubHead>Code links</SubHead>
            <Toggle checked={d.linksEnabled} onChange={(v) => set({ linksEnabled: v })} label="Codes in links (?code=)" hint="Off: links no longer fill in a code. People can still type it." />
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField label="Remember a link's code for, days" hint="On that browser, until the code is used." value={d.linkDays} onChange={(v) => set({ linkDays: v })} error={err.linkDays} disabled={!d.linksEnabled} max={2} />
            </div>

            <SubHead>Checkout</SubHead>
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField label="Hold a code while paying, minutes" hint="Keeps the last use of a limited code from being sold twice." value={d.holdMinutes} onChange={(v) => set({ holdMinutes: v })} error={err.holdMinutes} disabled={off} max={3} />
              <NumberField label="Wrong codes allowed per hour" hint="Per person. Stops guessing." value={d.wrongTriesPerHour} onChange={(v) => set({ wrongTriesPerHour: v })} error={err.wrongTries} disabled={off} max={2} />
            </div>

            <Button disabled={invalid || saving} onClick={() => void save()}>
              {saving && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
              Save
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
