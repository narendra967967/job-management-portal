"use client";

// Settings → AI → Default user prompts → Compare. Runs Jobtiva's built-in
// prompt and the one in the box on the same input, side by side. Run again
// to see how steady each one is; scores show their average and spread.

import { useState } from "react";
import { Loader2, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { Field, selectCls } from "@/components/admin/settings/form-bits";
import { InfoTip } from "@/components/ui/info-tip";
import { MarkdownLite } from "@/components/ui/markdown-lite";
import { comparePromptsAction } from "@/actions/admin-prompt-compare";
import { COMPARE_TITLES, type CompareKind, type CompareSide } from "@/lib/prompt-compare-model";
import { CONNECTION_TYPE_LABELS, OUTREACH_KIND_LABELS, type ConnectionType, type OutreachKind } from "@/lib/types";
import { cn } from "@/lib/utils";

const areaCls =
  "min-h-28 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

interface Run {
  builtIn: CompareSide;
  yours: CompareSide;
}

const HOW_TO_JUDGE: Record<CompareKind, string> = {
  summary: "Look for: nothing important missing, nothing invented, the key points easy to spot, readable in under a minute.",
  draft: "Look for: no made-up facts, sounds like a person, the right length, something you'd send with light edits.",
  score: "Write down your own score first. The better prompt lands closer to yours, catches the real gaps, and gives about the same score each run.",
};

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

export function PromptCompare({ kind, prompt, onClose }: { kind: CompareKind | null; prompt: string; onClose: () => void }) {
  // Inputs stay while the page is open, so the same job can be tried on each prompt.
  const [jd, setJd] = useState("");
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [resume, setResume] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientTitle, setRecipientTitle] = useState("");
  const [connection, setConnection] = useState<ConnectionType>("recruiter");
  const [messageType, setMessageType] = useState<OutreachKind>("referral-ask");
  const [runs, setRuns] = useState<Record<CompareKind, Run[]>>({ summary: [], draft: [], score: [] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!kind) return null;
  const list = runs[kind];

  async function compare() {
    if (!kind) return;
    setBusy(true);
    setError("");
    const res = await comparePromptsAction({
      kind,
      prompt,
      jd,
      title,
      company,
      resume,
      recipientName,
      recipientTitle,
      connection,
      messageType,
    }).catch(() => ({ ok: false as const, error: "Couldn't run the comparison. Try again." }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setRuns((r) => ({ ...r, [kind]: [{ builtIn: res.builtIn, yours: res.yours }, ...r[kind]].slice(0, 5) }));
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-1.5">
            {COMPARE_TITLES[kind]}
            <InfoTip label="How to judge">
              Built-in is Jobtiva&apos;s own prompt; Yours is what&apos;s in the box now, saved or not. Both get exactly
              what the feature would send, on the same AI model. {HOW_TO_JUDGE[kind]} Each run is two AI calls on the App
              AI key, logged as Prompt comparison.
            </InfoTip>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          {kind !== "summary" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Job title">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className="h-11 sm:h-9" />
              </Field>
              <Field label="Company">
                <Input value={company} onChange={(e) => setCompany(e.target.value)} maxLength={200} className="h-11 sm:h-9" />
              </Field>
            </div>
          )}
          <Field label="Job description" hint={kind === "draft" ? "Drafts use the AI summary when a job has one; paste a summary here to test that case" : undefined}>
            <textarea className={areaCls} value={jd} onChange={(e) => setJd(e.target.value)} placeholder="Paste the full job post…" />
          </Field>
          {kind !== "summary" && (
            <Field label={kind === "score" ? "Résumé" : "Résumé (optional)"} hint="Paste the résumé text. The user's career profile isn't included here">
              <textarea className={areaCls} value={resume} onChange={(e) => setResume(e.target.value)} placeholder="Paste the résumé text…" />
            </Field>
          )}
          {kind === "draft" && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Recipient's name">
                <Input value={recipientName} onChange={(e) => setRecipientName(e.target.value)} maxLength={120} className="h-11 sm:h-9" />
              </Field>
              <Field label="Their job title">
                <Input value={recipientTitle} onChange={(e) => setRecipientTitle(e.target.value)} maxLength={200} className="h-11 sm:h-9" />
              </Field>
              <Field label="Who they are">
                <select className={cn(selectCls, "h-11 w-full sm:h-9")} value={connection} onChange={(e) => setConnection(e.target.value as ConnectionType)}>
                  {(Object.keys(CONNECTION_TYPE_LABELS) as ConnectionType[]).map((c) => (
                    <option key={c} value={c}>
                      {CONNECTION_TYPE_LABELS[c]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Message type">
                <select className={cn(selectCls, "h-11 w-full sm:h-9")} value={messageType} onChange={(e) => setMessageType(e.target.value as OutreachKind)}>
                  {(Object.keys(OUTREACH_KIND_LABELS) as OutreachKind[]).map((k) => (
                    <option key={k} value={k}>
                      {OUTREACH_KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button className="min-h-11 gap-1.5 sm:min-h-9" onClick={compare} disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}
              {busy ? "Running both…" : list.length ? "Run again" : "Run both"}
            </Button>
            {list.length > 0 && !busy && (
              <Button variant="ghost" className="min-h-11 gap-1.5 sm:min-h-9" onClick={() => setRuns((r) => ({ ...r, [kind]: [] }))}>
                <RotateCcw className="size-4" aria-hidden />
                Clear results
              </Button>
            )}
            {!prompt.trim() && <span className="text-xs text-muted-foreground">The box is empty, so Yours runs nothing new.</span>}
          </div>
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        {list.length > 0 && (
          <div className="grid gap-3 md:grid-cols-2">
            <Column label="Built-in" kind={kind} sides={list.map((r) => r.builtIn)} />
            <Column label="Yours" kind={kind} sides={list.map((r) => r.yours)} highlight />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Column({ label, kind, sides, highlight }: { label: string; kind: CompareKind; sides: CompareSide[]; highlight?: boolean }) {
  const scores = sides.flatMap((s) => (s.ok && s.score !== undefined ? [s.score] : []));
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  const spread = scores.length > 1 ? Math.max(...scores) - Math.min(...scores) : null;
  return (
    <section className={cn("min-w-0 rounded-xl border p-3", highlight && "border-primary/40 bg-primary/[0.03]")}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{label}</h3>
        {kind === "score" && avg !== null && (
          <span className="text-xs text-muted-foreground tabular-nums">
            Average {avg}
            {spread !== null && ` · spread ${spread}`}
          </span>
        )}
      </div>
      <ol className="space-y-3">
        {sides.map((s, i) => (
          <li key={sides.length - i} className="rounded-lg border bg-card p-2.5">
            <p className="mb-1.5 text-[11px] text-muted-foreground">
              Run {sides.length - i}
              {s.ok && ` · ${(s.ms / 1000).toFixed(1)} s`}
              {s.ok && kind !== "score" && ` · ${words(s.text)} words`}
            </p>
            {!s.ok ? (
              <p className="text-sm text-destructive">{s.error}</p>
            ) : kind === "score" ? (
              <div className="flex items-start gap-3">
                <span className="text-2xl font-semibold tabular-nums">{s.score}</span>
                <p className="min-w-0 text-sm">{s.text}</p>
              </div>
            ) : kind === "summary" ? (
              <MarkdownLite text={s.text} />
            ) : (
              <p className="text-sm whitespace-pre-wrap">{s.text}</p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
