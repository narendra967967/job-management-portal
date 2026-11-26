"use client";

// Admin → Settings → AI allowance: the token cap shared by Free-plan users, on
// top of each plan's AI tokens per month (set in Plans). Tokens are input and
// output together (docs/central-ai/spec.md D10, D12). Phase 1: mock data;
// saving is wired in phase 4.

import { useState } from "react";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { InfoTip } from "@/components/ui/info-tip";
import { Field, SaveRow, SubHead } from "@/components/admin/settings/form-bits";
import { AI_TOKENS_MAX, formatTokens, type AiAllowanceSettings } from "@/lib/central-ai-model";
import { MOCK_COST_PER_MTOK } from "@/lib/admin/central-ai-mock";
import { cn } from "@/lib/utils";

const rupees = (r: number) => `₹${r.toLocaleString("en-IN", { maximumFractionDigits: r < 100 ? 2 : 0 })}`;

function UseMeter({ label, used, cap }: { label: string; used: number; cap: number }) {
  const pct = cap > 0 ? Math.min(100, Math.round((used / cap) * 100)) : 100;
  const full = used >= cap;
  return (
    <div className="rounded-xl border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-medium tabular-nums">
        {formatTokens(used)} <span className="font-normal text-muted-foreground">of {formatTokens(cap)}</span>
      </p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={used} aria-valuemin={0} aria-valuemax={cap} aria-label={label}>
        <div className={cn("h-full rounded-full", full ? "bg-destructive" : pct >= 80 ? "bg-status-shortlisted-foreground" : "bg-primary")} style={{ width: `${pct}%` }} />
      </div>
      {full && <p className="mt-1.5 text-[11px] text-destructive">AI is paused for Free-plan users.</p>}
    </div>
  );
}

function TokensField({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (v: string) => void }) {
  const n = Number(value);
  const ok = value.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= AI_TOKENS_MAX;
  return (
    <Field label={label} hint={ok ? `${formatTokens(n)} tokens, about ${rupees((n / 1_000_000) * MOCK_COST_PER_MTOK)} of AI. ${hint}` : hint}>
      <Input type="number" inputMode="numeric" min={0} step={1000} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!ok} className="h-11 tabular-nums sm:h-8" />
    </Field>
  );
}

export function AiAllowanceCard({ initial }: { initial: AiAllowanceSettings }) {
  const [perDay, setPerDay] = useState(String(initial.freeCap.perDay));
  const [perMonth, setPerMonth] = useState(String(initial.freeCap.perMonth));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    const bad = (v: string) => v.trim() === "" || !Number.isInteger(Number(v)) || Number(v) < 0 || Number(v) > AI_TOKENS_MAX;
    if (bad(perDay) || bad(perMonth)) return setError("Enter the Free plan caps as whole numbers of tokens.");
    if (Number(perDay) > Number(perMonth)) return setError("The daily cap can't be more than the monthly cap.");
    setError("");
    setBusy(true);
    await new Promise((r) => setTimeout(r, 500));
    setBusy(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
    toast.info("Preview", "Saving is wired with the token limits (phase 4).");
  }

  return (
    <section className="rounded-2xl border bg-card p-4 md:p-5">
      <h2 className="flex items-center gap-1.5 text-sm font-medium">
        AI allowance
        <InfoTip label="About the AI allowance">
          Each plan has AI tokens per month, set in Plans, counting input and output together; they reset on the 1st. When a user
          uses them up, their AI features stop until then. Admin AI and mock interviews don&apos;t count. Free-plan users also share
          the caps below. Rupee figures are estimates at the recent cost per million tokens ({rupees(MOCK_COST_PER_MTOK)}).
        </InfoTip>
      </h2>

      <SubHead>Free plan cap</SubHead>
      <div className="grid gap-3 sm:grid-cols-2">
        <TokensField label="Tokens per day" hint="Shared by all Free-plan users; resets at midnight IST." value={perDay} onChange={setPerDay} />
        <TokensField label="Tokens per month" hint="Resets on the 1st. Whichever cap is reached first pauses AI." value={perMonth} onChange={setPerMonth} />
        <UseMeter label="Free plan AI today" used={initial.freeUsed.today} cap={Number(perDay) || 0} />
        <UseMeter label="Free plan AI this month" used={initial.freeUsed.month} cap={Number(perMonth) || 0} />
      </div>

      <SaveRow busy={busy} saved={saved} error={error} onSave={save} />
    </section>
  );
}
