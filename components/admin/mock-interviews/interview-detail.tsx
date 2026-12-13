"use client";

// One AI interview for admin: what was said and how much, what it cost and why,
// the report, the conversation, the candidate's papers and the event log.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Gift, Mic, User } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { TableBox } from "@/components/admin/ui/data-table";
import { TokenCount } from "@/components/admin/ui/token-count";
import { GiveBackDialog, STATUS, canGiveBack, payText, profitTone, scoreTone, whole } from "@/components/admin/mock-interviews/session-bits";
import { InfoTip } from "@/components/ui/info-tip";
import { clockLabel, costOf, exact, profitOf, type AdminSession, type AdminSessionDetail } from "@/lib/mock-interviews/admin-model";
import { METRICS, scoreBand, type ReportPoint } from "@/lib/mock-interviews/model";
import { VOICE_PROVIDERS } from "@/lib/mock-interviews/voices";
import { useMounted } from "@/lib/use-mounted";
import { cn, formatDateTime } from "@/lib/utils";

const EVENT_DOT: Record<string, string> = {
  start: "bg-primary",
  plan_check: "bg-primary/60",
  spoken: "bg-primary/60",
  welcome: "bg-sky-300",
  close: "bg-sky-300",
  question: "bg-sky-500",
  answer: "bg-emerald-500",
  followup: "bg-violet-500",
  disconnect: "bg-amber-500",
  voice_missed: "bg-amber-500",
  resume: "bg-teal-500",
  wrapup: "bg-amber-400",
  end: "bg-foreground/60",
  evaluation: "bg-primary",
  error: "bg-destructive",
};

const MESSAGE_LABEL: Record<string, string> = { welcome: "Welcome", follow_up: "Follow-up", close: "Their questions", closing: "Goodbye" };

const TABS = { numbers: "Words and cost", report: "Report", conversation: "Conversation", papers: "Resume and job", events: "Event log" } as const;
type Tab = keyof typeof TABS;

