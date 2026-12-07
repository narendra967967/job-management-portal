"use client";

// Admin → Settings → AI: one AI area (App AI or Mock interviews AI) with its
// primary and backup keys, models and a real test for each key
// (docs/central-ai/spec.md D2–D9). Used in Settings → AI and, for Mock
// interviews AI, in Module settings too; both save the same rows.

import { useState } from "react";
import { AlertTriangle, CheckCircle2, KeyRound, Wand2, XCircle } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { toast } from "@/components/admin/ui/toast";
import { InfoTip } from "@/components/ui/info-tip";
import { Field, SaveRow, SubHead, selectCls } from "@/components/admin/settings/form-bits";
import { TokenCount } from "@/components/admin/ui/token-count";
import { saveAiAreaAction, testAiAreaKeyAction } from "@/actions/admin-ai-keys";
import { AI_FEATURES } from "@/lib/ai-usage-model";
import {
  AI_AREA_LABELS,
  AI_MODEL_GROUPS,
  AI_PROVIDER_LABELS,
  AI_SLOT_LABELS,
  keyErrorAdvice,
  MODEL_NAME_RE,
  type AiArea,
  type AiAreaSettings,
  type AiKeySlot,
  type AiKeyTestResult,
  type AiModelGroup,
  type AiSlot,
} from "@/lib/central-ai-model";
import type { AiProvider } from "@/lib/types";
import { cn, formatDateTime } from "@/lib/utils";

const PROVIDERS = Object.entries(AI_PROVIDER_LABELS) as [AiProvider, string][];

const AREA_INFO: Record<AiArea, string> = {
  app: "Runs every AI feature for users (job summaries, fit scores, drafts, salary insight, the résumé check, reading forwarded alerts, Add with AI) and the admin AI tools. Each group of features can use its own model, so cheap work runs on a cheap model.",
  interviews: "Runs AI mock interviews: the question plan, the interviewer and the report. Also editable in Mock interviews → Interview settings; both places change the same settings. Prices come from Settings → AI model prices.",
};

type Draft = { provider: AiProvider; key: string; remove: boolean };

function slotStatus(slot: AiKeySlot, removing: boolean): { label: string; variant: "success" | "danger" | "neutral" } {
  if (!slot.keyLast4 || removing) return { label: "No key", variant: "neutral" };
  if (!slot.lastTest) return { label: "Not tested", variant: "neutral" };
  return slot.lastTest.ok ? { label: "Working", variant: "success" } : { label: "Failing", variant: "danger" };
}

/** The last test of one key: what answered and how, or why it failed and what to do. */
export function KeyTestResultPanel({ result, slot }: { result: AiKeyTestResult | null; slot: AiSlot }) {
  if (!result) return <p className="mt-3 text-xs text-muted-foreground">Not tested yet.</p>;
  const when = <span suppressHydrationWarning>{formatDateTime(result.at)}</span>;
  if (result.ok) {
    return (
      <div className="mt-3 rounded-xl border border-status-applied-foreground/30 bg-status-applied/40 p-3 text-xs" role="status">
        <p className="flex items-center gap-1.5 font-medium text-status-applied-foreground">
          <CheckCircle2 className="size-4" aria-hidden /> Working
        </p>
        <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
          {/* A test from before central AI kept only whether it worked. */}
          {result.model && (
            <>
              <dt className="text-muted-foreground">Answered by</dt>
              <dd className="font-mono break-all">{result.model}</dd>
              <dt className="text-muted-foreground">Time</dt>
              <dd className="tabular-nums">{(result.ms / 1000).toFixed(1)} s</dd>
              <dt className="text-muted-foreground">Tokens</dt>
              <dd className="tabular-nums">
                <TokenCount value={result.tokensIn ?? 0} /> in, <TokenCount value={result.tokensOut ?? 0} /> out
              </dd>
              <dt className="text-muted-foreground">Reply</dt>
              <dd className="break-words">&ldquo;{result.reply ?? ""}&rdquo;</dd>
            </>
          )}
          <dt className="text-muted-foreground">Tested</dt>
          <dd>{when}</dd>
        </dl>
      </div>
    );
  }
  const advice = keyErrorAdvice(result.error);
  return (
    <div className="mt-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs" role="status">
      <p className="flex items-center gap-1.5 font-medium text-destructive">
        <XCircle className="size-4" aria-hidden /> {advice.title}
      </p>
      <p className="mt-1.5">{advice.fix}</p>
      <p className="mt-1.5 text-muted-foreground">
        {result.error ? `${result.error.replace("_", " ")} · ` : ""}
        {(result.ms / 1000).toFixed(1)} s · Tested {when}
      </p>
      {slot === "primary" && advice.switches && <p className="mt-1.5 text-muted-foreground">When the primary fails like this, calls move to the backup key.</p>}
      {slot === "primary" && !advice.switches && <p className="mt-1.5 text-muted-foreground">This kind of failure doesn&apos;t move calls to the backup key.</p>}
    </div>
  );
}

