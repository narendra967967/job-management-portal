"use client";

// Dashboard blocks about AI mock interviews (docs/ai-usage/spec.md, phase 4):
// activity, income against the AI and voice cost, health, and the most-booked setups. Every
// figure opens the matching list: AI interviews, Orders or AI usage.

import { Activity, BarChart3, IndianRupee, Stethoscope } from "lucide-react";
import { useRouter } from "next/navigation";
import { BarChart } from "@/components/admin/ui/charts";
import { formatCount, formatMoney, links } from "@/lib/admin/dashboard-model";
import { cn } from "@/lib/utils";
import { BlockCard, Empty, Meter, Note, StatRow } from "./parts";
import type { BlockProps } from "./blocks-growth";

/** Costs are often a fraction of a rupee. */
function cost(paise: number): string {
  if (paise < 0) return `-${cost(-paise)}`;
  const r = paise / 100;
  if (r === 0) return "₹0";
  if (r >= 100) return `₹${Math.round(r).toLocaleString("en-IN")}`;
  if (r >= 1) return `₹${r.toFixed(2)}`;
  return `₹${r.toPrecision(2)}`;
}

function ClosedNote({ open }: { open: boolean }) {
  return open ? null : <Note>AI interviews are set to Coming soon, so candidates can&apos;t book them right now.</Note>;
}

export function InterviewActivityBlock({ data, range }: BlockProps) {
  const a = data.interviews.activity;
  const cov = a.byCoverage;
  return (
    <BlockCard title="Interview activity" icon={Activity} href={links.aiInterviews({ from: range.from, to: range.to })} cta="AI interviews">
      <ClosedNote open={data.interviews.open} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="min-w-0">
          <p className="text-2xl font-semibold tabular-nums">{formatCount(a.booked)}</p>
          <p className="text-xs text-muted-foreground">
            booked · {formatCount(cov.plan)} in a plan, {formatCount(cov.free)} free, {formatCount(cov.paid)} paid
            {cov.pack ? `, ${formatCount(cov.pack)} from a package` : ""}
            {cov.coupon ? `, ${formatCount(cov.coupon)} with a free code` : ""}
            {cov.credit ? `, ${formatCount(cov.credit)} given back` : ""}
          </p>
          <BarChart className="mt-2" data={a.trend} unit="booked" />
        </div>
        <div>
          <StatRow label="Started" value={formatCount(a.started)} href={links.aiInterviews({ from: range.from, to: range.to })} />
          <StatRow label="Completed" value={formatCount(a.completed)} tone="good" href={links.aiInterviews({ status: "completed", from: range.from, to: range.to })} />
          <StatRow label="Ended early" value={formatCount(a.endedEarly)} href={links.aiInterviews({ status: "stopped", from: range.from, to: range.to })} />
          <StatRow label="Average score" value={a.averageScore === null ? "–" : `${Math.round(a.averageScore)} / 100`} href={links.aiInterviews({ from: range.from, to: range.to, view: "insights" })} />
          <StatRow label="Spoken" hint={`${formatCount(Math.max(0, a.started - a.spoken))} typed`} value={formatCount(a.spoken)} href={links.aiInterviews({ from: range.from, to: range.to, how: "spoken" })} />
          <StatRow label="Expired unused" value={formatCount(a.expired)} tone={a.expired ? "warn" : "default"} />
          <StatRow label="Running now" value={formatCount(a.runningNow)} href={links.aiInterviews({ issue: "running" })} />
          <StatRow label="Paused now" value={formatCount(a.pausedNow)} href={links.aiInterviews({ issue: "paused" })} />
        </div>
      </div>
    </BlockCard>
  );
}

