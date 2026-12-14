"use client";

// One ATS report (docs/ats-reports/spec.md A3): the score, what to fix first,
// where the points are, the job's keywords, what a system could read, and
// weak lines with stronger versions.

import { useEffect } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowLeft, ArrowUpRight, Check, Copy, FileText, ListChecks, Minus, PenLine, RotateCcw, ScanText, Tags, Target, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { toast } from "@/components/ui/toast";
import { AtsRing } from "@/components/ats/ats-ring";
import { ATS_WEIGHTS } from "@/lib/ats-model";
import { atsBand, ATS_REPORTS_PATH, ATS_REPORTS_TITLE, type AtsFix, type AtsKeyword, type AtsReport } from "@/lib/ats-reports/model";
import { atsChanged } from "@/components/ats/use-ats-menu";
import { useMounted } from "@/lib/use-mounted";
import { cn, formatDateTime } from "@/lib/utils";

const LEVELS: Record<AtsFix["level"], { label: string; chip: string; bar: string }> = {
  high: { label: "Biggest win", chip: "border-rose-200 bg-rose-50 text-rose-700", bar: "bg-rose-500" },
  medium: { label: "Worth doing", chip: "border-amber-200 bg-amber-50 text-amber-800", bar: "bg-amber-500" },
  low: { label: "Quick fix", chip: "border-sky-200 bg-sky-50 text-sky-800", bar: "bg-sky-500" },
};

const card = "rounded-2xl border bg-card p-4 shadow-sm md:p-5";