function KeySlotEditor({
  area,
  slot,
  data,
  draft,
  onDraft,
  model,
  onModel,
}: {
  area: AiArea;
  slot: AiSlot;
  data: AiKeySlot;
  draft: Draft;
  onDraft: (d: Partial<Draft>) => void;
  /** Mock interviews AI: the model for this key. */
  model?: string;
  onModel?: (v: string) => void;
}) {
  const [result, setResult] = useState(data.lastTest);
  const [testing, setTesting] = useState(false);
  const status = slotStatus({ ...data, lastTest: result }, draft.remove);
  const keyError = draft.key && draft.key.trim().length < 20 ? "That doesn't look like a full API key." : "";

  async function test() {
    setTesting(true);
    try {
      const r = await testAiAreaKeyAction({ area, slot });
      if (!r.ok) toast.error("Couldn't test", r.error);
      else setResult(r.result);
    } catch {
      toast.error("Couldn't test", "Something went wrong. Try again.");
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="min-w-0 rounded-xl border p-3 md:p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{AI_SLOT_LABELS[slot]}</h3>
        <Badge variant={status.variant}>{status.label}</Badge>
      </div>
      <div className="mt-3 space-y-3">
        <Field label="Provider">
          <select className={cn(selectCls, "h-11 sm:h-8")} value={draft.provider} onChange={(e) => onDraft({ provider: e.target.value as AiProvider })}>
            {PROVIDERS.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="API key"
          hint={data.keyLast4 && !draft.remove ? `Saved key ends in ${data.keyLast4}. Type a new one to replace it.` : slot === "backup" ? "Optional. Used only when the primary fails." : undefined}
        >
          <div className="relative">
            <KeyRound className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="password"
              autoComplete="off"
              value={draft.key}
              onChange={(e) => onDraft({ key: e.target.value, remove: false })}
              placeholder={data.keyLast4 && !draft.remove ? "••••••••••••" : "Paste the API key"}
              aria-invalid={!!keyError}
              className="h-11 pl-8 font-mono placeholder:font-sans sm:h-8"
            />
          </div>
        </Field>
        {keyError && <p className="text-xs text-destructive">{keyError}</p>}
        {area === "interviews" && onModel && (
          <Field label="Model" hint="Blank uses the provider's default">
            <Input value={model ?? ""} onChange={(e) => onModel(e.target.value)} maxLength={120} className="h-11 font-mono placeholder:font-sans sm:h-8" />
          </Field>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" onClick={test} disabled={testing || !data.keyLast4 || draft.remove}>
          <Wand2 className="size-4" aria-hidden />
          {testing ? "Testing…" : "Test key"}
        </Button>
        {slot === "backup" && data.keyLast4 && !draft.remove && (
          <Button variant="ghost" onClick={() => onDraft({ remove: true, key: "" })}>
            Remove backup key
          </Button>
        )}
        {draft.remove && (
          <Button variant="ghost" onClick={() => onDraft({ remove: false })}>
            Keep it
          </Button>
        )}
      </div>
      {draft.remove ? (
        <p className="mt-3 text-xs text-muted-foreground">The backup key is removed when you save.</p>
      ) : (
        data.keyLast4 && <KeyTestResultPanel result={result} slot={slot} />
      )}
    </div>
  );
}

function GroupModels({ value, onChange, hasBackup }: { value: NonNullable<AiAreaSettings["groups"]>; onChange: (g: AiModelGroup, slot: AiSlot, v: string) => void; hasBackup: boolean }) {
  return (
    <>
      <SubHead>Models</SubHead>
      <div className="divide-y rounded-xl border">
        {AI_MODEL_GROUPS.map((g) => (
          <div key={g.key} className="grid gap-3 p-3 @3xl:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_minmax(0,1fr)] @3xl:items-start @lg:grid-cols-2">
            <div className="min-w-0 @lg:col-span-2 @3xl:col-span-1">
              <p className="text-sm font-medium">{g.label}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{g.features.map((f) => AI_FEATURES[f].label).join(", ")}</p>
            </div>
            <Field label="Primary key model">
              <Input value={value[g.key].primary} onChange={(e) => onChange(g.key, "primary", e.target.value)} placeholder="Provider default" maxLength={120} className="h-11 font-mono placeholder:font-sans sm:h-8" />
            </Field>
            <Field label="Backup key model">
              <Input
                value={value[g.key].backup}
                onChange={(e) => onChange(g.key, "backup", e.target.value)}
                placeholder={hasBackup ? "Provider default" : "Add a backup key first"}
                disabled={!hasBackup}
                maxLength={120}
                className="h-11 font-mono placeholder:font-sans sm:h-8"
              />
            </Field>
          </div>
        ))}
      </div>
    </>
  );
}

export function AiAreaCard({ area, initial: first }: { area: AiArea; initial: AiAreaSettings }) {
  const [initial, setInitial] = useState(first);
  // Bumped after a save so each key's panel starts again from the saved state.
  const [version, setVersion] = useState(0);
  const [primary, setPrimary] = useState<Draft>({ provider: first.primary.provider, key: "", remove: false });
  const [backup, setBackup] = useState<Draft>({ provider: first.backup.provider, key: "", remove: false });
  const [groups, setGroups] = useState(first.groups);
  const [models, setModels] = useState(first.models ?? { primary: "", backup: "" });
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const hasBackup = (!!initial.backup.keyLast4 && !backup.remove) || backup.key.trim().length >= 20;

  async function save() {
    const typed = [primary.key, backup.key].find((k) => k && k.trim().length < 20);
    if (typed) return setError("That doesn't look like a full API key.");
    const names = area === "app" && groups ? Object.values(groups).flatMap((g) => [g.primary, g.backup]) : [models.primary, models.backup];
    if (names.some((n) => !MODEL_NAME_RE.test(n.trim()))) return setError("Model names use letters, numbers and . _ / : - only, up to 120 characters.");
    setError("");
    setBusy(true);
    try {
      const res = await saveAiAreaAction({
        area,
        primary: { provider: primary.provider, key: primary.key.trim(), remove: false },
        backup: { provider: backup.provider, key: backup.key.trim(), remove: backup.remove },
        ...(area === "app" ? { groups } : { models }),
      });
      if (!res.ok) return setError(res.error);
      const next = res.areas[area];
      setInitial(next);
      setPrimary({ provider: next.primary.provider, key: "", remove: false });
      setBackup({ provider: next.backup.provider, key: "", remove: false });
      setVersion((v) => v + 1);
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="@container rounded-2xl border bg-card p-4 md:p-5">
      <h2 className="flex items-center gap-1.5 text-sm font-medium">
        {AI_AREA_LABELS[area]}
        <InfoTip label={`About ${AI_AREA_LABELS[area]}`}>
          {AREA_INFO[area]} The primary key is always tried first. The backup takes over when the primary is refused, out of credit,
          rate limited, can&apos;t find its model, times out or the provider is down. After a refused or out-of-credit key, calls skip
          the primary for 10 minutes.
        </InfoTip>
      </h2>

      {initial.skippingPrimaryUntil && (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-status-shortlisted-foreground/30 bg-status-shortlisted/40 p-3 text-xs">
          <AlertTriangle className="size-4 shrink-0 text-status-shortlisted-foreground" aria-hidden />
          <span>
            Running on the backup key. The primary failed and is skipped until{" "}
            <span suppressHydrationWarning>{formatDateTime(initial.skippingPrimaryUntil)}</span>.
          </span>
        </p>
      )}

      <div className="mt-4 grid gap-3 @2xl:grid-cols-2">
        <KeySlotEditor
          key={`primary-${version}`}
          area={area}
          slot="primary"
          data={initial.primary}
          draft={primary}
          onDraft={(d) => setPrimary((p) => ({ ...p, ...d }))}
          model={models.primary}
          onModel={(v) => setModels((m) => ({ ...m, primary: v }))}
        />
        <KeySlotEditor
          key={`backup-${version}`}
          area={area}
          slot="backup"
          data={initial.backup}
          draft={backup}
          onDraft={(d) => setBackup((p) => ({ ...p, ...d }))}
          model={models.backup}
          onModel={(v) => setModels((m) => ({ ...m, backup: v }))}
        />
      </div>

      {area === "app" && groups && (
        <GroupModels
          value={groups}
          hasBackup={hasBackup}
          onChange={(g, slot, v) => setGroups((cur) => (cur ? { ...cur, [g]: { ...cur[g], [slot]: v } } : cur))}
        />
      )}

      <SaveRow busy={busy} saved={saved} error={error} onSave={save} />
    </section>
  );
}
