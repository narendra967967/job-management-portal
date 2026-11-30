"use client";

// Mock interviews → Module settings → Prompts → Compare. The built-in prompt
// and the one in the box, side by side, on a fictional sample interview. Run
// again to see how steady each is; reports show their average and spread.

import { useState } from "react";
import { Loader2, Play, RotateCcw } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { Field, selectCls } from "@/components/admin/settings/form-bits";
import { InfoTip } from "@/components/ui/info-tip";
import { compareInterviewPromptsAction } from "@/actions/admin-interview-prompt-compare";
import { COMPARE_SAMPLES, sampleAnswers } from "@/lib/mock-interviews/compare-samples";
import { METRICS } from "@/lib/mock-interviews/model";
import {
  INTERVIEW_COMPARE_TITLES,
  TURN_ACTION_LABELS,
  type InterviewCompareKind,
  type InterviewCompareSide,
} from "@/lib/mock-interviews/prompt-compare-model";
import { cn } from "@/lib/utils";

const MAX_RUNS = 3;

const HOW_TO_JUDGE: Record<InterviewCompareKind, string> = {
  questionPlan: "Look for questions that fit the role and the job description, cover the chosen topics, start easy, and that a real interviewer would ask.",
  interviewer:
    "This replays one moment: what the interviewer says right after the answer you pick. Look for a follow-up when the answer was thin, a clean move on when it was good, and no feedback or praise.",
  evaluation:
    "Try both data analyst samples: they share a job and questions, with a strong and a weak candidate. The better prompt scores them far apart, names the real gaps, and gives about the same score each run.",
};

interface Run {
  builtIn: InterviewCompareSide;
  yours: InterviewCompareSide;
}

