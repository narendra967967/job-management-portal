"use client";

// Settings → AI prompts → Compare. Runs the user's prompt (saved or not) and
// the one they'd get without it on the same input, side by side: one of their
// own jobs, built exactly like the real feature, or pasted text. Only the
// outputs come back; Jobtiva's prompt text never reaches the browser. Nothing
// is saved until they pick a side.

import { useMemo, useState } from "react";
import { Check, Loader2, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SearchSelect } from "@/components/ui/search-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MarkdownLite, looksLikeMarkdown } from "@/components/ui/markdown-lite";
import { AiTriesLeft } from "@/components/ai/ai-tries-left";
import { comparePromptAction } from "@/actions/ai";
import { useContactsForLead, useLeads, useResumes } from "@/lib/mock-store";
import { COMPARE_TITLES, type CompareKind, type CompareSide } from "@/lib/prompt-compare-model";
import { OUTREACH_KIND_LABELS, type OutreachKind } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Comparisons kept on screen; older ones drop off. */
const MAX_RUNS = 3;

const SAMPLE_TEXT: Record<CompareKind, string> = {
  summary: "",
  draft: `Message type: Cold outreach
Recipient: Priya Nair, Staff Product Manager (Referral)
Role: Senior Product Manager at Stripe
Job context: Own the payments acceptance experience at scale. Reliability, cross-functional leadership, remote (US).
My resume (PM, payments focus):
Product manager, 6 years in fintech and payments. Led acceptance and checkout at a mid-size payment provider.`,
  score: `Role: Senior Product Manager at Stripe

Job description:
Own the payments acceptance experience at scale. Reliability, cross-functional leadership, remote (US).

Candidate resume (PM, payments focus):
Product manager, 6 years in fintech and payments. Led acceptance and checkout at a mid-size payment provider. Strong cross-functional leadership; some large-scale reliability exposure.`,
};

const WHAT_TO_LOOK_FOR: Record<CompareKind, string> = {
  summary: "Look for the one that leaves nothing important out, adds nothing that isn't in the post, and that you can read in under a minute.",
  draft: "Look for the one with no made-up facts that you'd send with the fewest edits.",
  score: "Decide your own score first. The better prompt lands closer to it, names the real gaps, and stays about the same if you run it again.",
};

interface Run {
  mine: CompareSide;
  jobtiva: CompareSide;
}

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

