"use client";

// Admin → Mock interviews → AI interview sessions: every session with its score,
// words, cost and profit, and what the voice service was asked for (D13, D55).
// An interview's own page has the rest. Follows the admin table rule: last 7 days
// by default with required dates, stat boxes that filter, multi-select with CSV
// export, an Action column and pagination.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, Eye, Gift, Search, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { BLUE, ChartCard, Columns, Line, ORANGE, bucketKey, buckets, count as countFmt, type Series } from "@/components/admin/ui/chart-blocks";
import { DropdownMenuItem } from "@/components/admin/ui/dropdown-menu";
import { Input } from "@/components/admin/ui/input";
import {
  BulkBar,
  DateRangeFields,
  FilterChip,
  RowActions,
  RowCheckbox,
  SelectAllCheckbox,
  StatBox,
  TableBox,
  TablePagination,
  dateRangeError,
  lastDays,
  tableSelectCls,
  usePagination,
  useRowSelection,
  ymd,
} from "@/components/admin/ui/data-table";
import { GiveBackDialog, PAY_LABEL, STATUS, STATUSES, canGiveBack, payText, profitTone, scoreTone, whole, type PayKind } from "@/components/admin/mock-interviews/session-bits";
import { InfoTip } from "@/components/ui/info-tip";
import { clockLabel, costOf, exact, profitOf, type AdminSession, type AdminSessionStatus, type VoiceUse } from "@/lib/mock-interviews/admin-model";
import { DIFFICULTIES, type Difficulty } from "@/lib/mock-interviews/model";
import { VOICE_GST_PERCENT, voiceProviderName } from "@/lib/mock-interviews/voices";
import { cn, formatDateTime } from "@/lib/utils";
import { dateParam, pick, useInitialQuery, useQuerySync } from "@/lib/admin/url-filters";
import { useMounted } from "@/lib/use-mounted";

/** Filters that only come in with a dashboard link (?issue=), shown as a removable chip. */
const ISSUES = {
  running: { label: "Running now", has: (r: AdminSession) => r.status === "in_progress" && !r.paused },
  paused: { label: "Paused now", has: (r: AdminSession) => !!r.paused },
  problem: { label: "Stopped by a problem", has: (r: AdminSession) => !!r.problem },
  report: { label: "Report failed", has: (r: AdminSession) => !!r.reportFailed },
  voice: { label: "Voice failed", has: (r: AdminSession) => r.voice.missed > 0 },
} as const;
type Issue = keyof typeof ISSUES;

/** How the list is ordered. Interviews without the number go last. */
const SORTS: Record<"newest" | "cost" | "profit" | "low" | "high" | "voice", { label: string; by: ((r: AdminSession) => number | null) | null }> = {
  newest: { label: "Newest first", by: null },
  cost: { label: "Highest cost", by: (r) => -costOf(r) },
  profit: { label: "Lowest profit", by: (r) => profitOf(r) },
  low: { label: "Lowest score", by: (r) => r.score },
  high: { label: "Highest score", by: (r) => (r.score === null ? null : -r.score) },
  voice: { label: "Most voice characters", by: (r) => -r.voice.chars },
};
type Sort = keyof typeof SORTS;

const COST_SERIES: Series[] = [
  { key: "voice", label: "Voice, with GST", color: BLUE },
  { key: "ai", label: "AI", color: ORANGE },
];

