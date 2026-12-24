import { Briefcase, CheckCircle2, CircleDashed } from "lucide-react";
import { fitBand } from "@/lib/fit";
import type { JobFit } from "@/lib/mock-interviews/model";
import { cn } from "@/lib/utils";

/**
 * How the resume fits the job, from the job brief read before the questions were
 * written (JD-first questions). Used by the candidate's report and the admin view.
 */
export function JobFitCard({ fit, title = "How your resume fits this job" }: { fit: JobFit | null; title?: string }) {
  if (!fit) return null;
  if (!fit.fromJd)
    return (
      <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground [overflow-wrap:anywhere] md:p-5">
        No job description was given, so the questions were about the role in general. Add one next time for questions about that exact job.
      </p>
    );
  if (fit.fitScore === null) return null;
  const band = fitBand(fit.fitScore);
  const shown = fit.requirements.filter((r) => r.resume !== "missing");
  // Must-haves first: those matter most to prepare.
  const prepare = fit.requirements.filter((r) => r.resume === "missing").sort((a, b) => Number(b.must) - Number(a.must));

  return (
    // Long words (a web address in a requirement) wrap instead of pushing the page sideways (JF-6).
    <section className="min-w-0 rounded-2xl border bg-card p-4 [overflow-wrap:anywhere] md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10">
            <Briefcase className="size-4 text-primary" aria-hidden />
          </span>
          {title}
        </h2>
        <p className="flex items-center gap-2">
          <span className="text-2xl font-semibold tabular-nums">{fit.fitScore}</span>
          <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", band.chip)}>{band.label}</span>
        </p>
      </div>
      {fit.fitSummary && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{fit.fitSummary}</p>}

      <div className="mt-3 grid gap-3 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
        <FitList title="Your resume shows" icon={CheckCircle2} items={shown} empty="Nothing the job asks for yet." />
        <FitList title="To prepare" icon={CircleDashed} items={prepare} empty="Nothing missing: your resume covers what the job asks." />
      </div>
    </section>
  );
}

function FitList({
  title,
  icon: Icon,
  items,
  empty,
}: {
  title: string;
  icon: typeof CheckCircle2;
  items: JobFit["requirements"];
  empty: string;
}) {
  return (
    <div className="min-w-0 rounded-xl border p-3">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold">
        <Icon className="size-3.5 text-muted-foreground" aria-hidden />
        {title}
      </h3>
      {items.length ? (
        <ul className="mt-2 space-y-2">
          {items.map((r) => (
            <li key={r.id} className="text-sm">
              <p className="flex flex-wrap items-center gap-1.5 font-medium">
                {r.need}
                {r.must && <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-normal text-muted-foreground">Must-have</span>}
                {r.resume === "partly" && <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-normal text-muted-foreground">In part</span>}
              </p>
              {r.note && <p className="text-xs leading-relaxed text-muted-foreground">{r.note}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">{empty}</p>
      )}
    </div>
  );
}
