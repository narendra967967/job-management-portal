// The picture beside the Home page headline: a small version of the leads board,
// with the two things that happen around a job (its ATS score, and an
// interview to practice for) floating on it. Made-up jobs and companies.

import { CalendarClock, ScanSearch, Sparkles } from "lucide-react";

const BOARD: { label: string; count: number; cards: { role: string; co: string; score?: string }[] }[] = [
  { label: "New", count: 5, cards: [{ role: "Senior Product Manager", co: "Acme Corp", score: "92" }, { role: "Growth Marketer", co: "Nimbus" }] },
  { label: "Applied", count: 3, cards: [{ role: "UX Designer", co: "Pixela", score: "85" }, { role: "Data Analyst", co: "Corewave" }] },
  { label: "Interview", count: 1, cards: [{ role: "Backend Engineer", co: "Flowbase", score: "88" }] },
];

export function HomeHeroVisual({ interviews }: { interviews: boolean }) {
  return (
    <div className="relative pb-8 sm:pb-6" aria-hidden>
      <div className="glass rounded-3xl p-3">
        <div className="rounded-2xl bg-white/40 p-3">
          <div className="flex items-center justify-between px-1 pb-2.5">
            <p className="text-sm font-semibold">Your job search</p>
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">9 active</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {BOARD.map((col) => (
              <div key={col.label} className="min-w-0 rounded-xl bg-white/45 p-1.5">
                <div className="flex items-center justify-between px-1 pb-1.5">
                  <span className="truncate text-[11px] font-medium text-muted-foreground">{col.label}</span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">{col.count}</span>
                </div>
                <div className="space-y-1.5">
                  {col.cards.map((c) => (
                    <div key={c.role} className="glass-strong rounded-lg p-2">
                      <p className="truncate text-[11px] leading-tight font-medium">{c.role}</p>
                      <p className="truncate text-[10px] text-muted-foreground">{c.co}</p>
                      {c.score && (
                        <span className="mt-1.5 inline-flex items-center gap-0.5 rounded-full bg-[oklch(0.93_0.045_192)] px-1.5 py-0.5 text-[9px] font-semibold text-[oklch(0.42_0.11_192)]">
                          <Sparkles className="size-2.5" /> Fit {c.score}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="glass-strong absolute -bottom-1 left-3 flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 sm:-left-5">
        <span className="flex size-9 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <ScanSearch className="size-4" />
        </span>
        <span className="text-xs leading-tight">
          <span className="block font-semibold">ATS score 82, Strong</span>
          <span className="text-muted-foreground">2 keywords to add</span>
        </span>
      </div>
      {interviews && (
        <div className="glass-strong absolute -top-4 right-3 hidden items-center gap-2.5 rounded-2xl px-3.5 py-2.5 sm:flex sm:-right-4">
          <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary">
            <CalendarClock className="size-4" />
          </span>
          <span className="text-xs leading-tight">
            <span className="block font-semibold">Interview on Friday</span>
            <span className="text-muted-foreground">Practice it first</span>
          </span>
        </div>
      )}
    </div>
  );
}