export function InterviewMoneyBlock({ data, range }: BlockProps) {
  const m = data.interviews.money;
  const profit = m.income - m.costEarning;
  return (
    <BlockCard
      title="Interview money"
      icon={IndianRupee}
      href={links.aiInterviews({ from: range.from, to: range.to, view: "insights" })}
      cta="Charts and costs"
      info="Interviews started in the period. Income is what was paid for them, plus the value of the package credits they used, before GST. Cost is the AI and the interviewer's voice, with the voice's GST. Interviews paid with test payments count as earning nothing, so their cost isn't taken from the profit."
    >
      <p className="text-2xl font-semibold tabular-nums">{formatMoney(m.income)}</p>
      <p className="text-xs text-muted-foreground">
        from {formatCount(m.paid)} paid {m.paid === 1 ? "interview" : "interviews"} and {formatCount(m.fromPackages)} from packages
      </p>
      <Note>Excludes GST and test payments</Note>
      <div className="mt-2">
        <StatRow label="Cost of those" value={cost(m.costEarning)} />
        <StatRow label="Profit on those" value={cost(profit)} tone={profit < 0 ? "bad" : "good"} />
        <StatRow label="Cost of the rest" hint="In a plan, free, given back or paid with a test payment" value={cost(m.costOther)} />
        <StatRow label="Voice, with GST" hint="All interviews" value={cost(m.voiceCost)} href={links.voiceSettings()} />
        <StatRow label="AI" hint="All interviews" value={cost(m.aiCost)} href={links.aiUsage({ section: "interviews", from: range.from, to: range.to })} />
        <StatRow label="Packages sold" hint="Credits used or not" value={formatMoney(m.packageSales)} href={`/jmp-admin/package-purchases?from=${range.from}&to=${range.to}`} />
      </div>
    </BlockCard>
  );
}

export function InterviewHealthBlock({ data, range }: BlockProps) {
  const h = data.interviews.health;
  return (
    <BlockCard title="Interview health" icon={Stethoscope} href={links.aiInterviews({ from: range.from, to: range.to })} cta="AI interviews">
      <StatRow
        label="Stopped by a problem"
        value={formatCount(h.problems)}
        tone={h.problems ? "bad" : "good"}
        href={links.aiInterviews({ issue: "problem", from: range.from, to: range.to })}
      />
      <StatRow label="Reports being written" hint="Now" value={formatCount(h.reportsPending)} tone={h.reportsPending ? "warn" : "default"} />
      <StatRow label="Reports that failed" hint="All retries used up" value={formatCount(h.reportsFailed)} tone={h.reportsFailed ? "bad" : "good"} href={links.aiInterviews({ issue: "report" })} />
      <StatRow label="Paused now" value={formatCount(h.pausedNow)} href={links.aiInterviews({ issue: "paused" })} />
      <StatRow
        label="Failed AI calls"
        hint="On the interview key"
        value={formatCount(h.aiFailures)}
        tone={h.aiFailures ? "bad" : "good"}
        href={links.aiUsage({ key: "module", status: "failed", from: range.from, to: range.to })}
      />
      <StatRow
        label="Voice failed"
        hint="Interviews where the browser's voice took over"
        value={formatCount(h.voiceMissed)}
        tone={h.voiceMissed ? "warn" : "good"}
        href={links.aiInterviews({ issue: "voice", from: range.from, to: range.to })}
      />
    </BlockCard>
  );
}

function Ranked({ title, items, onPick }: { title: string; items: { label: string; value: number }[]; onPick?: (label: string) => void }) {
  const top = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{title}</p>
      <ul className="mt-1 space-y-1.5">
        {items.map((i) => (
          <li key={i.label}>
            <button
              type="button"
              disabled={!onPick}
              onClick={() => onPick?.(i.label)}
              className={cn("w-full text-left", onPick && "rounded hover:bg-muted/60")}
            >
              <span className="flex justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">{i.label}</span>
                <span className="shrink-0 font-medium tabular-nums">{formatCount(i.value)}</span>
              </span>
              <Meter value={i.value} max={top} label={`${i.label}: ${i.value}`} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function InterviewSetupsBlock({ data, range }: BlockProps) {
  const s = data.interviews.setups;
  const router = useRouter();
  const empty = s.kinds.length === 0;
  return (
    <BlockCard title="Most-booked interviews" icon={BarChart3} href={links.aiInterviews({ from: range.from, to: range.to })} cta="AI interviews">
      {empty ? (
        <Empty>No interviews booked in this period.</Empty>
      ) : (
        // Three lists side by side when the block is wide enough, else stacked.
        <div className="@container">
          <div className="grid gap-x-6 gap-y-4 @md:grid-cols-2 @2xl:grid-cols-3">
            <div className="min-w-0 @md:col-span-2 @2xl:col-span-1">
              <Ranked title="Kind of interview" items={s.kinds} />
            </div>
            <Ranked
              title="Level"
              items={s.levels}
              onPick={(level) => router.push(links.aiInterviews({ level, from: range.from, to: range.to }))}
            />
            <Ranked title="Length" items={s.lengths} />
          </div>
        </div>
      )}
    </BlockCard>
  );
}
