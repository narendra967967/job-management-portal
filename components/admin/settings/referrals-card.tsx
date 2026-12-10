"use client";

// Settings → Referrals (docs/referrals/spec.md F30): the influencer master
// settings. The default hold for new partners (each partner can have their own,
// on their profile) and how long a private link works.

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { Field } from "@/components/admin/settings/form-bits";
import { REFERRAL_LIMITS } from "@/lib/referrals/model";
import { getReferralConfigAction, saveReferralConfigAction } from "@/actions/admin-referrals";

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 3);

export function ReferralsCard() {
  const [hold, setHold] = useState("");
  const [linkDays, setLinkDays] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    getReferralConfigAction().then((c) => {
      setHold(String(c.defaultHoldDays));
      setLinkDays(String(c.linkLifetimeDays));
      setLoaded(true);
    });
  }, []);
  const holdN = Number(hold);
  const linkN = Number(linkDays);
  const holdErr = hold === "" || holdN < REFERRAL_LIMITS.holdMin || holdN > REFERRAL_LIMITS.holdMax ? `Use ${REFERRAL_LIMITS.holdMin} to ${REFERRAL_LIMITS.holdMax} days.` : "";
  const linkErr = linkDays === "" || linkN < REFERRAL_LIMITS.linkDaysMin || linkN > REFERRAL_LIMITS.linkDaysMax ? `Use ${REFERRAL_LIMITS.linkDaysMin} to ${REFERRAL_LIMITS.linkDaysMax} days.` : "";
  const save = async () => {
    setSaving(true);
    const r = await saveReferralConfigAction({ defaultHoldDays: holdN, linkLifetimeDays: linkN });
    setSaving(false);
    if (r.ok) toast.success("Referral settings saved");
    else toast.error("Not saved", r.error);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Referrals</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Default hold for new partners, days" hint="Commission stays Pending this long, then becomes Available. Change it per partner on their profile.">
            <Input inputMode="numeric" disabled={!loaded} value={hold} onChange={(e) => setHold(digits(e.target.value))} aria-invalid={loaded && holdErr ? true : undefined} />
          </Field>
          <Field label="Private link works for, days" hint="Counted from when it's made.">
            <Input inputMode="numeric" disabled={!loaded} value={linkDays} onChange={(e) => setLinkDays(digits(e.target.value))} aria-invalid={loaded && linkErr ? true : undefined} />
          </Field>
        </div>
        {loaded && (holdErr || linkErr) && (
          <p role="alert" className="text-xs text-destructive">
            {holdErr || linkErr}
          </p>
        )}
        <Button disabled={!loaded || !!holdErr || !!linkErr || saving} onClick={() => void save()}>
          {saving && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
          Save
        </Button>
      </CardContent>
    </Card>
  );
}
