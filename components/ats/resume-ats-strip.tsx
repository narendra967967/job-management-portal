"use client";

// The ATS row under each resume in Settings → Resumes: its newest score, and the
// way to the check.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ScanSearch } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { latestAtsScoresAction } from "@/actions/ats-reports";
import { atsBand, ATS_REPORTS_PATH } from "@/lib/ats-reports/model";
import { cn } from "@/lib/utils";

export type LatestScores = Awaited<ReturnType<typeof latestAtsScoresAction>>;

export function useLatestAtsScores(): LatestScores {
  const [scores, setScores] = useState<LatestScores>({});
  useEffect(() => {
    latestAtsScoresAction()
      .then(setScores)
      .catch(() => {});
  }, []);
  return scores;
}

export function ResumeAtsStrip({ resumeId, hasText, scores }: { resumeId: string; hasText: boolean; scores: LatestScores }) {
  const last = scores[resumeId];
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t pt-2.5 text-xs">
      <ScanSearch className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="font-medium">ATS score</span>
      {last && (
        <Link href={`${ATS_REPORTS_PATH}/${last.id}`} className="inline-flex min-h-11 min-w-0 items-center gap-1.5 hover:underline sm:min-h-8">
          <span className={cn("rounded-full border px-2 py-0.5 font-semibold tabular-nums", atsBand(last.score).chip)}>{last.score}</span>
          <span className="truncate text-muted-foreground">for {last.role}</span>
        </Link>
      )}
      {hasText ? (
        <Link href={`${ATS_REPORTS_PATH}?resume=${resumeId}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "ml-auto bg-white/50")}>
          {last ? "Check again" : "Check ATS score"}
        </Link>
      ) : (
        <span className="text-muted-foreground">Add this resume&apos;s text with the résumé-text button to check it.</span>
      )}
    </div>
  );
}