function downloadCsv(name: string, header: string[], lines: string[][]) {
  const cell = (v: string) => {
    const s = /^-?\d+(\.\d+)?$/.test(v) ? v : v.replace(/^[=+\-@]/, "'$&");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [header, ...lines].map((l) => l.map(cell).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function AiInterviewsClient({ rows: initialRows, capped, voiceUse }: { rows: AdminSession[]; capped?: boolean; voiceUse: VoiceUse[] }) {
  const router = useRouter();
  const mounted = useMounted();
  const [rows, setRows] = useState<AdminSession[]>(initialRows);
  useEffect(() => setRows(initialRows), [initialRows]);
  // Filters can come in with the link (dashboard interview blocks) and are kept there.
  const sp = useInitialQuery();
  const [query, setQuery] = useState(sp.get("q") ?? "");
  const [status, setStatus] = useState<"all" | AdminSessionStatus>(() => pick(sp.get("status"), ["all", ...STATUSES], "all"));
  const [level, setLevel] = useState<"all" | Difficulty>(() => pick(sp.get("level"), ["all", "Easy", "Medium", "Hard"] as const, "all"));
  // "included" (from the dashboard) means every way of paying except paid per minute.
  const [pay, setPay] = useState<"all" | "included" | PayKind>(() => pick(sp.get("pay"), ["all", "included", "paid", "plan", "free", "credit", "pack", "coupon"] as const, "all"));
  const [issue, setIssue] = useState<"all" | Issue>(() => pick(sp.get("issue"), ["all", "running", "paused", "problem", "report", "voice"] as const, "all"));
  const initial = useMemo(() => {
    const from = dateParam(sp.get("from"));
    const to = dateParam(sp.get("to"));
    if (from && to && from <= to) return { from, to };
    // A "now" or "all time" number links without dates: open wide enough to show every one.
    const v = sp.get("issue");
    const flagged = v && v in ISSUES ? rows.filter(ISSUES[v as Issue].has) : [];
    if (flagged.length) {
      const first = flagged.reduce((a, r) => (r.startedAt < a ? r.startedAt : a), flagged[0].startedAt);
      return { from: ymd(new Date(first)), to: lastDays(7).to };
    }
    return lastDays(7);
  }, [sp, rows]);
  const [fromInput, setFromInput] = useState(initial.from);
  const [toInput, setToInput] = useState(initial.to);
  const [range, setRange] = useState(initial);
  const [view, setView] = useState<"list" | "insights">(() => pick(sp.get("view"), ["list", "insights"] as const, "list"));
  const [how, setHow] = useState<"all" | "spoken" | "typed">(() => pick(sp.get("how"), ["all", "spoken", "typed"] as const, "all"));
  const [sort, setSort] = useState<Sort>(() => pick(sp.get("sort"), Object.keys(SORTS) as Sort[], "newest"));
  const [crediting, setCrediting] = useState<AdminSession | null>(null);
  const rangeError = dateRangeError(fromInput, toInput);

  useEffect(() => {
    if (!rangeError) setRange({ from: fromInput, to: toInput });
  }, [fromInput, toInput, rangeError]);

  useQuerySync({ q: query.trim(), status, level, pay, issue, how, sort, view, from: range.from, to: range.to }, { status: "all", level: "all", pay: "all", issue: "all", how: "all", sort: "newest", view: "list" });

  const inRange = useMemo(
    () =>
      rows.filter((r) => {
        const d = ymd(new Date(r.startedAt));
        return d >= range.from && d <= range.to;
      }),
    [rows, range],
  );

  // The boxes and charts count within level, payment, spoken or typed, and the link's filter
  // (status is what the boxes themselves pick).
  const scoped = useMemo(
    () =>
      inRange.filter(
        (r) =>
          (level === "all" || r.difficulty === level) &&
          (pay === "included" ? r.payment.kind !== "paid" : pay === "all" || r.payment.kind === pay) &&
          (how === "all" || r.spoken === (how === "spoken")) &&
          (issue === "all" || ISSUES[issue].has(r)),
      ),
    [inRange, level, pay, how, issue],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const by = SORTS[sort].by;
    return scoped
      .filter((r) => {
        if (status !== "all" && r.status !== status) return false;
        if (!needle) return true;
        return [r.user.name, r.user.email, r.role, r.category, r.id].some((v) => v.toLowerCase().includes(needle));
      })
      .sort((a, b) => {
        if (by) {
          const [x, y] = [by(a), by(b)];
          if (x !== y) return x === null ? 1 : y === null ? -1 : x - y;
        }
        return b.startedAt.localeCompare(a.startedAt);
      });
  }, [scoped, query, status, sort]);

  const selection = useRowSelection(filtered.map((r) => r.id));
  const paging = usePagination(filtered, `${query}|${status}|${level}|${pay}|${how}|${sort}|${issue}|${range.from}|${range.to}`);
  const count = (f: (r: AdminSession) => boolean) => String(scoped.filter(f).length);

  const totals = useMemo(() => summary(scoped), [scoped]);
  /** One row per level and length, to compare what each really costs and earns. */
  const kinds = useMemo(() => {
    const groups = new Map<string, AdminSession[]>();
    for (const r of scoped) {
      if (r.status === "in_progress") continue;
      const key = `${DIFFICULTIES.indexOf(r.difficulty)}|${String(r.durationMin).padStart(2, "0")}`;
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([key, list]) => ({ key, difficulty: list[0].difficulty, durationMin: list[0].durationMin, ...summary(list) }));
  }, [scoped]);

  // One column per day, or per week or month over long ranges, quiet ones included.
  const charts = useMemo(() => {
    if (!mounted) return null;
    const { unit, keys, labels } = buckets(range.from, range.to);
    const lists = keys.map(() => [] as AdminSession[]);
    for (const r of scoped) lists[keys.indexOf(bucketKey(new Date(r.startedAt), unit))]?.push(r);
    const sums = lists.map(summary);
    return { unit, labels, sessions: lists.map((l) => l.length), voice: sums.map((x) => x.voice), ai: sums.map((x) => x.ai), score: sums.map((x) => x.score) };
  }, [scoped, range, mounted]);

  const voiceRows = useMemo(() => {
    if (!mounted) return [];
    const used = voiceUse.filter((v) => {
      const d = ymd(new Date(v.at));
      return d >= range.from && d <= range.to;
    });
    const add = (label: string, list: VoiceUse[]) => {
      const sum = (f: (v: VoiceUse) => number) => list.reduce((n, v) => n + f(v), 0);
      const paise = sum((v) => v.paise);
      return { label, calls: sum((v) => v.calls), failed: sum((v) => v.failed), chars: sum((v) => v.chars), paise, gst: (paise * VOICE_GST_PERCENT) / 100 };
    };
    if (!used.length) return [];
    const companies = [...new Set(used.map((v) => v.provider))].sort();
    return [
      ...companies.flatMap((id) => {
        const list = used.filter((v) => v.provider === id);
        return [add(`${voiceProviderName(id)}, interviews`, list.filter((v) => !v.sample)), add(`${voiceProviderName(id)}, samples`, list.filter((v) => v.sample))].filter((r) => r.calls);
      }),
      add("Total", used),
    ];
  }, [voiceUse, range, mounted]);

  function exportSelected() {
    const chosen = rows.filter((r) => selection.isSelected(r.id));
    downloadCsv(
      `ai-interviews-${range.from}-to-${range.to}.csv`,
      [
        "Session",
        "Started",
        "Name",
        "Email",
        "Role",
        "Kind",
        "Level",
        "Minutes booked",
        "Time used",
        "Status",
        "Score",
        "Questions",
        "Answers",
        "Interviewer words",
        "Interviewer characters",
        "Candidate words",
        "Candidate characters",
        "Voice characters charged",
        "Messages the voice missed",
        "Voice cost (INR)",
        "Voice GST (INR)",
        "AI cost (INR)",
        "Total cost (INR)",
        "Paid by",
        "Amount paid (INR)",
        "Income before GST (INR)",
        "Profit (INR)",
        "Tokens in",
        "Tokens out",
        "Given back",
        "Archived by user",
      ],
      chosen.map((r) => [
        r.id,
        r.startedAt,
        r.user.name,
        r.user.email,
        r.role,
        r.category,
        r.difficulty,
        String(r.durationMin),
        clockLabel(r.usedSeconds),
        STATUS[r.status].label,
        r.score === null ? "" : String(r.score),
        String(r.questions),
        r.spoken ? "Spoken" : "Typed",
        String(r.said.interviewer.words),
        String(r.said.interviewer.chars),
        String(r.said.candidate.words),
        String(r.said.candidate.chars),
        String(r.voice.chars),
        String(r.voice.missed),
        inr(r.voice.paise),
        inr(r.voice.gstPaise),
        inr(r.aiPaise),
        inr(costOf(r)),
        PAY_LABEL[r.payment.kind],
        r.payment.kind === "paid" ? inr(r.payment.paise) : "",
        r.incomePaise === null ? "" : inr(r.incomePaise),
        r.incomePaise === null ? "" : inr(r.incomePaise - costOf(r)),
        String(r.tokensIn),
        String(r.tokensOut),
        r.credited ? r.credited.note : "",
        r.archived ? "Yes" : "",
      ]),
    );
  }

  return (
    <div className="space-y-4">
      {capped && (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          Showing the newest {rows.length.toLocaleString("en-IN")} interviews. Older ones are kept but not listed here.
        </p>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, email, role or session" aria-label="Search sessions" className="h-9 pl-8" />
        </div>
        <select aria-label="Status" className={tableSelectCls} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="all">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS[s].label}
            </option>
          ))}
        </select>
        <select aria-label="Level" className={tableSelectCls} value={level} onChange={(e) => setLevel(e.target.value as typeof level)}>
          <option value="all">All levels</option>
          {DIFFICULTIES.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select aria-label="Paid by" className={tableSelectCls} value={pay} onChange={(e) => setPay(e.target.value as typeof pay)}>
          <option value="all">Any payment</option>
          <option value="included">Not paid per minute</option>
          {(Object.keys(PAY_LABEL) as PayKind[]).map((k) => (
            <option key={k} value={k}>
              {PAY_LABEL[k]}
            </option>
          ))}
        </select>
        <select aria-label="Spoken or typed" className={tableSelectCls} value={how} onChange={(e) => setHow(e.target.value as typeof how)}>
          <option value="all">Spoken and typed</option>
          <option value="spoken">Spoken</option>
          <option value="typed">Typed</option>
        </select>
        <select aria-label="Order" className={tableSelectCls} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          {(Object.keys(SORTS) as Sort[]).map((k) => (
            <option key={k} value={k}>
              {SORTS[k].label}
            </option>
          ))}
        </select>
        <DateRangeFields from={fromInput} to={toInput} onFrom={setFromInput} onTo={setToInput} error={rangeError} />
        {issue !== "all" && <FilterChip label={ISSUES[issue].label} onClear={() => setIssue("all")} />}
      </div>
      {rangeError && <p className="-mt-2 text-xs text-destructive">{rangeError}</p>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <StatBox label="Sessions" value={String(scoped.length)} active={status === "all"} onClick={() => setStatus("all")} />
        {STATUSES.map((s) => (
          <StatBox key={s} label={STATUS[s].label} value={count((r) => r.status === s)} active={status === s} onClick={() => setStatus(status === s ? "all" : s)} />
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Money
          label="Income"
          value={exact(totals.income)}
          note="Before GST: what candidates paid, plus each package credit's share of its package. Interviews included in a plan add nothing here, because the plan's price covers them."
        />
        <Money label="Voice cost" value={exact(totals.voice)} note={`With ${VOICE_GST_PERCENT}% GST. By company under Charts and costs.`} />
        <Money label="AI cost" value={exact(totals.ai)} note="Question plans, replies and reports, from the tokens used." />
        <Money
          label="Profit"
          value={exact(totals.income - totals.voice - totals.ai)}
          tone={profitTone(totals.income - totals.voice - totals.ai)}
          note="Income less the voice and the AI. Razorpay's fees and voice samples aren't taken off."
        />
        <Money label="Average score" value={totals.score === null ? "–" : `${Math.round(totals.score)} / 100`} />
        <Money label="Minutes used" value={whole(totals.seconds / 60)} note="Time on the interview clock, not the minutes booked." />
        <Money label="Cost per minute used" value={totals.seconds ? exact((totals.voice + totals.ai) / (totals.seconds / 60)) : "–"} />
        <Money label="Voice characters" value={whole(totals.chars)} />
      </div>

      <div role="tablist" aria-label="Show" className="flex gap-1">
        {(
          [
            ["list", `Interviews (${filtered.length})`],
            ["insights", "Charts and costs"],
          ] as const
        ).map(([v, l]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className={cn(
              "min-h-11 rounded-lg px-3 text-sm whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              view === v ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {l}
          </button>
        ))}
      </div>

      {view === "insights" ? (
        <div className="space-y-5">
          {charts && (
            <div className="grid gap-3 lg:grid-cols-3">
              <ChartCard
                title={`Sessions per ${charts.unit}`}
                empty={!scoped.length && "No sessions in these dates."}
                table={{ head: [cap(charts.unit), "Sessions"], rows: charts.labels.map((l, i) => [l, String(charts.sessions[i])]) }}
              >
                <Columns grid={{ labels: charts.labels, series: [{ key: "n", label: "Sessions", color: BLUE }], values: [charts.sessions] }} fmt={countFmt} ariaLabel={`Sessions per ${charts.unit}`} />
              </ChartCard>
              <ChartCard
                title={`Cost per ${charts.unit}`}
                legend={COST_SERIES}
                empty={!(totals.voice + totals.ai) && "No cost in these dates."}
                table={{ head: [cap(charts.unit), "Voice", "AI", "Total"], rows: charts.labels.map((l, i) => [l, exact(charts.voice[i]), exact(charts.ai[i]), exact(charts.voice[i] + charts.ai[i])]) }}
              >
                <Columns grid={{ labels: charts.labels, series: COST_SERIES, values: [charts.voice, charts.ai] }} fmt={exact} ariaLabel={`Voice and AI cost per ${charts.unit}`} />
              </ChartCard>
              <ChartCard
                title={`Average score per ${charts.unit}`}
                empty={totals.score === null && "No reports in these dates."}
                table={{ head: [cap(charts.unit), "Average score"], rows: charts.labels.map((l, i) => [l, charts.score[i] === null ? "–" : String(Math.round(charts.score[i]!))]) }}
              >
                <Line labels={charts.labels} values={charts.score} fmt={(n) => String(Math.round(n))} ariaLabel={`Average score per ${charts.unit}`} maxValue={100} />
              </ChartCard>
            </div>
          )}

          {kinds.length > 0 && (
            <section>
              <h2 className="mb-2 flex items-center gap-1 text-sm font-semibold">
                By level and length
                <InfoTip label="About By level and length">
                  Averages for each interview, so you can see which ones earn their price. Interviews still running are left out. Income and profit leave out plan interviews, because the plan&apos;s price covers them.
                </InfoTip>
              </h2>
              <TableBox minWidth={820}>
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="px-4 py-2.5 text-left font-medium">Interview</th>
                    {["Sessions", "Score", "Time used", "Voice characters", "Cost", "Income", "Profit"].map((h) => (
                      <th key={h} className="px-4 py-2.5 text-right font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {kinds.map((k) => (
                    <tr key={k.key} className="border-b border-border text-right tabular-nums last:border-0">
                      <td className="px-4 py-2.5 text-left whitespace-nowrap">
                        {k.difficulty}, {k.durationMin} min
                      </td>
                      <td className="px-4 py-2.5">{k.n}</td>
                      <td className="px-4 py-2.5">{k.score === null ? "–" : Math.round(k.score)}</td>
                      <td className="px-4 py-2.5">{clockLabel(k.seconds / k.n)}</td>
                      <td className="px-4 py-2.5">{whole(k.chars / k.n)}</td>
                      <td className="px-4 py-2.5">{exact((k.voice + k.ai) / k.n)}</td>
                      <td className="px-4 py-2.5">{k.earning ? exact(k.income / k.earning) : "In plans"}</td>
                      <td className={cn("px-4 py-2.5", k.earning > 0 && profitTone(k.profit))}>{k.earning ? exact(k.profit / k.earning) : "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </TableBox>
            </section>
          )}

          {voiceRows.length > 0 && (
            <section>
              <h2 className="mb-2 flex items-center gap-1 text-sm font-semibold">
                Voice services
                <InfoTip label="About voice services">
                  Everything we asked each company for in these dates, whatever the other filters say. Compare it with the usage page in your account there. Samples are the Listen buttons in Interview settings and the sample
                  candidates play before an interview. Anything made on a company&apos;s own site isn&apos;t here.
                </InfoTip>
              </h2>
              <TableBox minWidth={620}>
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="px-4 py-2.5 text-left font-medium">Used for</th>
                    {["Times", "Characters", "Cost", `GST ${VOICE_GST_PERCENT}%`, "Total"].map((h) => (
                      <th key={h} className="px-4 py-2.5 text-right font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {voiceRows.map((v) => (
                    <tr key={v.label} className={cn("border-b border-border text-right tabular-nums last:border-0", v.label === "Total" && "font-semibold")}>
                      <td className="px-4 py-2.5 text-left">{v.label}</td>
                      <td className="px-4 py-2.5">
                        {whole(v.calls)}
                        {v.failed > 0 && <span className="ml-1 text-xs font-normal text-rose-700">({v.failed} failed)</span>}
                      </td>
                      <td className="px-4 py-2.5">{whole(v.chars)}</td>
                      <td className="px-4 py-2.5">{exact(v.paise)}</td>
                      <td className="px-4 py-2.5">{exact(v.gst)}</td>
                      <td className="px-4 py-2.5">{exact(v.paise + v.gst)}</td>
                    </tr>
                  ))}
                </tbody>
              </TableBox>
            </section>
          )}
        </div>
      ) : (
        <>
          <BulkBar selection={selection}>
            <Button variant="outline" size="sm" onClick={exportSelected}>
              <Download className="size-4" /> Export CSV
            </Button>
          </BulkBar>

          <TableBox minWidth={1420}>
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="w-10 px-3 py-2.5">
                  <SelectAllCheckbox selection={selection} />
                </th>
                <th className="px-4 py-2.5 font-medium">Started</th>
                <th className="px-4 py-2.5 font-medium">Candidate</th>
                <th className="px-4 py-2.5 font-medium">Interview</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                {["Score", "Time used", "Interviewer said", "Candidate said", "Cost", "Income", "Profit"].map((h) => (
                  <th key={h} className="px-4 py-2.5 text-right font-medium">
                    {h}
                  </th>
                ))}
                <th className="px-4 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {paging.paged.map((r) => (
                <tr key={r.id} className={cn("border-b border-border align-top last:border-0 hover:bg-muted/40", selection.isSelected(r.id) && "bg-primary/5")}>
                  <td className="px-3 py-3">
                    <RowCheckbox selection={selection} id={r.id} label={`${r.user.name}, ${r.id}`} />
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">{mounted ? formatDateTime(r.startedAt) : ""}</td>
                  <td className="max-w-[14rem] px-4 py-2.5">
                    <span className="block truncate">{r.user.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{r.user.email}</span>
                  </td>
                  <td className="max-w-[16rem] px-4 py-2.5">
                    <Link href={`/jmp-admin/mock-interviews/ai/${r.id}`} className="block truncate font-medium hover:underline">
                      {r.role}
                    </Link>
                    <span className="block truncate text-xs text-muted-foreground">
                      {r.category} · {r.difficulty} · {r.durationMin} min
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge variant={STATUS[r.status].variant} className="whitespace-nowrap">{STATUS[r.status].label}</Badge>
                    {r.voice.missed > 0 && <span className="mt-1 block text-xs text-amber-700">Voice failed {r.voice.missed === 1 ? "once" : `${r.voice.missed} times`}</span>}
                    {r.credited && <span className="mt-1 block text-xs text-emerald-700">Interview given back</span>}
                    {r.archived && <span className="mt-1 block text-xs text-muted-foreground">Archived by user</span>}
                  </td>
                  <td className={cn("px-4 py-2.5 text-right font-medium tabular-nums", r.score !== null && scoreTone(r.score))}>{r.score ?? "–"}</td>
                  <Two top={clockLabel(r.usedSeconds)} under={`of ${r.durationMin} min`} />
                  <Two top={`${whole(r.said.interviewer.chars)} characters`} under={`${whole(r.said.interviewer.words)} words`} />
                  <Two top={`${whole(r.said.candidate.chars)} characters`} under={`${whole(r.said.candidate.words)} words`} />
                  <Two top={exact(costOf(r))} under={r.voice.paise ? `Voice ${exact(r.voice.paise + r.voice.gstPaise)}, AI ${exact(r.aiPaise)}` : "AI only"} />
                  <Two top={r.incomePaise ? exact(r.incomePaise) : "–"} under={payText(r)} />
                  <ProfitCell r={r} />
                  <td className="px-4 py-2 text-right">
                    <RowActions label={`${r.user.name}, ${r.id}`}>
                      <DropdownMenuItem onClick={() => router.push(`/jmp-admin/mock-interviews/ai/${r.id}`)}>
                        <Eye /> Open interview
                      </DropdownMenuItem>
                      {canGiveBack(r) && (
                        <DropdownMenuItem onClick={() => setCrediting(r)}>
                          <Gift /> Give interview back
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onClick={() => router.push(`/jmp-admin/users?q=${encodeURIComponent(r.user.email)}`)}>
                        <User /> View user
                      </DropdownMenuItem>
                    </RowActions>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={13} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    No sessions match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </TableBox>
          <TablePagination paging={paging} />
        </>
      )}

      <GiveBackDialog
        session={crediting}
        onClose={() => setCrediting(null)}
        onDone={(x, note) => {
          setRows((cur) => cur.map((r) => (r.id === x.id ? { ...r, credited: { note } } : r)));
          setCrediting(null);
          router.refresh();
        }}
      />
    </div>
  );
}

const cap = (x: string) => x[0].toUpperCase() + x.slice(1);
const inr = (paise: number) => (paise / 100).toFixed(2);

/** Totals and averages for some interviews. Money in paise; the voice's includes GST. */
function summary(list: AdminSession[]) {
  const sum = (f: (r: AdminSession) => number) => list.reduce((n, r) => n + f(r), 0);
  const scores = list.flatMap((r) => (r.score === null ? [] : [r.score]));
  const earning = list.filter((r) => r.incomePaise !== null);
  return {
    n: list.length,
    income: sum((r) => r.incomePaise ?? 0),
    voice: sum((r) => r.voice.paise + r.voice.gstPaise),
    ai: sum((r) => r.aiPaise),
    chars: sum((r) => r.voice.chars),
    seconds: sum((r) => r.usedSeconds),
    score: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
    /** Interviews outside a plan, and what those alone made. */
    earning: earning.length,
    profit: earning.reduce((n, r) => n + (profitOf(r) ?? 0), 0),
  };
}

/** A number with a smaller line under it. */
function Two({ top, under }: { top: string; under: string }) {
  return (
    <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
      {top}
      <span className="block text-xs text-muted-foreground">{under}</span>
    </td>
  );
}

function ProfitCell({ r }: { r: AdminSession }) {
  const profit = profitOf(r);
  return <td className={cn("px-4 py-2.5 text-right whitespace-nowrap tabular-nums", profit !== null && profitTone(profit))}>{profit === null ? "–" : exact(profit)}</td>;
}

function Money({ label, value, tone, note }: { label: string; value: React.ReactNode; tone?: string; note?: string }) {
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
