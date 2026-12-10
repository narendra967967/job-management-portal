"use client";

// Settings → Referrals (docs/referrals/spec.md F30): the influencer master
// settings. The default hold for new partners (each partner can have their own,
// on their profile) and how long a private link works. Build step 1: sample.

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { Field } from "@/components/admin/settings/form-bits";
import { REFERRAL_LIMITS } from "@/lib/referrals/model";
import { SAMPLE_REFERRAL_CONFIG } from "@/lib/referrals/sample";

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 3);

export function ReferralsCard() {
  const [hold, setHold] = useState(String(SAMPLE_REFERRAL_CONFIG.defaultHoldDays));
  const [linkDays, setLinkDays] = useState(String(SAMPLE_REFERRAL_CONFIG.linkLifetimeDays));
  const holdN = Number(hold);
  const linkN = Number(linkDays);
  const holdErr = hold === "" || holdN < REFERRAL_LIMITS.holdMin || holdN > REFERRAL_LIMITS.holdMax ? `Use ${REFERRAL_LIMITS.holdMin} to ${REFERRAL_LIMITS.holdMax} days.` : "";
  const linkErr = linkDays === "" || linkN < REFERRAL_LIMITS.linkDaysMin || linkN > REFERRAL_LIMITS.linkDaysMax ? `Use ${REFERRAL_LIMITS.linkDaysMin} to ${REFERRAL_LIMITS.linkDaysMax} days.` : "";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Referrals</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Default hold for new partners, days" hint="Commission stays Pending this long, then becomes Available. Change it per partner on their profile.">
            <Input inputMode="numeric" value={hold} onChange={(e) => setHold(digits(e.target.value))} aria-invalid={holdErr ? true : undefined} />
          </Field>
          <Field label="Private link works for, days" hint="Counted from when it's made or reissued.">
            <Input inputMode="numeric" value={linkDays} onChange={(e) => setLinkDays(digits(e.target.value))} aria-invalid={linkErr ? true : undefined} />
          </Field>
        </div>
        {(holdErr || linkErr) && (
          <p role="alert" className="text-xs text-destructive">
            {holdErr || linkErr}
          </p>
        )}
        <Button disabled={!!holdErr || !!linkErr} onClick={() => toast.info("Sample screen", "Nothing is saved until the backend step.")}>
          Save
        </Button>
      </CardContent>
    </Card>
  );
}
