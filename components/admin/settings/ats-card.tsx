"use client";

// Settings → ATS reports: how long resumes left on the public ATS page are kept.
// How many reports people get is set on each plan (Plans & pricing).

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { selectCls } from "@/components/admin/settings/form-bits";
import { getAtsConfigAction, saveAtsConfigAction } from "@/actions/admin-ats";
import { ATS_CONFIG_RANGES, durationText, splitMinutes, TIME_UNITS, type AtsConfig, type TimeUnit } from "@/lib/ats-reports/config-model";

type Part = { value: string; unit: TimeUnit };
type Draft = Record<keyof AtsConfig, Part>;

const FIELDS: { key: keyof AtsConfig; label: string; hint: string }[] = [
  { key: "holdMinutes", label: "Delete a resume and job description nobody signed up for after", hint: "Counted from the upload. The public page tells visitors this time." },
  { key: "confirmMinutes", label: "Signed up, but the email isn't confirmed: delete after", hint: "Counted from the sign-up. Once they confirm and sign in, the report runs and belongs to their account." },
];

const part = (m: number): Part => {
  const { value, unit } = splitMinutes(m);
  return { value: String(value), unit };
};
const minutes = (p: Part) => Number(p.value) * TIME_UNITS[p.unit];
const problem = (key: keyof AtsConfig, p: Part) => {
  const [lo, hi] = ATS_CONFIG_RANGES[key];
  const m = minutes(p);
  return p.value === "" || !Number.isInteger(m) || m < lo || m > hi ? `Use ${durationText(lo)} to ${durationText(hi)}.` : "";
};

export function AtsCard() {
  const [d, setD] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    void getAtsConfigAction().then((c) => setD({ holdMinutes: part(c.holdMinutes), confirmMinutes: part(c.confirmMinutes) }));
  }, []);
  const invalid = !d || FIELDS.some((f) => problem(f.key, d[f.key]));

  async function save() {
    if (!d || invalid) return;
    setSaving(true);
    const r = await saveAtsConfigAction({ holdMinutes: minutes(d.holdMinutes), confirmMinutes: minutes(d.confirmMinutes) }).catch(() => null);
    setSaving(false);
    if (r?.ok) toast.success("ATS report settings saved");
    else toast.error("Not saved", r?.error ?? "Something went wrong. Try again.");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>ATS reports</CardTitle>
      </CardHeader>
      <CardContent>
        {!d ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none" aria-label="Loading" />
        ) : (
          <div className="space-y-5">
            {FIELDS.map(({ key, label, hint }) => {
              const err = problem(key, d[key]);
              const set = (patch: Partial<Part>) => setD((x) => (x ? { ...x, [key]: { ...x[key], ...patch } } : x));
              return (
                <fieldset key={key} className="space-y-1.5">
                  <legend className="mb-1.5 text-sm font-medium">{label}</legend>
                  <div className="flex gap-2">
                    <Input inputMode="numeric" value={d[key].value} onChange={(e) => set({ value: e.target.value.replace(/\D/g, "").slice(0, 5) })} aria-label={`${label}: number`} aria-invalid={err ? true : undefined} className="h-11 w-24 sm:h-8" />
                    <select value={d[key].unit} onChange={(e) => set({ unit: e.target.value as TimeUnit })} aria-label={`${label}: unit`} className={`${selectCls} h-11 max-w-36 sm:h-8`}>
                      {(Object.keys(TIME_UNITS) as TimeUnit[]).map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className={`text-[11px] ${err ? "text-destructive" : "text-muted-foreground"}`}>{err || hint}</p>
                </fieldset>
              );
            })}
            <Button onClick={save} disabled={saving || invalid}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
