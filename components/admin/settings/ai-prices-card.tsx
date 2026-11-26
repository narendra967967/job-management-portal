"use client";

// Admin → Settings → AI model prices: what each model costs, in rupees per
// million tokens, to estimate the cost of AI calls (Monitoring → AI usage).
// The Mock interviews key keeps its own prices in Module settings. A daily
// update fills prices in from OpenRouter's list (lib/ai-price-sync.ts); a price
// typed here is kept, with the newer one shown beside it to use.

import { useState } from "react";
import { CheckCircle2, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { DropdownMenuItem } from "@/components/admin/ui/dropdown-menu";
import { RowActions, TableBox } from "@/components/admin/ui/data-table";
import { Field, SaveRow, SubHead, selectCls } from "@/components/admin/settings/form-bits";
import { InfoTip } from "@/components/ui/info-tip";
import { applyLatestAiModelPriceAction, deleteAiModelPriceAction, runAiPriceSyncAction, saveAiModelPriceAction } from "@/actions/admin-ai-prices";
import { AI_PRICE_SOURCE_LABELS } from "@/lib/ai-price-sync-model";
import { formatDateTime } from "@/lib/utils";
import type { AiPricesData, AiPriceRow } from "@/lib/admin/ai-prices-data";
import type { AiProvider } from "@/lib/types";

const PROVIDERS: { value: AiProvider; label: string }[] = [
  { value: "openai", label: "OpenAI" },
  { value: "anthropic", label: "Anthropic" },
  { value: "openrouter", label: "OpenRouter" },
];
const providerLabel = (p: string) => PROVIDERS.find((x) => x.value === p)?.label ?? p;
const money = (r: number) => `₹${r.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

type Draft = { provider: AiProvider; model: string; input: string; cached: string; output: string };
const EMPTY: Draft = { provider: "openai", model: "", input: "", cached: "", output: "" };

export function AiPricesCard({ initial: first }: { initial: AiPricesData }) {
  const [initial, setData] = useState(first);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<AiPriceRow | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [applying, setApplying] = useState("");

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const start = (d: Draft, isEdit: boolean) => {
    setDraft(d);
    setEditing(isEdit);
    setError("");
    setTimeout(() => document.getElementById("ai-price-model")?.focus(), 0);
  };

  async function save() {
    if (!draft.model.trim()) return setError("Enter the model name, exactly as the provider spells it.");
    for (const [k, label] of [["input", "Input"], ["output", "Output"]] as const) {
      if (draft[k].trim() === "" || !Number.isFinite(Number(draft[k])) || Number(draft[k]) < 0) return setError(`${label}: enter a price in rupees.`);
    }
    if (draft.cached.trim() !== "" && (!Number.isFinite(Number(draft.cached)) || Number(draft.cached) < 0)) return setError("Cached input: enter a price in rupees, or leave it empty.");
    setError("");
    setBusy(true);
    const res = await saveAiModelPriceAction({ ...draft, cached: draft.cached.trim() === "" ? 0 : draft.cached });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setData(res.data);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
    setDraft(EMPTY);
    setEditing(false);
  }

  async function syncNow() {
    setSyncing(true);
    setError("");
    const res = await runAiPriceSyncAction();
    setSyncing(false);
    if (!res.ok) setError(res.error);
    else setData(res.data);
  }

  async function applyLatest(row: AiPriceRow) {
    setApplying(`${row.provider}:${row.model}`);
    const res = await applyLatestAiModelPriceAction({ provider: row.provider, model: row.model });
    setApplying("");
    if (!res.ok) setError(res.error);
    else setData(res.data);
  }

  const sync = initial.sync;
  const last = sync.summary;

  async function remove(row: AiPriceRow) {
    const res = await deleteAiModelPriceAction({ provider: row.provider, model: row.model });
    if (!res.ok) setError(res.error);
    else setData(res.data);
  }

  return (
    <section className="rounded-2xl border bg-card p-4 md:p-5">
      <h2 className="flex items-center gap-1.5 text-sm font-medium">
        AI model prices
        <InfoTip label="About AI model prices">
          Used to estimate what each AI call costs on the AI usage page, from its tokens. Prices are per million tokens, as
          providers list them. A call is costed with the prices in force when it was made, so a change here doesn&apos;t
          rewrite history. The Mock interviews key uses the prices in its Module settings instead. Every day the prices are
          read from OpenRouter&apos;s public model list and turned into rupees at that day&apos;s dollar rate. A model the list
          doesn&apos;t have is asked of the admin AI key and marked AI estimate until you check it. A price you type yourself is
          never changed; when the list has a different one, it shows beside yours.
        </InfoTip>
      </h2>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-muted/30 px-3 py-2 text-xs">
        <span>
          <span className="text-muted-foreground">1 USD = </span>
          <span className="font-medium tabular-nums">{sync.usdInr ? `₹${sync.usdInr.toFixed(2)}` : "not fetched yet"}</span>
          {sync.rateSource && sync.rateAt && (
            <span className="text-muted-foreground" suppressHydrationWarning>
              {" "}
              · {sync.rateSource}, {formatDateTime(sync.rateAt.slice(0, 10))}
            </span>
          )}
        </span>
        <span>
          <span className="text-muted-foreground">Last update: </span>
          {sync.lastRunAt ? <span suppressHydrationWarning>{formatDateTime(sync.lastRunAt)}</span> : "never"}
          {last && !last.error && (
            <span className="text-muted-foreground">
              {" "}
              · {last.updated} updated{last.fromAi ? `, ${last.fromAi} AI estimate${last.fromAi === 1 ? "" : "s"}` : ""}
              {last.newerForManual ? `, ${last.newerForManual} newer than yours` : ""}
            </span>
          )}
        </span>
        <Button variant="outline" className="ml-auto" onClick={syncNow} disabled={syncing}>
          <RefreshCw className={syncing ? "size-3.5 animate-spin" : "size-3.5"} aria-hidden />
          {syncing ? "Updating…" : "Update now"}
        </Button>
        {last?.error && <p className="w-full text-destructive">{last.error}</p>}
        {last && !last.error && (last.notFound.length > 0 || last.aiNote) && (
          <p className="w-full text-muted-foreground">
            {last.notFound.length > 0 && <>No price found for {last.notFound.map((k) => k.split(":").slice(1).join(":")).join(", ")}. </>}
            {last.aiNote}
          </p>
        )}
      </div>

      <SubHead>{editing ? `Change ${draft.model}` : "Add a price"}</SubHead>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
        <Field label="Provider">
          <select className={selectCls} value={draft.provider} onChange={(e) => set({ provider: e.target.value as AiProvider })} disabled={editing}>
            {PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Model" hint="Exactly as the provider names it, e.g. gpt-4o-mini">
          <Input id="ai-price-model" value={draft.model} onChange={(e) => set({ model: e.target.value })} maxLength={200} disabled={editing} />
        </Field>
      </div>
      <p className="mt-3 mb-1 text-xs text-muted-foreground">Prices in ₹ per million tokens</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Input">
          <Input type="number" min={0} step="0.01" inputMode="decimal" value={draft.input} onChange={(e) => set({ input: e.target.value })} />
        </Field>
        <Field label="Cached input" hint="Leave empty to charge it as input">
          <Input type="number" min={0} step="0.01" inputMode="decimal" value={draft.cached} onChange={(e) => set({ cached: e.target.value })} />
        </Field>
        <Field label="Output">
          <Input type="number" min={0} step="0.01" inputMode="decimal" value={draft.output} onChange={(e) => set({ output: e.target.value })} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SaveRow busy={busy} saved={saved} error={error} onSave={save} label={editing ? "Save price" : "Add price"} />
        {editing && (
          <Button variant="ghost" onClick={() => start(EMPTY, false)}>
            Cancel
          </Button>
        )}
      </div>

      {initial.unpriced.length > 0 && (
        <>
          <SubHead>No price yet</SubHead>
          <ul className="flex flex-wrap gap-2">
            {initial.unpriced.map((u) => (
              <li key={`${u.provider}:${u.model}`}>
                <button
                  type="button"
                  onClick={() => start({ ...EMPTY, provider: u.provider, model: u.model }, false)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-dashed px-2.5 text-xs hover:border-primary hover:text-primary sm:min-h-8"
                >
                  <Plus className="size-3.5" aria-hidden />
                  <span className="font-medium">{u.model}</span>
                  <span className="text-muted-foreground">
                    {providerLabel(u.provider)} · {u.calls ? `${u.calls.toLocaleString("en-IN")} calls in 90 days` : "set up, not used yet"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <SubHead>Prices</SubHead>
      {initial.rows.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">No prices yet. Costs show as not set until a model has one.</p>
      ) : (
        <TableBox minWidth={760}>
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-14 px-3 py-2 font-medium">Action</th>
              <th className="px-3 py-2 font-medium">Model</th>
              <th className="px-3 py-2 font-medium">Provider</th>
              <th className="px-3 py-2 text-right font-medium">Input</th>
              <th className="px-3 py-2 text-right font-medium">Cached input</th>
              <th className="px-3 py-2 text-right font-medium">Output</th>
              <th className="px-3 py-2 font-medium">Source</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {initial.rows.map((r) => (
              <tr key={`${r.provider}:${r.model}`}>
                <td className="px-3 py-1.5">
                  <RowActions label={r.model}>
                    <DropdownMenuItem
                      onClick={() =>
                        start({ provider: r.provider, model: r.model, input: String(r.input), cached: r.cached ? String(r.cached) : "", output: String(r.output) }, true)
                      }
                    >
                      <Pencil className="size-4" aria-hidden />
                      Change price
                    </DropdownMenuItem>
                    {r.latest && (
                      <DropdownMenuItem onClick={() => void applyLatest(r)}>
                        <CheckCircle2 className="size-4" aria-hidden />
                        Use latest price
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => setRemoving(r)}>
                      <Trash2 className="size-4" aria-hidden />
                      Remove
                    </DropdownMenuItem>
                  </RowActions>
                </td>
                <td className="px-3 py-2 font-medium">{r.model}</td>
                <td className="px-3 py-2 text-muted-foreground">{providerLabel(r.provider)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(r.input)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.cached ? money(r.cached) : <span className="text-muted-foreground">as input</span>}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(r.output)}</td>
                <td className="px-3 py-2">
                  <Badge variant={r.source === "ai" ? "warning" : r.source === "list" ? "success" : "neutral"}>{AI_PRICE_SOURCE_LABELS[r.source]}</Badge>
                  {r.latest && (
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      <span className="tabular-nums">
                        Latest {money(r.latest.input)} · {r.latest.cached ? money(r.latest.cached) : "as input"} · {money(r.latest.output)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void applyLatest(r)}
                        disabled={applying === `${r.provider}:${r.model}`}
                        className="min-h-11 font-medium text-primary hover:underline disabled:opacity-50 sm:min-h-6"
                      >
                        Use it
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </TableBox>
      )}

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove the price for ${removing?.model ?? ""}?`}
        description="New calls on this model won't have a cost until it has a price again. Calls already logged keep theirs."
        confirmLabel="Remove"
        destructive
        onConfirm={() => {
          if (removing) void remove(removing);
          setRemoving(null);
        }}
      />
    </section>
  );
}
