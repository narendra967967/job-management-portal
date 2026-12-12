"use client";

// Settings → Referrals: the influencer master settings (docs/referrals/spec.md
// F30) and the master values over every referral code and partner
// (docs/settings-coupons-referrals.md, R1–R10). Each partner's own hold stays
// on their profile.

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { Field, SubHead, Toggle } from "@/components/admin/settings/form-bits";
import { CODE_TARGETS, NumberField } from "@/components/admin/settings/coupons-card";
import { REFERRAL_CONFIG_RANGES as R, REFERRAL_LIMITS as L, type ReferralConfig, type Target } from "@/lib/referrals/model";
import { getReferralConfigAction, saveReferralConfigAction } from "@/actions/admin-referrals";

interface Draft {
  programEnabled: boolean;
  targets: Target[];
  maxCommission: string;
  minPayoutRupees: string;
  defaultHoldDays: string;
  signInEnabled: boolean;
  linksEnabled: boolean;
  linkLifetimeDays: string;
  inviteHours: string;
  statementsEnabled: boolean;
  statementDay: string;
}

const toDraft = (c: ReferralConfig): Draft => ({
  programEnabled: c.programEnabled,
  targets: c.targets,
  maxCommission: String(c.maxCommissionPercent),
  minPayoutRupees: c.minPayoutPaise ? String(Math.round(c.minPayoutPaise / 100)) : "",
  defaultHoldDays: String(c.defaultHoldDays),
  signInEnabled: c.signInEnabled,
  linksEnabled: c.linksEnabled,
  linkLifetimeDays: String(c.linkLifetimeDays),
  inviteHours: String(c.inviteHours),
  statementsEnabled: c.statementsEnabled,
  statementDay: String(c.statementDay),
});

const between = (v: string, lo: number, hi: number, unit: string) => (v === "" || Number(v) < lo || Number(v) > hi ? `Use ${lo} to ${hi.toLocaleString("en-IN")} ${unit}.` : "");

export function ReferralsCard() {
  const [d, setD] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    getReferralConfigAction().then((c) => setD(toDraft(c)));
  }, []);
  const set = (patch: Partial<Draft>) => setD((x) => (x ? { ...x, ...patch } : x));

  const err = d
    ? {
        maxCommission: !/^\d{1,2}(\.\d)?$/.test(d.maxCommission) || Number(d.maxCommission) > L.commissionMax ? `Use 0 to ${L.commissionMax}, up to one decimal.` : "",
        minPayout: d.minPayoutRupees === "" ? "" : between(d.minPayoutRupees, 0, R.minPayoutPaise[1] / 100, "rupees, or leave it empty"),
        hold: between(d.defaultHoldDays, L.holdMin, L.holdMax, "days"),
        linkDays: between(d.linkLifetimeDays, L.linkDaysMin, L.linkDaysMax, "days"),
        invite: between(d.inviteHours, R.inviteHours[0], R.inviteHours[1], "hours"),
        day: between(d.statementDay, R.statementDay[0], R.statementDay[1], ""),
      }
    : null;
  const invalid = !err || Object.values(err).some(Boolean);

  const save = async () => {
    if (!d || invalid) return;
    setSaving(true);
    const r = await saveReferralConfigAction({
      programEnabled: d.programEnabled,
      targets: d.targets,
      maxCommissionPercent: Number(d.maxCommission),
      minPayoutPaise: d.minPayoutRupees === "" ? 0 : Number(d.minPayoutRupees) * 100,
      defaultHoldDays: Number(d.defaultHoldDays),
      signInEnabled: d.signInEnabled,
      linksEnabled: d.linksEnabled,
      linkLifetimeDays: Number(d.linkLifetimeDays),
      inviteHours: Number(d.inviteHours),
      statementsEnabled: d.statementsEnabled,
      statementDay: Number(d.statementDay),
    });
    setSaving(false);
    if (r.ok) toast.success("Referral settings saved");
    else toast.error("Not saved", r.error);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Referrals</CardTitle>
      </CardHeader>
      <CardContent>
        {!d || !err ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none" aria-label="Loading" />
        ) : (
          <div className="space-y-4">
            <Toggle checked={d.programEnabled} onChange={(v) => set({ programEnabled: v })} label="Referral program" hint="Off: every referral code is refused at checkout, so no new commission. Partners can still see what they've earned." />
            <fieldset className="space-y-2" disabled={!d.programEnabled}>
              <legend className="mb-1 text-xs text-muted-foreground">Referral codes work on</legend>
              {CODE_TARGETS.map((t) => (
                <Toggle key={t.id} checked={d.targets.includes(t.id)} onChange={(v) => set({ targets: v ? [...d.targets, t.id] : d.targets.filter((x) => x !== t.id) })} label={t.label} />
              ))}
            </fieldset>

            <SubHead>Commission and payouts</SubHead>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Highest commission, %" hint={err.maxCommission ? undefined : "A code set higher pays this at most."}>
                <Input inputMode="decimal" value={d.maxCommission} onChange={(e) => set({ maxCommission: e.target.value.replace(/[^\d.]/g, "").slice(0, 4) })} aria-invalid={err.maxCommission ? true : undefined} />
                {err.maxCommission && <span className="block text-[11px] text-destructive">{err.maxCommission}</span>}
              </Field>
              <NumberField label="Smallest payout, ₹" hint="Leave empty for no minimum." value={d.minPayoutRupees} onChange={(v) => set({ minPayoutRupees: v })} error={err.minPayout} disabled={false} max={6} />
              <NumberField label="Default hold for new partners, days" hint="Change it per partner on their profile." value={d.defaultHoldDays} onChange={(v) => set({ defaultHoldDays: v })} error={err.hold} disabled={false} max={2} />
            </div>

            <SubHead>Partner access</SubHead>
            <Toggle checked={d.signInEnabled} onChange={(v) => set({ signInEnabled: v })} label="Partner sign-in" hint="Off: nobody can sign in at /influencer, and invites can't be sent." />
            <Toggle checked={d.linksEnabled} onChange={(v) => set({ linksEnabled: v })} label="Private links" hint="Off: every partner's private link stops working until you turn this back on." />
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField label="Private link works for, days" hint="Counted from when it's made." value={d.linkLifetimeDays} onChange={(v) => set({ linkLifetimeDays: v })} error={err.linkDays} disabled={!d.linksEnabled} max={3} />
              <NumberField label="Invite email works for, hours" value={d.inviteHours} onChange={(v) => set({ inviteHours: v })} error={err.invite} disabled={!d.signInEnabled} max={3} />
            </div>

            <SubHead>Monthly statement</SubHead>
            <Toggle checked={d.statementsEnabled} onChange={(v) => set({ statementsEnabled: v })} label="Email partners a monthly statement" hint="Only to partners who earned something the month before." />
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField label="Send it on day of the month" hint="1 to 28." value={d.statementDay} onChange={(v) => set({ statementDay: v })} error={err.day ? "Use 1 to 28." : ""} disabled={!d.statementsEnabled} max={2} />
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