export function InterviewPromptCompare({ kind, prompt, onClose }: { kind: InterviewCompareKind | null; prompt: string; onClose: () => void }) {
  const [sampleId, setSampleId] = useState(COMPARE_SAMPLES[0].id);
  const [answerNo, setAnswerNo] = useState(1);
  const [runs, setRuns] = useState<Run[]>([]);
  const [runKey, setRunKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!kind) return null;
  const sample = COMPARE_SAMPLES.find((s) => s.id === sampleId) ?? COMPARE_SAMPLES[0];
  const answers = sampleAnswers(sample);
  const key = `${sampleId}:${kind === "interviewer" ? answerNo : ""}`;
  // Runs on a different sample or answer aren't comparable, so they're cleared.
  const list = runKey === key ? runs : [];

  async function compare() {
    if (!kind) return;
    setBusy(true);
    setError("");
    const res = await compareInterviewPromptsAction({ kind, prompt, sampleId, answerNo: kind === "interviewer" ? answerNo : undefined }).catch(() => ({
      ok: false as const,
      error: "Couldn't run the comparison. Try again.",
    }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setRuns([{ builtIn: res.builtIn, yours: res.yours }, ...list].slice(0, MAX_RUNS));
    setRunKey(key);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-1.5">
            {INTERVIEW_COMPARE_TITLES[kind]}
            <InfoTip label="How to judge">
              Built-in is Jobtiva&apos;s own prompt; Yours is what&apos;s in the box now, saved or not. Both get exactly what a
              real interview sends, on the Mock interviews key. The samples are made up, never real candidates. {HOW_TO_JUDGE[kind]} Each
              run is two AI calls, listed in AI usage as Interview prompt comparison.
            </InfoTip>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Sample interview">
              <select
                className={cn(selectCls, "h-11 w-full sm:h-9")}
                value={sampleId}
                onChange={(e) => {
                  setSampleId(e.target.value);
                  setAnswerNo(1);
                  setError("");
                }}
              >
                {COMPARE_SAMPLES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </Field>
            {kind === "interviewer" && (
              <Field label="Reply to">
                <select className={cn(selectCls, "h-11 w-full sm:h-9")} value={answerNo} onChange={(e) => setAnswerNo(Number(e.target.value))}>
                  {answers.map((a, n) => (
                    <option key={n} value={n + 1}>
                      Answer {n + 1} (question {a.questionNo})
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {sample.values.role} · {sample.values.category} · {sample.values.difficulty}
            {sample.topics.length > 0 && ` · topics: ${sample.topics.join(", ")}`}
            {kind === "evaluation" && <span className="block pt-1">{sample.expect}</span>}
          </p>
          {kind === "interviewer" && answers[answerNo - 1] && (
            <blockquote className="rounded-lg border-l-2 border-primary/50 bg-muted/40 px-3 py-2 text-sm">
              <span className="mb-1 block text-[11px] text-muted-foreground">The candidate said</span>
              {answers[answerNo - 1].text}
            </blockquote>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button className="min-h-11 gap-1.5 sm:min-h-9" onClick={compare} disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}
              {busy ? "Running both…" : list.length ? "Run again" : "Run both"}
            </Button>
            {list.length > 0 && !busy && (
              <Button variant="ghost" className="min-h-11 gap-1.5 sm:min-h-9" onClick={() => setRuns([])}>
                <RotateCcw className="size-4" aria-hidden />
                Clear results
              </Button>
            )}
          </div>
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        {list.length > 0 && (
          <div className="grid gap-3 md:grid-cols-2">
            <Column label="Built-in" sides={list.map((r) => r.builtIn)} />
            <Column label="Yours" sides={list.map((r) => r.yours)} highlight />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Column({ label, sides, highlight }: { label: string; sides: InterviewCompareSide[]; highlight?: boolean }) {
  const overalls = sides.flatMap((s) => (s.ok && s.out.kind === "evaluation" ? [s.out.overall] : []));
  const avg = overalls.length ? Math.round(overalls.reduce((a, b) => a + b, 0) / overalls.length) : null;
  const spread = overalls.length > 1 ? Math.max(...overalls) - Math.min(...overalls) : null;
  return (
    <section className={cn("min-w-0 rounded-xl border p-3", highlight && "border-primary/40 bg-primary/[0.03]")}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{label}</h3>
        {avg !== null && (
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
            </p>
            {s.ok ? <Output side={s} /> : <p className="text-sm text-destructive">{s.error}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Output({ side }: { side: Extract<InterviewCompareSide, { ok: true }> }) {
  const o = side.out;
  if (o.kind === "questionPlan") {
    return (
      <div className="space-y-2 text-sm">
        <p className="text-muted-foreground italic">{o.opening}</p>
        <ol className="list-decimal space-y-1.5 pl-5">
          {o.questions.map((q, n) => (
            <li key={n}>
              {q.question}
              {q.topic && (
                <Badge variant="neutral" className="ml-1.5 align-middle">
                  {q.topic}
                </Badge>
              )}
              <span className="block text-xs text-muted-foreground">Tip: {q.tip}</span>
            </li>
          ))}
        </ol>
      </div>
    );
  }
  if (o.kind === "interviewer") {
    return (
      <div className="space-y-1.5 text-sm">
        <Badge variant={o.action === "follow_up" ? "warning" : o.action === "end" ? "neutral" : "success"}>{TURN_ACTION_LABELS[o.action]}</Badge>
        <p className="whitespace-pre-wrap">{o.message}</p>
      </div>
    );
  }
  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">{o.overall}</span>
        <span className="text-xs text-muted-foreground">overall · {o.missed} missed</span>
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-xs">
        {METRICS.map((m) => (
          <div key={m.key} className="contents">
            <dt className="text-muted-foreground">{m.label}</dt>
            <dd className="text-right tabular-nums">{o.scores[m.key]}/10</dd>
          </div>
        ))}
      </dl>
      <Points title="Strengths" points={o.strengths} />
      <Points title="To improve" points={o.improvements} />
    </div>
  );
}

function Points({ title, points }: { title: string; points: { headline: string; detail: string }[] }) {
  return (
    <div>
      <p className="text-xs font-medium">{title}</p>
      <ul className="mt-0.5 space-y-0.5 text-xs">
        {points.map((p, n) => (
          <li key={n}>
            <details>
              <summary className="cursor-pointer py-1 sm:py-0">{p.headline}</summary>
              <p className="pb-1 pl-3 text-muted-foreground">{p.detail}</p>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
