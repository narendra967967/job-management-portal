// A sample ATS report for the public Resume ATS checker page, drawn like the
// real one (components/ats/ats-report-view.tsx) and marked as a sample. The
// resume, job and numbers are made up.

import { Check, ListChecks, PenLine, Sparkles, Tags, X } from "lucide-react";

export function AtsSampleReport() {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <div className="glass rounded-3xl p-4 sm:p-5" aria-hidden>
      <div className="flex items-center gap-4 rounded-2xl bg-white/75 p-4 ring-1 ring-white/80">
        <span className="relative flex size-20 shrink-0 items-center justify-center">
          <svg viewBox="0 0 72 72" className="absolute inset-0 -rotate-90">
            <circle cx="36" cy="36" r={r} fill="none" strokeWidth="7" className="stroke-muted" />
            <circle cx="36" cy="36" r={r} fill="none" strokeWidth="7" strokeLinecap="round" className="stroke-amber-500" strokeDasharray={c} strokeDashoffset={c * (1 - 0.72)} />
          </svg>
          <span className="text-center leading-none">
            <span className="block text-2xl font-semibold">72</span>
            <span className="text-[10px] text-muted-foreground">of 100</span>
          </span>
        </span>
        <span className="min-w-0">
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
            <Sparkles className="size-3" /> Sample report
          </span>
          <span className="mt-1.5 block text-sm font-semibold">Data Analyst · Brightline</span>
          <span className="mt-1 inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">Decent</span>
          <span className="mt-1 block text-[11px] text-muted-foreground">Job&apos;s keywords found: 9 of 14</span>
        </span>
      </div>

      <p className="mt-4 flex items-center gap-1.5 text-xs font-semibold">
        <ListChecks className="size-3.5 text-primary" /> Fix these first
      </p>
      <div className="mt-2 rounded-xl bg-white/70 p-3 ring-1 ring-white/80">
        <span className="inline-flex rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700">Biggest win</span>
        <p className="mt-1.5 text-xs leading-snug">Your skills sit in a two-column table, so a system may read them out of order. Move them into a simple list.</p>
      </div>

      <p className="mt-4 flex items-center gap-1.5 text-xs font-semibold">
        <Tags className="size-3.5 text-primary" /> Keywords for this job
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {[
          ["SQL", true],
          ["Excel", true],
          ["Tableau", false],
          ["A/B testing", false],
        ].map(([k, ok]) => (
          <span
            key={String(k)}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${ok ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-rose-50 text-rose-700 ring-rose-200"}`}
          >
            {ok ? <Check className="size-3" /> : <X className="size-3" />} {k}
          </span>
        ))}
      </div>

      <p className="mt-4 flex items-center gap-1.5 text-xs font-semibold">
        <PenLine className="size-3.5 text-primary" /> Make these lines stronger
      </p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl bg-rose-50/70 p-2.5 ring-1 ring-rose-100">
          <p className="text-[10px] font-semibold text-rose-700">On your resume</p>
          <p className="mt-0.5 text-[11px] leading-snug">Made weekly sales reports for the team.</p>
        </div>
        <div className="rounded-xl bg-emerald-50/70 p-2.5 ring-1 ring-emerald-100">
          <p className="text-[10px] font-semibold text-emerald-700">Stronger</p>
          <p className="mt-0.5 text-[11px] leading-snug">Built weekly sales reports in SQL that cut review time by [amount].</p>
        </div>
      </div>
    </div>
  );
}