export function InterviewDetail({ detail: d }: { detail: AdminSessionDetail }) {
  const router = useRouter();
  const mounted = useMounted();
  const s = d.session;
  const [tab, setTab] = useState<Tab>("numbers");
  const [giving, setGiving] = useState<AdminSession | null>(null);
  const profit = profitOf(s);
  const facts: [string, React.ReactNode][] = [
    ["Kind", `${s.category}, ${s.difficulty}`],
    ["Industry", d.industry],
    ...(d.company ? ([["Company", d.company]] as [string, string][]) : []),
    ["Topics", d.topics.length ? d.topics.join(", ") : "Whole role"],
    ["Started", mounted ? formatDateTime(s.startedAt) : ""],
    ...(d.endedAt ? ([["Ended", mounted ? formatDateTime(d.endedAt) : ""]] as [string, string][]) : []),
    ["Time away", d.awaySeconds ? clockLabel(d.awaySeconds) : "None"],
    ["Answers", s.spoken ? "Spoken" : "Typed"],
    ...(s.voice.missed ? ([["Voice failed", `${s.voice.missed} ${s.voice.missed === 1 ? "message" : "messages"}; the browser's voice said ${s.voice.missed === 1 ? "it" : "them"}`]] as [string, string][]) : []),
    ["Paid by", payText(s) + (d.planName && s.payment.kind === "plan" ? `: ${d.planName}` : "")],
    ["AI model", d.model ?? "–"],
    [
      "Session",
      <span key="id" className="font-mono text-xs break-all">
        {s.id}
      </span>,
    ],
    ...(s.credited ? ([["Given back", s.credited.note]] as [string, string][]) : []),
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <Link
        href="/jmp-admin/mock-interviews/ai"
        title="Back to AI interview sessions"
        aria-label="Back to AI interview sessions"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground sm:min-h-9"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Back
      </Link>

      <section className="rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
              {s.role}
              <Badge variant={STATUS[s.status].variant}>{STATUS[s.status].label}</Badge>
            </h2>
            <p className="mt-0.5 text-sm break-words text-muted-foreground">
              {s.user.name}, {s.user.email}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canGiveBack(s) && (
              <Button variant="outline" size="sm" className="h-11 sm:h-8" onClick={() => setGiving(s)}>
                <Gift className="size-4" aria-hidden /> Give interview back
              </Button>
            )}
            <Link href={`/jmp-admin/users?q=${encodeURIComponent(s.user.email)}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-11 sm:h-8")}>
              <User className="size-4" aria-hidden /> View user
            </Link>
          </div>
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {facts.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="break-words">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Score" value={s.score === null ? "–" : `${s.score} / 100`} tone={s.score === null ? "" : scoreTone(s.score)} />
        <Stat label="Time used" value={`${clockLabel(s.usedSeconds)} of ${s.durationMin}:00`} />
        <Stat label="Questions" value={String(s.questions)} />
        <Stat label="Cost" value={exact(costOf(s))} />
        <Stat
          label="Income"
          value={s.incomePaise === null ? "In the plan" : exact(s.incomePaise)}
          note={s.payment.kind === "pack" ? "This credit's share of its package, before GST." : s.payment.kind === "paid" ? "What was paid, before GST." : undefined}
        />
        <Stat label="Profit" value={profit === null ? "–" : exact(profit)} tone={profit === null ? "" : profitTone(profit)} />
      </div>

      <section className="overflow-hidden rounded-2xl border border-primary/20 !bg-white shadow-2xl ring-1 shadow-primary/20 ring-primary/5">
        <div role="tablist" aria-label="Interview details" className="flex gap-1 overflow-x-auto border-b bg-primary/5 px-3 py-2 sm:px-4">
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              id={`tab-${t}`}
              aria-selected={tab === t}
              aria-controls="interview-panel"
              onClick={() => setTab(t)}
              className={cn(
                "min-h-11 shrink-0 rounded-lg px-3 text-sm whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                tab === t ? "bg-primary font-medium text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {TABS[t]}
            </button>
          ))}
        </div>
        <div role="tabpanel" id="interview-panel" aria-labelledby={`tab-${tab}`} className="p-4 sm:p-5">
          {tab === "numbers" ? (
            <Numbers d={d} />
          ) : tab === "events" ? (
            <Events d={d} />
          ) : !d.over ? (
            <Empty>This opens once the interview is over.</Empty>
          ) : tab === "report" ? (
            <Report d={d} />
          ) : tab === "conversation" ? (
            <Conversation d={d} />
          ) : (
            <Papers d={d} />
          )}
        </div>
      </section>

      <GiveBackDialog
        session={giving}
        onClose={() => setGiving(null)}
        onDone={() => {
          setGiving(null);
          router.refresh();
        }}
      />
    </div>
  );
}

/* ---------------- words and cost ---------------- */

function Numbers({ d }: { d: AdminSessionDetail }) {
  const s = d.session;
  const { interviewer, candidate } = s.said;
  const name = VOICE_PROVIDERS[0].name;
  const { per1kPaise, gstPercent } = d.voicePrice;
  const perMinute = (n: number) => (s.usedSeconds >= 60 ? whole(n / (s.usedSeconds / 60)) : "–");
  const kept = d.steps.length > 0;
  const rows = kept
    ? d.steps.map((x) => ({ ...x, name: x.label, calls: x.calls as number | null }))
    : [
        { name: "AI: plan, replies and report", calls: null, failed: 0, tokensIn: s.tokensIn, tokensOut: s.tokensOut, chars: 0, paise: s.aiPaise },
        ...(s.voice.paise ? [{ name: "Interviewer's voice", calls: null, failed: 0, tokensIn: 0, tokensOut: 0, chars: s.voice.chars, paise: s.voice.paise }] : []),
      ];
  return (
    <div className="space-y-5">
      <section>
        <Head>Words and characters</Head>
        <TableBox minWidth={330}>
          <thead>
            <HeadRow cells={["", "Words", "Characters", "Words a minute"]} />
          </thead>
          <tbody className="tabular-nums">
            <Row cells={["Interviewer", whole(interviewer.words), whole(interviewer.chars), perMinute(interviewer.words)]} />
            <Row cells={["Candidate", whole(candidate.words), whole(candidate.chars), perMinute(candidate.words)]} />
            <Row
              bold
              cells={["Total", whole(interviewer.words + candidate.words), whole(interviewer.chars + candidate.chars), perMinute(interviewer.words + candidate.words)]}
            />
          </tbody>
        </TableBox>
      </section>

      {s.voice.chars > 0 && (
        <section>
          <Head
            info={`${name} charges for each character, spaces included, and doesn't round up to the next 1,000. This can differ a little from the interviewer's total above: spaces between two parts of a message aren't sent, a question heard again after a reload is charged again, and one the voice missed isn't charged.`}
          >
            {`${name} calculation`}
          </Head>
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm tabular-nums">
            <p className="break-words">
              {whole(s.voice.chars)} characters ÷ 1,000 × {exact(per1kPaise)} = <strong>{exact(s.voice.paise)}</strong>
            </p>
            <p className="mt-1.5 break-words">
              {exact(s.voice.paise)} + {gstPercent}% GST ({exact(s.voice.gstPaise)}) = <strong>{exact(s.voice.paise + s.voice.gstPaise)}</strong>
            </p>
          </div>
        </section>
      )}

      <section>
        <Head info={kept ? undefined : "The cost of each step is kept for interviews since December 13, 2026, until the AI usage log is cleared (Settings → Data retention)."}>Cost by step</Head>
        <TableBox minWidth={540}>
          <thead>
            <HeadRow cells={["Step", "Calls", "Tokens in", "Tokens out", "Characters", "Cost"]} />
          </thead>
          <tbody className="tabular-nums">
            {rows.map((r) => (
              <Row
                key={r.name}
                cells={[
                  r.name,
                  r.calls === null ? "–" : `${r.calls}${r.failed ? ` (${r.failed} failed)` : ""}`,
                  r.tokensIn ? <TokenCount key="i" value={r.tokensIn} /> : "–",
                  r.tokensOut ? <TokenCount key="o" value={r.tokensOut} /> : "–",
                  r.chars ? whole(r.chars) : "–",
                  exact(r.paise),
                ]}
              />
            ))}
            {s.voice.gstPaise > 0 && <Row cells={["GST on the voice", "", "", "", "", exact(s.voice.gstPaise)]} />}
            <Row bold cells={["Total", "", "", "", "", exact(costOf(s))]} />
          </tbody>
        </TableBox>
      </section>
    </div>
  );
}

/* ---------------- report ---------------- */

function Report({ d }: { d: AdminSessionDetail }) {
  const r = d.report;
  if (!r)
    return (
      <Empty>
        {d.session.status === "failed" ? "There were no answers to score, so there's no report." : d.session.reportFailed ? "Every try at writing this report failed." : "The report isn't written yet."}
      </Empty>
    );
  return (
    <div className="space-y-5">
      <section className="rounded-xl border bg-card p-4">
        <p className={cn("text-lg font-semibold", scoreTone(r.overall))}>
          {r.overall} / 100 <span className="text-sm font-medium">{scoreBand(r.overall)}</span>
        </p>
        <ul className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {METRICS.map((m) => (
            <li key={m.key} className="text-sm">
              <span className="flex justify-between gap-3">
                {m.label}
                <span className="tabular-nums">{r.scores[m.key]} / 10</span>
              </span>
              <span className="mt-1 block h-2 rounded-full bg-muted" aria-hidden>
                <span className="block h-full rounded-full bg-primary" style={{ width: `${r.scores[m.key] * 10}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </section>
      <div className="grid gap-5 lg:grid-cols-2">
        <Points title="Strengths" points={r.writing.strengths} />
        <Points title="To improve" points={r.writing.improvements} />
      </div>
      <Pairs title="Answers that fell short" items={r.writing.missed.map((m) => ({ question: m.question, headline: m.headline, text: m.note }))} />
      <Pairs title="Better answers" items={r.writing.betterAnswers.map((b) => ({ question: b.question, text: b.answer }))} />
      <Points title="Next steps" points={r.writing.nextSteps} />
    </div>
  );
}

