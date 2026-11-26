"use client";

// Admin → Settings → AI credits: what each AI feature costs a user in credits,
// and the spending cap shared by Free-plan users (docs/central-ai/spec.md D10,
// D12). Phase 1: mock data; saving is wired in phase 4.

import { useState } from "react";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { InfoTip } from "@/components/ui/info-tip";
import { Field, SaveRow, SubHead } from "@/components/admin/settings/form-bits";
import { AI_FEATURES, AI_SECTION_LABELS, type AiFeature } from "@/lib/ai-usage-model";
import { CREDIT_WEIGHT_MAX, DEFAULT_CREDIT_WEIGHTS, type AiCreditsSettings } from "@/lib/central-ai-model";
import { cn } from "@/lib/utils";

const CREDIT_FEATURES = Object.keys(DEFAULT_CREDIT_WEIGHTS) as AiFeature[];
const rupees = (r: number) => `₹${r.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function SpendMeter({ label, spent, cap }: { label: string; spent: number; cap: number }) {
  const pct = cap > 0 ? Math.min(100, Math.round((spent / cap) * 100)) : 100;
  const full = spent >= cap;
  return (
    <div className="rounded-xl border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-medium tabular-nums">
        {rupees(spent)} <span className="font-normal text-muted-foreground">of {rupees(cap)}</span>
      </p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={spent} aria-valuemin={0} aria-valuemax={cap} aria-label={label}>
        <div className={cn("h-full rounded-full", full ? "bg-destructive" : pct >= 80 ? "bg-status-shortlisted-foreground" : "bg-primary")} style={{ width: `${pct}%` }} />
      </div>
      {full && <p className="mt-1.5 text-[11px] text-destructive">AI is paused for Free-plan users.</p>}
    </div>
  );
}

export function AiCreditsCard({ initial }: { initial: AiCreditsSettings }) {
  const [weights, setWeights] = useState<Record<string, string>>(() =>
    Object.fromEntries(CREDIT_FEATURES.map((f) => [f, String(initial.weights[f] ?? DEFAULT_CREDIT_WEIGHTS[f] ?? 1)])),
  );
  const [perDay, setPerDay] = useState(String(initial.freeCap.perDayRupees));
  const [perMonth, setPerMonth] = useState(String(initial.freeCap.perMonthRupees));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  const badWeight = (v: string) => !/^\d+$/.test(v.trim()) || Number(v) < 0 || Number(v) > CREDIT_WEIGHT_MAX;
  const badRupees = (v: string) => v.trim() === "" || !Number.isFinite(Number(v)) || Number(v) < 0 || Number(v) > 1_000_000;

  async function save() {
    const bad = CREDIT_FEATURES.find((f) => badWeight(weights[f]));
    if (bad) return setError(`${AI_FEATURES[bad].label}: enter a whole number from 0 to ${CREDIT_WEIGHT_MAX}.`);
    if (badRupees(perDay) || badRupees(perMonth)) return setError("Enter the Free plan caps in rupees.");
    if (Number(perDay) > Number(perMonth)) return setError("The daily cap can't be more than the monthly cap.");
    setError("");
    setBusy(true);
    await new Promise((r) => setTimeout(r, 500));
    setBusy(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
    toast.info("Preview", "Saving is wired with the credit limits (phase 4).");
  }

  return (
    <section className="rounded-2xl border bg-card p-4 md:p-5">
      <h2 className="flex items-center gap-1.5 text-sm font-medium">
        AI credits
        <InfoTip label="About AI credits">
          Each plan has a number of AI credits a month, set in Plans; they reset on the 1st. Every AI feature a user runs costs the
          credits below, so heavier work costs more. Admin AI and mock interviews don&apos;t use credits. A feature set to 0 is free.
        </InfoTip>
      </h2>

      <SubHead>Credits per use</SubHead>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Feature</th>
              <th className="hidden px-3 py-2 font-medium sm:table-cell">Section</th>
              <th className="w-28 px-3 py-2 text-right font-medium">Credits</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {CREDIT_FEATURES.map((f) => (
              <tr key={f}>
                <td className="px-3 py-1.5">{AI_FEATURES[f].label}</td>
                <td className="hidden px-3 py-1.5 text-muted-foreground sm:table-cell">{AI_SECTION_LABELS[AI_FEATURES[f].section]}</td>
                <td className="px-3 py-1.5">
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={CREDIT_WEIGHT_MAX}
                    step={1}
                    value={weights[f]}
                    onChange={(e) => setWeights((w) => ({ ...w, [f]: e.target.value }))}
                    aria-label={`Credits for ${AI_FEATURES[f].label}`}
                    aria-invalid={badWeight(weights[f])}
                    className="ml-auto h-11 w-20 text-right tabular-nums sm:h-8"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <SubHead>Free plan spending cap</SubHead>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Per day (₹)" hint="Shared by all Free-plan users; resets at midnight IST">
          <Input type="number" inputMode="decimal" min={0} step="1" value={perDay} onChange={(e) => setPerDay(e.target.value)} aria-invalid={badRupees(perDay)} className="h-11 sm:h-8" />
        </Field>
        <Field label="Per month (₹)" hint="Resets on the 1st. Whichever cap is reached first pauses AI">
          <Input type="number" inputMode="decimal" min={0} step="1" value={perMonth} onChange={(e) => setPerMonth(e.target.value)} aria-invalid={badRupees(perMonth)} className="h-11 sm:h-8" />
        </Field>
        <SpendMeter label="Free plan AI today" spent={initial.freeSpent.today} cap={Number(perDay) || 0} />
        <SpendMeter label="Free plan AI this month" spent={initial.freeSpent.month} cap={Number(perMonth) || 0} />
      </div>

      <SaveRow busy={busy} saved={saved} error={error} onSave={save} />
    </section>
  );
}
