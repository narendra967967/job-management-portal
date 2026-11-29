"use client";

// Settings → AI → Button limits: tries per AI button for Free and paid users
// (lib/ai-action-limits-model.ts). Blank = no limit.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { InfoTip } from "@/components/ui/info-tip";
import { saveAiActionLimitsAction } from "@/actions/admin-ai-keys";
import {
  ACTION_LIMIT_MAX,
  AI_ACTIONS,
  AI_ACTION_KEYS,
  actionPeriodLabel,
  type ActionLimits,
  type AiAction,
  type LimitTier,
} from "@/lib/ai-action-limits-model";
import { cn } from "@/lib/utils";

const TIERS: { key: LimitTier; label: string }[] = [
  { key: "free", label: "Free" },
  { key: "paid", label: "Paid" },
];

type Draft = Record<LimitTier, Record<AiAction, string>>;

const toDraft = (l: ActionLimits): Draft =>
  Object.fromEntries(
    TIERS.map(({ key }) => [key, Object.fromEntries(AI_ACTION_KEYS.map((a) => [a, l[key][a] === null ? "" : String(l[key][a])]))]),
  ) as Draft;

const valid = (v: string) => v.trim() === "" || (/^\d+$/.test(v.trim()) && Number(v) <= ACTION_LIMIT_MAX);

export function AiActionLimitsCard({ initial }: { initial: ActionLimits }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const bad = TIERS.some(({ key }) => AI_ACTION_KEYS.some((a) => !valid(draft[key][a])));

  async function save() {
    setBusy(true);
    setError("");
    setSaved(false);
    const limits = Object.fromEntries(
      TIERS.map(({ key }) => [key, Object.fromEntries(AI_ACTION_KEYS.map((a) => [a, draft[key][a].trim() === "" ? null : Number(draft[key][a])]))]),
    );
    const res = await saveAiActionLimitsAction(limits);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setSaved(true);
    router.refresh();
  }

  return (
    <section className="rounded-2xl border bg-card p-4 md:p-5">
      <h2 className="flex items-center gap-1.5 text-sm font-medium">
        Button limits
        <InfoTip label="About button limits">
          How many times a user can use each AI button, to stop repeated clicking. Free means a free plan; Paid means any
          paid plan. Blank = no limit. Only tries that work are counted. Days start at midnight and weeks on Monday, India
          time. Your plans&apos; AI token limits still apply on top. Admins aren&apos;t limited.
        </InfoTip>
      </h2>
      <div className="mt-3 space-y-1">
        <div className="grid grid-cols-[minmax(0,1fr)_5rem_5rem] items-center gap-2 text-xs font-medium text-muted-foreground">
          <span>Button</span>
          {TIERS.map((t) => (
            <span key={t.key}>{t.label}</span>
          ))}
        </div>
        {AI_ACTION_KEYS.map((a) => (
          <div key={a} className="grid grid-cols-[minmax(0,1fr)_5rem_5rem] items-center gap-2 border-t py-2">
            <div className="min-w-0">
              <p className="text-sm">{AI_ACTIONS[a].label}</p>
              <p className="text-[11px] text-muted-foreground">{actionPeriodLabel(a)}</p>
            </div>
            {TIERS.map(({ key, label }) => (
              <Input
                key={key}
                inputMode="numeric"
                value={draft[key][a]}
                onChange={(e) => {
                  setSaved(false);
                  setDraft((d) => ({ ...d, [key]: { ...d[key], [a]: e.target.value.replace(/[^\d]/g, "") } }));
                }}
                placeholder="∞"
                aria-label={`${AI_ACTIONS[a].label}, ${label}, ${actionPeriodLabel(a)}`}
                aria-invalid={!valid(draft[key][a])}
                className={cn("h-11 tabular-nums sm:h-9", !valid(draft[key][a]) && "border-destructive")}
              />
            ))}
          </div>
        ))}
      </div>
      {bad && <p className="mt-2 text-xs text-destructive">Use whole numbers up to {ACTION_LIMIT_MAX}, or leave a box blank.</p>}
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
      <div className="mt-3 flex items-center gap-3">
        <Button className="min-h-11 sm:min-h-9" onClick={save} disabled={busy || bad}>
          {busy ? "Saving…" : "Save limits"}
        </Button>
        {saved && <span className="text-xs text-status-applied-foreground">Saved</span>}
      </div>
    </section>
  );
}
