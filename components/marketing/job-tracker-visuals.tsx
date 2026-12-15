// Pictures for the public Job tracker page, drawn like the app's own screens.
// Every job, company and person in them is made up.

import { BellRing, CalendarClock, Camera, Check, ClipboardPaste, Mail, Sparkles, Star, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

const STAGES: { label: string; tone: string; cards: { role: string; co: string; top?: boolean; fit?: number }[] }[] = [
  { label: "New", tone: "bg-sky-400", cards: [{ role: "Business Analyst", co: "Corewave" }, { role: "Growth Marketer", co: "Nimbus" }] },
  { label: "Shortlisted", tone: "bg-violet-400", cards: [{ role: "Product Lead", co: "Acme Corp", top: true, fit: 86 }] },
  { label: "Applied", tone: "bg-amber-400", cards: [{ role: "UX Designer", co: "Pixela", fit: 81 }, { role: "Data Analyst", co: "Brightline" }] },
  { label: "Interview", tone: "bg-emerald-400", cards: [{ role: "Backend Engineer", co: "Flowbase", fit: 88 }] },
];

/** The board, one column per stage, with a Top Choice. */
export function TrackerBoardMock() {
  return (
    <div className="glass rounded-3xl p-3" aria-hidden>
      <div className="rounded-2xl bg-white/40 p-3">
        <div className="flex items-center justify-between px-1 pb-2.5">
          <p className="text-sm font-semibold">My jobs</p>
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">6 active</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STAGES.map((col) => (
            <div key={col.label} className="min-w-0 rounded-xl bg-white/45 p-1.5">
              <div className="flex items-center gap-1.5 px-1 pb-1.5">
                <span className={cn("size-2 shrink-0 rounded-full", col.tone)} />
                <span className="truncate text-[11px] font-medium text-muted-foreground">{col.label}</span>
              </div>
              <div className="space-y-1.5">
                {col.cards.map((c) => (
                  <div key={c.role} className={cn("rounded-lg p-2", c.top ? "bg-amber-50 ring-1 ring-amber-300" : "glass-strong")}>
                    <p className="flex items-center gap-1 text-[11px] leading-tight font-medium">
                      <span className="truncate">{c.role}</span>
                      {c.top && <Star className="size-3 shrink-0 fill-amber-400 text-amber-500" />}
                    </p>
                    <p className="truncate text-[10px] text-muted-foreground">{c.co}</p>
                    {c.fit && (
                      <span className="mt-1.5 inline-flex items-center gap-0.5 rounded-full bg-[oklch(0.93_0.045_192)] px-1.5 py-0.5 text-[9px] font-semibold text-[oklch(0.42_0.11_192)]">
                        <Sparkles className="size-2.5" /> Fit {c.fit}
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
  );
}

/** New jobs arriving from alerts, plus the two ways to add any other job. */
export function AlertsMock() {
  const jobs = [
    { role: "Junior Data Analyst", co: "Brightline", when: "Today" },
    { role: "Marketing Associate", co: "Nimbus", when: "Today" },
    { role: "Software Engineer I", co: "Flowbase", when: "Yesterday" },
  ];
  return (
    <div className="glass rounded-3xl p-4 sm:p-5" aria-hidden>
      <p className="flex items-center gap-2 text-sm font-semibold">
        <Mail className="size-4 text-primary" /> New from your job alerts
      </p>
      <ul className="mt-3 space-y-2">
        {jobs.map((j) => (
          <li key={j.role} className="flex items-center justify-between gap-3 rounded-xl bg-white/70 px-3 py-2.5 ring-1 ring-white/80">
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{j.role}</span>
              <span className="block truncate text-xs text-muted-foreground">{j.co}</span>
            </span>
            <span className="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 ring-1 ring-sky-200">{j.when}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <span className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary/30 bg-white/50 px-2 py-2.5 text-xs font-medium text-primary">
          <ClipboardPaste className="size-3.5" /> Paste a post
        </span>
        <span className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary/30 bg-white/50 px-2 py-2.5 text-xs font-medium text-primary">
          <Camera className="size-3.5" /> Add a screenshot
        </span>
      </div>
    </div>
  );
}

/** A job summed up, with its fit score and the keywords to add. */
export function FitMock() {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="glass rounded-3xl p-4 sm:p-5" aria-hidden>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">Product Manager</p>
          <p className="text-xs text-muted-foreground">Acme Corp · Bengaluru · Hybrid</p>
        </div>
        <span className="relative flex size-16 shrink-0 items-center justify-center">
          <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90">
            <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-muted" />
            <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" strokeLinecap="round" className="stroke-emerald-500" strokeDasharray={c} strokeDashoffset={c * (1 - 0.86)} />
          </svg>
          <span className="text-center leading-none">
            <span className="block text-base font-semibold">86</span>
            <span className="text-[9px] text-muted-foreground">fit</span>
          </span>
        </span>
      </div>
      <p className="mt-3 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">The role in short</p>
      <ul className="mt-1.5 space-y-1 text-xs">
        {["Own the roadmap for the payments app", "Work with design and 6 engineers", "3+ years in product, fintech a plus"].map((t) => (
          <li key={t} className="flex gap-1.5">
            <Check className="mt-0.5 size-3 shrink-0 text-emerald-600" /> {t}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Not on your resume yet</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {["A/B testing", "SQL", "Stakeholder management"].map((k) => (
          <span key={k} className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200">
            {k}
          </span>
        ))}
      </div>
    </div>
  );
}

/** A contact on the job and the to-dos that keep follow-ups on time. */
export function FollowUpMock() {
  return (
    <div className="glass rounded-3xl p-4 sm:p-5" aria-hidden>
      <div className="flex items-center gap-3 rounded-2xl bg-white/70 p-3 ring-1 ring-white/80">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <UserRound className="size-4" />
        </span>
        <span className="min-w-0 text-xs leading-tight">
          <span className="block text-sm font-semibold">Priya Nair</span>
          <span className="text-muted-foreground">Recruiter · Pixela</span>
        </span>
        <span className="ml-auto shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">Message sent</span>
      </div>
      <p className="mt-4 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">To-do</p>
      <ul className="mt-2 space-y-2">
        {[
          { t: "Follow up with Priya at Pixela", when: "Today", tone: "bg-primary/10 text-primary" },
          { t: "Send thank-you note to Flowbase", when: "Overdue", tone: "bg-rose-50 text-rose-700 ring-1 ring-rose-200" },
          { t: "Practice for Backend Engineer", when: "Thursday", tone: "bg-muted text-muted-foreground" },
        ].map((x) => (
          <li key={x.t} className="flex items-center gap-2.5 rounded-xl bg-white/60 px-3 py-2 text-xs">
            <BellRing className="size-3.5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1 truncate">{x.t}</span>
            <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium", x.tone)}>{x.when}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One job's story when it goes quiet: active, a warning, then the Archive, and back. */
export function QuietJobStory() {
  const steps = [
    { label: "Active", card: "glass-strong", chip: null as React.ReactNode, note: "Shortlisted 10 days ago" },
    {
      label: "Gone quiet",
      card: "border-2 border-slate-300 bg-white/70",
      chip: (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
          <CalendarClock className="size-3" /> Stale in 3 days
        </span>
      ),
      note: "Its card warns you first",
    },
    {
      label: "In your Archive",
      card: "border border-dashed border-slate-300 bg-white/40 opacity-80",
      chip: (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
          <Check className="size-3" /> Nothing deleted
        </span>
      ),
      note: "Do anything on it and it's back",
    },
  ];
  return (
    <ol className="relative space-y-4" aria-hidden>
      <span className="absolute top-6 bottom-6 left-[0.6rem] w-px border-l-2 border-dotted border-primary/25" />
      {steps.map((s) => (
        <li key={s.label} className="relative flex gap-4">
          <span className="relative z-10 mt-5 size-5 shrink-0 rounded-full border-4 border-white bg-primary/60 shadow-sm" />
          <div className="min-w-0 flex-1">
            <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{s.label}</p>
            <div className={cn("rounded-2xl p-3.5", s.card)}>
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0">
                  <span className="block text-sm font-medium">Data Analyst</span>
                  <span className="block text-xs text-muted-foreground">Brightline · {s.note}</span>
                </span>
                {s.chip}
              </div>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** A job at the Interview stage: its date, the practice to-do and the practice score. */
export function InterviewTileVisual() {
  return (
    <div className="space-y-2.5" aria-hidden>
      <div className="rounded-2xl bg-white/80 p-3.5 shadow-sm ring-1 ring-white/80">
        <div className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span className="block text-sm font-semibold">Backend Engineer</span>
            <span className="block text-xs text-muted-foreground">Flowbase</span>
          </span>
          <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">Interview</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
            <CalendarClock className="size-3" /> Friday, 11:00 AM
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-[oklch(0.93_0.045_192)] px-2 py-0.5 text-[11px] font-semibold text-[oklch(0.42_0.11_192)]">
            Practiced · 78 ↑ 12%
          </span>
        </div>
      </div>
      <div className="flex items-center gap-2.5 rounded-xl bg-white/60 px-3 py-2 text-xs">
        <BellRing className="size-3.5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1 truncate">Practice for Backend Engineer</span>
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">Thursday</span>
      </div>
    </div>
  );
}

/** The notepad open beside a job post. */
export function NotesVisual() {
  return (
    <div className="relative h-40" aria-hidden>
      <div className="absolute inset-y-0 left-0 w-[70%] rounded-2xl bg-white/60 p-3 ring-1 ring-white/80">
        <span className="block h-2.5 w-2/3 rounded-full bg-slate-300/80" />
        <span className="mt-2 block h-2 w-1/3 rounded-full bg-slate-200" />
        {[90, 75, 85, 60, 80].map((w, i) => (
          <span key={i} className="mt-2.5 block h-1.5 rounded-full bg-slate-200" style={{ width: `${w}%` }} />
        ))}
      </div>
      <div className="absolute top-4 right-0 w-[55%] rounded-2xl bg-white p-3 shadow-lg shadow-primary/10 ring-1 ring-primary/15">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold">
          <span className="size-1.5 rounded-full bg-primary" /> My notes
        </p>
        <ul className="mt-2 space-y-1 text-[11px] leading-snug text-muted-foreground">
          <li>Ask about the team size</li>
          <li>Mention the payments project</li>
          <li>Salary range: check first</li>
        </ul>
      </div>
    </div>
  );
}