export function PromptCompareDialog({
  kind,
  prompt,
  onClose,
  onKeepMine,
  onUseJobtiva,
}: {
  kind: CompareKind | null;
  prompt: string;
  onClose: () => void;
  onKeepMine: (kind: CompareKind) => void;
  onUseJobtiva: (kind: CompareKind) => void;
}) {
  const leads = useLeads();
  const resumes = useResumes();
  const [mode, setMode] = useState<"lead" | "text">("lead");
  const [leadId, setLeadId] = useState("");
  const [resumeId, setResumeId] = useState("");
  const [contactId, setContactId] = useState("");
  const [messageType, setMessageType] = useState<OutreachKind>("cold-outreach");
  const [texts, setTexts] = useState<Record<CompareKind, string>>(SAMPLE_TEXT);
  const [runs, setRuns] = useState<Record<CompareKind, Run[]>>({ summary: [], draft: [], score: [] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const contacts = useContactsForLead(leadId);

  const jobOptions = useMemo(
    () =>
      [...leads]
        .sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt))
        .map((l) => ({ value: l.id, label: l.company ? `${l.title} · ${l.company}` : l.title })),
    [leads],
  );
  const usableResumes = resumes.filter((r) => r.hasText);
  const resumeItems = Object.fromEntries(usableResumes.map((r) => [r.id, r.label]));
  const contactItems = Object.fromEntries(contacts.map((c) => [c.id, c.title ? `${c.name}, ${c.title}` : c.name]));

  if (!kind) return null;
  const list = runs[kind];
  const text = texts[kind];

  // Picking a job brings its résumé (or the default) and first contact along.
  function pickLead(id: string) {
    setLeadId(id);
    setContactId("");
    setError("");
    const lead = leads.find((l) => l.id === id);
    const preferred = usableResumes.find((r) => r.id === lead?.resumeId) ?? usableResumes.find((r) => r.isDefault) ?? usableResumes[0];
    setResumeId(preferred?.id ?? "");
  }

  const missing =
    mode === "text"
      ? !text.trim() && "Add some text to compare on."
      : !leadId
        ? "Pick a job."
        : kind === "score" && !resumeId
          ? "Pick a résumé with text."
          : kind === "draft" && !contactId && "Pick a contact on this job.";

  async function compare() {
    if (!kind || missing) return;
    setBusy(true);
    setError("");
    const source =
      mode === "text"
        ? { mode, text }
        : {
            mode,
            leadId,
            resumeId: kind !== "summary" && resumeId ? resumeId : undefined,
            contactId: kind === "draft" ? contactId : undefined,
            messageType: kind === "draft" ? messageType : undefined,
          };
    const res = await comparePromptAction({ kind, prompt, source }).catch(() => ({
      ok: false as const,
      error: "Couldn't run the comparison. Try again.",
    }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setRuns((r) => ({ ...r, [kind]: [{ mine: res.mine, jobtiva: res.jobtiva }, ...r[kind]].slice(0, MAX_RUNS) }));
  }

  function close() {
    if (!busy) onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-xl lg:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{COMPARE_TITLES[kind]}</DialogTitle>
          <DialogDescription>
            Your prompt and {"Jobtiva's"} run on the same input, side by side. {WHAT_TO_LOOK_FOR[kind]}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div role="radiogroup" aria-label="Compare on" className="inline-flex rounded-lg border p-0.5">
            {(
              [
                ["lead", "One of my jobs"],
                ["text", "Paste text"],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => {
                  setMode(m);
                  setError("");
                }}
                className={cn(
                  "min-h-11 rounded-md px-3 text-sm font-medium sm:min-h-8",
                  mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === "lead" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="compare-job">Job</Label>
                <SearchSelect
                  id="compare-job"
                  value={leadId}
                  onChange={pickLead}
                  options={jobOptions}
                  placeholder={jobOptions.length ? "Pick a job" : "No jobs yet"}
                  emptyText="No job matches that."
                />
                {kind === "summary" && (
                  <p className="text-[11px] text-muted-foreground">Uses the job description you saved on this job.</p>
                )}
              </div>
              {kind !== "summary" && (
                <div className="space-y-1.5">
                  <Label>Résumé</Label>
                  <Select items={resumeItems} value={resumeId || null} onValueChange={(v) => setResumeId(String(v ?? ""))}>
                    <SelectTrigger aria-label="Résumé" className="h-11 w-full sm:h-9">
                      <SelectValue placeholder={usableResumes.length ? "Pick a résumé" : "No résumé with text"} />
                    </SelectTrigger>
                    <SelectContent>
                      {usableResumes.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {kind === "draft" && (
                <>
                  <div className="space-y-1.5">
                    <Label>Contact</Label>
                    <Select items={contactItems} value={contactId || null} onValueChange={(v) => setContactId(String(v ?? ""))}>
                      <SelectTrigger aria-label="Contact" className="h-11 w-full sm:h-9" disabled={!leadId || !contacts.length}>
                        <SelectValue placeholder={!leadId ? "Pick a job first" : contacts.length ? "Pick a contact" : "No contacts on this job"} />
                      </SelectTrigger>
                      <SelectContent>
                        {contacts.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {contactItems[c.id]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Message type</Label>
                    <Select items={OUTREACH_KIND_LABELS} value={messageType} onValueChange={(v) => v && setMessageType(v as OutreachKind)}>
                      <SelectTrigger aria-label="Message type" className="h-11 w-full sm:h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(OUTREACH_KIND_LABELS) as OutreachKind[]).map((k) => (
                          <SelectItem key={k} value={k}>
                            {OUTREACH_KIND_LABELS[k]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="compare-text">
                {kind === "summary" ? "Job description" : kind === "score" ? "Job and résumé" : "Recipient, job and résumé"}
              </Label>
              <Textarea
                id="compare-text"
                value={text}
                onChange={(e) => {
                  setTexts((t) => ({ ...t, [kind]: e.target.value }));
                  setError("");
                }}
                placeholder={kind === "summary" ? "Paste a job post…" : "Paste the details…"}
                className="min-h-28"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="action" onClick={compare} disabled={busy || !!missing} className="min-h-11 sm:min-h-9">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}
              {busy ? "Running both…" : list.length ? "Compare again" : "Compare"}
            </Button>
            {list.length > 0 && !busy && (
              <Button variant="ghost" onClick={() => setRuns((r) => ({ ...r, [kind]: [] }))} className="min-h-11 sm:min-h-9">
                <RotateCcw className="size-4" aria-hidden />
                Clear
              </Button>
            )}
          </div>
          <AiTriesLeft action="prompt_test" version={busy} />
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        {list.length > 0 && (
          <div className="grid gap-3 md:grid-cols-2">
            <Column label="Your prompt" kind={kind} sides={list.map((r) => r.mine)} highlight />
            <Column label={"Jobtiva's prompt"} kind={kind} sides={list.map((r) => r.jobtiva)} />
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={busy}>
            Close
          </Button>
          {list.length > 0 && (
            <>
              <Button variant="outline" onClick={() => onUseJobtiva(kind)} disabled={busy}>
                {"Use Jobtiva's"}
              </Button>
              <Button onClick={() => onKeepMine(kind)} disabled={busy}>
                <Check className="size-4" aria-hidden />
                Keep my prompt
              </Button>
            </>
          )}
        </DialogFooter>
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
            ) : looksLikeMarkdown(s.text) ? (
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