export function AtsReportView({ report: r }: { report: AtsReport }) {
  const mounted = useMounted();
  // Opening it took it off the menu's count.
  useEffect(() => {
    atsChanged();
  }, [r.id]);
  const band = atsBand(r.score);
  const delta = r.previous ? r.score - r.previous.score : null;
  const ranked = [...r.parts].sort((a, b) => b.score - a.score);
  const must = r.keywords.filter((k) => k.must);
  const nice = r.keywords.filter((k) => !k.must);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link href={ATS_REPORTS_PATH} title={`Back to ${ATS_REPORTS_TITLE}`} aria-label={`Back to ${ATS_REPORTS_TITLE}`} className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground hover:text-foreground sm:min-h-0">
        <ArrowLeft className="size-3.5" aria-hidden /> Back
      </Link>

      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-col gap-4 bg-gradient-to-r from-primary/12 via-violet-500/8 to-transparent p-4 sm:flex-row sm:items-center sm:gap-5 md:p-5">
          <AtsRing value={r.score} size={112} big />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold", band.chip)}>{band.word}</span>
              <InfoTip label="About this score">
                It&apos;s our estimate. Every employer&apos;s system is different, so no score can promise an interview. We read the text of your resume only, not its layout or fonts.
              </InfoTip>
            </div>
            <h1 className="mt-1.5 text-xl font-semibold tracking-tight break-words">{r.role}</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {[r.company, mounted ? formatDateTime(r.date) : ""].filter(Boolean).join(" · ")}
            </p>
            <p className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-md border bg-white/70 px-2 py-1 text-xs text-muted-foreground">
              <FileText className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{r.resumeLabel}</span>
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-2 border-t sm:grid-cols-4 [&>div]:border-b sm:[&>div]:border-b-0 [&>div:nth-child(odd)]:border-r sm:[&>div:nth-child(2)]:border-r [&>div:nth-child(n+3)]:border-b-0">
          <Fact label="Since last check">
            {delta === null ? (
              <span className="text-muted-foreground">First report</span>
            ) : (
              <span className={cn("inline-flex items-center gap-1", delta > 0 ? "text-emerald-700" : delta < 0 ? "text-rose-700" : "text-muted-foreground")}>
                {delta > 0 ? <ArrowUpRight className="size-4" aria-hidden /> : delta < 0 ? <ArrowDownRight className="size-4" aria-hidden /> : <Minus className="size-4" aria-hidden />}
                {delta > 0 ? `+${delta}` : delta} {Math.abs(delta) === 1 ? "point" : "points"}
              </span>
            )}
          </Fact>
          <Fact label="Job's keywords found">
            {r.keywords.filter((k) => k.found).length} of {r.keywords.length}
          </Fact>
          <Fact label="Strongest">{ranked[0].label}</Fact>
          <Fact label="Work on">{ranked[ranked.length - 1].label}</Fact>
        </dl>
      </section>

      <section className={card}>
        <Heading icon={ListChecks} text="Fix these first" />
        <ol className="mt-3 space-y-2.5">
          {r.fixes.map((f, i) => (
            <li key={f.title} className="relative overflow-hidden rounded-xl border bg-white/60 py-3 pr-3 pl-4">
              <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", LEVELS[f.level].bar)} />
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm font-semibold">
                  {i + 1}. {f.title}
                </span>
                <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", LEVELS[f.level].chip)}>{LEVELS[f.level].label}</span>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{f.detail}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Heading icon={Target} text="Where your points come from" />
          {r.previous && (
            <ul className="flex items-center gap-3 text-[11px] text-muted-foreground" aria-label="Legend">
              <li className="flex items-center gap-1.5">
                <span className="h-2 w-4 rounded-full bg-slate-400" aria-hidden /> This check
              </li>
              <li className="flex items-center gap-1.5">
                <span className="h-3 w-0.5 rounded-full bg-slate-700" aria-hidden /> Last check
              </li>
            </ul>
          )}
        </div>
        <ul className="mt-4 space-y-3.5">
          {r.parts.map((p) => {
            const last = r.previous?.parts[p.key];
            return (
              <li key={p.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[13rem_minmax(0,1fr)_3.5rem]">
                <span className="text-sm">
                  {p.label} <span className="text-xs whitespace-nowrap text-muted-foreground">{ATS_WEIGHTS[p.key].weight}% of score</span>
                </span>
                <span className="text-right text-sm font-semibold tabular-nums sm:order-3">{p.score}</span>
                <span className="relative col-span-2 h-2.5 rounded-full bg-muted sm:order-2 sm:col-span-1" role="img" aria-label={`${p.label}: ${p.score} out of 100${last === undefined ? "" : `, ${last} last time`}`}>
                  <span className={cn("absolute inset-y-0 left-0 rounded-full", atsBand(p.score).fill)} style={{ width: `${p.score}%` }} />
                  {last !== undefined && <span className="absolute -inset-y-0.5 w-0.5 rounded-full bg-slate-700" style={{ left: `calc(${last}% - 1px)` }} />}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className={card}>
        <div className="flex items-center gap-1.5">
          <Heading icon={Tags} text="Keywords for this job" />
          <InfoTip label="About keywords">Add a missing one only if it&apos;s true for you. The interviewer will ask about it.</InfoTip>
        </div>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <Keywords title="The job asks for" items={must} />
          <Keywords title="Nice to have" items={nice} />
        </div>
      </section>

      <section className={card}>
        <Heading icon={ScanText} text="What a system can read" />
        <div className="mt-3 grid gap-x-6 gap-y-4 md:grid-cols-2">
          <dl className="divide-y rounded-xl border bg-white/60">
            {r.contact.map((c) => (
              <div key={c.label} className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm">
                <Mark ok={!!c.value} />
                <dt className="w-20 shrink-0 text-muted-foreground">{c.label}</dt>
                <dd className={cn("min-w-0 break-words", c.value ? "font-medium" : "text-rose-700")}>{c.value ?? "Not found"}</dd>
              </div>
            ))}
          </dl>
          <ul className="divide-y rounded-xl border bg-white/60">
            {r.sections.map((s) => (
              <li key={s.label} className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm">
                <Mark ok={s.found} />
                <span className={s.found ? "font-medium" : "text-rose-700"}>{s.found ? `${s.label} section` : `No ${s.label} section`}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">{r.words.toLocaleString("en-IN")} words. Between 400 and 900 is a good length.</p>
      </section>

      {r.rewrites.length > 0 && (
        <section className={card}>
          <div className="flex items-center gap-1.5">
            <Heading icon={PenLine} text="Make these lines stronger" />
            <InfoTip label="About the brackets">We never make up facts about you. Put your own details where you see brackets.</InfoTip>
          </div>
          <ul className="mt-3 space-y-3">
            {r.rewrites.map((w) => (
              <li key={w.before} className="overflow-hidden rounded-xl border">
                <div className="grid md:grid-cols-2">
                  <div className="bg-rose-50/60 p-3">
                    <p className="text-[11px] font-semibold text-rose-700">On your resume</p>
                    <p className="mt-1 text-sm leading-relaxed">{w.before}</p>
                  </div>
                  <div className="border-t bg-emerald-50/60 p-3 md:border-t-0 md:border-l">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold text-emerald-700">Stronger</p>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="-my-1"
                        aria-label="Copy the stronger line"
                        onClick={() =>
                          void navigator.clipboard
                            .writeText(w.after)
                            .then(() => toast.success("Copied"))
                            .catch(() => toast.error("Couldn't copy"))
                        }
                      >
                        <Copy className="size-3.5" aria-hidden /> Copy
                      </Button>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed">
                      {w.after.split(/(\[[^\]]+\])/).map((bit, i) =>
                        bit.startsWith("[") ? (
                          <mark key={i} className="rounded bg-amber-100 px-1 text-amber-900">
                            {bit}
                          </mark>
                        ) : (
                          bit
                        ),
                      )}
                    </p>
                  </div>
                </div>
                <p className="border-t bg-white/60 px-3 py-2 text-xs text-muted-foreground">{w.why}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Link href={`${ATS_REPORTS_PATH}?again=${r.id}`} className={cn(buttonVariants({ variant: "action", size: "lg" }), "w-full sm:w-auto")}>
        <RotateCcw className="size-4" aria-hidden /> Check an updated resume
      </Link>
    </div>
  );
}

function Heading({ icon: Icon, text }: { icon: typeof Target; text: string }) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-semibold">
      <Icon className="size-4 text-primary" aria-hidden /> {text}
    </h2>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="px-4 py-3">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold">{children}</dd>
    </div>
  );
}

function Mark({ ok }: { ok: boolean }) {
  return <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full", ok ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700")}>{ok ? <Check className="size-3.5" aria-label="Found" /> : <X className="size-3.5" aria-label="Missing" />}</span>;
}

function Keywords({ title, items }: { title: string; items: AtsKeyword[] }) {
  const sorted = [...items].sort((a, b) => Number(a.found) - Number(b.found));
  return (
    <div className="rounded-xl border bg-white/60 p-3">
      <p className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold">{title}</span>
        <span className="text-muted-foreground tabular-nums">
          {items.filter((k) => k.found).length} of {items.length} found
        </span>
      </p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {sorted.map((k) => (
          <li key={k.term} className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs font-medium", k.found ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-dashed border-amber-400 bg-amber-50 text-amber-900")}>
            {k.found ? <Check className="size-3" aria-label="Found:" /> : <X className="size-3" aria-label="Missing:" />}
            {k.term}
          </li>
        ))}
      </ul>
    </div>
  );
}