function Points({ title, points }: { title: string; points: ReportPoint[] }) {
  if (!points.length) return null;
  return (
    <section>
      <Head>{title}</Head>
      <ul className="space-y-2">
        {points.map((p, i) => (
          <li key={i} className="rounded-xl border bg-card p-3 text-sm">
            <p className="font-medium">{p.headline}</p>
            <p className="mt-0.5 text-muted-foreground">{p.detail}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Pairs({ title, items }: { title: string; items: { question: string; headline?: string; text: string }[] }) {
  if (!items.length) return null;
  return (
    <section>
      <Head>{title}</Head>
      <ul className="space-y-2">
        {items.map((m, i) => (
          <li key={i} className="rounded-xl border bg-card p-3 text-sm">
            <p className="text-muted-foreground">{m.question}</p>
            {m.headline && <p className="mt-1 font-medium">{m.headline}</p>}
            <p className="mt-1 whitespace-pre-line">{m.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------------- conversation, papers, events ---------------- */

function Conversation({ d }: { d: AdminSessionDetail }) {
  if (!d.messages.length) return <Empty>Nothing was said.</Empty>;
  return (
    <ol className="space-y-3" aria-label="Conversation">
      {d.messages.map((m) => {
        const them = m.from === "candidate";
        const label = them ? "" : m.kind === "question" && m.questionNo ? `Question ${m.questionNo}` : (MESSAGE_LABEL[m.kind] ?? "");
        return (
          <li key={m.id} className={cn("max-w-[92%] rounded-xl border p-3 text-sm sm:max-w-[80%]", them ? "ml-auto bg-primary/5" : "bg-card")}>
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{them ? d.session.user.name : "Interviewer"}</span>
              {label && <span>{label}</span>}
              <span className="tabular-nums">{clockLabel(m.clockSeconds)}</span>
              {m.spoken && (
                <span className="inline-flex items-center gap-0.5">
                  <Mic className="size-3" aria-hidden /> spoken
                </span>
              )}
              <span className="ml-auto tabular-nums">
                {whole(m.text.trim().split(/\s+/).length)} words, {whole(m.text.length)} characters
              </span>
            </p>
            <p className="mt-1.5 break-words whitespace-pre-line">{m.text}</p>
          </li>
        );
      })}
    </ol>
  );
}

function Papers({ d }: { d: AdminSessionDetail }) {
  const paper = (title: string, from: string | null, text: string, none: string) => (
    <section>
      <Head>{title}</Head>
      <div className="rounded-xl border bg-card p-4 text-sm">
        {from && <p className="mb-2 text-xs text-muted-foreground">{from}</p>}
        {text.trim() ? <p className="max-h-[32rem] overflow-y-auto break-words whitespace-pre-line">{text}</p> : <p className="text-muted-foreground">{none}</p>}
      </div>
    </section>
  );
  return (
    <div className="space-y-5">
      {paper("Resume", d.resumeLabel, d.resumeText, "No resume text was kept.")}
      {paper("Job description", d.leadLabel, d.jobDescription, "The candidate didn't give one.")}
    </div>
  );
}

function Events({ d }: { d: AdminSessionDetail }) {
  if (!d.events.length) return <Empty>No events recorded.</Empty>;
  return (
    <div className="rounded-xl border bg-card p-4">
      <ol className="relative space-y-2.5 border-l border-border pl-4">
        {d.events.map((e, i) => (
          <li key={i} className="relative text-sm break-words">
            <span className={cn("absolute top-1.5 -left-[21px] size-2.5 rounded-full ring-2 ring-card", EVENT_DOT[e.kind] ?? "bg-muted-foreground")} aria-hidden />
            <span className="mr-2 inline-block w-11 font-mono text-xs text-muted-foreground tabular-nums">{clockLabel(e.clockSeconds)}</span>
            <span className={cn(e.kind === "error" && "text-destructive", e.kind === "disconnect" && "text-amber-800")}>{e.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ---------------- small pieces ---------------- */

const Empty = ({ children }: { children: React.ReactNode }) => <p className="rounded-xl border bg-card px-4 py-10 text-center text-sm text-muted-foreground">{children}</p>;

function Head({ children, info }: { children: string; info?: string }) {
  return (
    <h3 className="mb-2 flex items-center gap-1 text-sm font-semibold">
      {children}
      {info && <InfoTip label={`About ${children}`}>{info}</InfoTip>}
    </h3>
  );
}

function Stat({ label, value, tone, note }: { label: string; value: string; tone?: string; note?: string }) {
  return (
    <div className="rounded-xl border bg-card px-3 py-2.5">
      <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
        {label}
        {note && <InfoTip label={`About ${label}`}>{note}</InfoTip>}
      </p>
      <p className={cn("mt-0.5 text-base font-semibold tabular-nums", tone)}>{value}</p>
    </div>
  );
}

function HeadRow({ cells }: { cells: string[] }) {
  return (
    <tr className="border-b border-border text-xs text-muted-foreground">
      {cells.map((c, i) => (
        <th key={i} className={cn("px-3 py-2.5 font-medium lg:px-4", i ? "text-right" : "text-left")}>
          {c}
        </th>
      ))}
    </tr>
  );
}

function Row({ cells, bold }: { cells: React.ReactNode[]; bold?: boolean }) {
  return (
    <tr className={cn("border-b border-border last:border-0", bold && "font-semibold")}>
      {cells.map((c, i) => (
        <td key={i} className={cn("px-3 py-2.5 lg:px-4", i ? "text-right whitespace-nowrap" : "text-left")}>
          {c}
        </td>
      ))}
    </tr>
  );
}
