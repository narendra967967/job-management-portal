"use client";

// The popup editor's Results tab (docs/popups/plan.md): shown, closed, clicked
// and, with a discount code, what it sold. Step 2: made-up numbers.

import { useMemo, useState } from "react";
import { DateRangeFields, dateRangeError, lastDays } from "@/components/admin/ui/data-table";
import { Bars, BLUE, buckets, bucketKey, ChartCard, Columns, count, ORANGE } from "@/components/admin/ui/chart-blocks";
import type { Popup } from "@/lib/popups/model";
import { pageLabel, pagesFor } from "@/lib/popups/pages";
import { sampleResults } from "@/lib/popups/sample";

/** Every day from one to the other, both included. */
function daysIn(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`) && out.length < 400; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

const SHOWN = [{ key: "shown", label: "Shown", color: BLUE }];
const CLICKED = [{ key: "clicked", label: "Clicked", color: ORANGE }];
const rate = (clicked: number, shown: number) => (shown ? `${((clicked / shown) * 100).toFixed(1)}%` : "–");

export function ResultsTab({ popup: p }: { popup: Popup }) {
  const [from, setFrom] = useState(lastDays(7).from);
  const [to, setTo] = useState(lastDays(7).to);
  const error = dateRangeError(from, to);
  const range = error ? lastDays(7) : { from, to };
  const days = useMemo(() => sampleResults(p, daysIn(range.from, range.to)), [p, range.from, range.to]);

  const total = days.reduce((a, d) => ({ shown: a.shown + d.shown, closed: a.closed + d.closed, clicked: a.clicked + d.clicked }), { shown: 0, closed: 0, clicked: 0 });
  const { keys, labels } = useMemo(() => buckets(range.from, range.to), [range.from, range.to]);
  const unit = buckets(range.from, range.to).unit;
  const sum = (key: "shown" | "clicked") => keys.map((k) => days.filter((d) => bucketKey(new Date(`${d.day}T00:00:00`), unit) === k).reduce((n, d) => n + d[key], 0));
  const shown = sum("shown");
  const clicked = sum("clicked");

  const picked = p.rules.pages.mode === "some" && p.rules.pages.list.length ? p.rules.pages.list : pagesFor(p.area).slice(0, 5).map((x) => x.path);
  const weight = picked.map((_, i) => 1 / (i + 1));
  const whole = weight.reduce((a, b) => a + b, 0);
  const pages = picked.map((path, i) => ({ label: pageLabel(path), shown: Math.round((total.shown * weight[i]) / whole), clicked: Math.round((total.clicked * weight[i]) / whole) }));
  const orders = p.code ? Math.round(total.clicked * 0.12) : 0;
  const empty = total.shown === 0 && "Not shown to anyone in these dates.";

  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">These numbers are made up, to show how the tab will look.</p>
      <div className="flex flex-wrap items-end gap-2">
        <DateRangeFields from={from} to={to} onFrom={setFrom} onTo={setTo} error={error} />
      </div>
      {error && <p className="-mt-2 text-xs text-destructive">{error}</p>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Total label="Shown" value={count(total.shown)} />
        <Total label="Closed" value={count(total.closed)} />
        <Total label="Clicked" value={count(total.clicked)} />
        <Total label="Click rate" value={rate(total.clicked, total.shown)} />
      </div>
      {p.code && (
        <div className="grid grid-cols-2 gap-3">
          <Total label={`Paid orders with ${p.code}`} value={count(orders)} />
          <Total label="Brought in, before GST" value={`₹${count(orders * 799)}`} />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Shown" empty={empty} table={{ head: ["Date", "Shown"], rows: labels.map((l, i) => [l, count(shown[i])]) }}>
          <div className="mt-6">
            <Columns grid={{ labels, series: SHOWN, values: [shown] }} fmt={count} ariaLabel="How many times the popup was shown, over time" />
          </div>
        </ChartCard>
        <ChartCard title="Clicked" empty={empty} table={{ head: ["Date", "Clicked"], rows: labels.map((l, i) => [l, count(clicked[i])]) }}>
          <div className="mt-6">
            <Columns grid={{ labels, series: CLICKED, values: [clicked] }} fmt={count} ariaLabel="How many times the popup was clicked, over time" />
          </div>
        </ChartCard>
      </div>
      <ChartCard title="Shown, by page" empty={empty} table={{ head: ["Page", "Shown", "Clicked", "Click rate"], rows: pages.map((x) => [x.label, count(x.shown), count(x.clicked), rate(x.clicked, x.shown)]) }}>
        <div className="mt-4">
          <Bars items={pages.map((x) => ({ label: x.label, values: [x.shown] }))} series={SHOWN} fmt={count} ariaLabel="How many times the popup was shown on each page" />
        </div>
      </ChartCard>
    </div>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border bg-card px-3 py-2.5">
      <p className="truncate text-[11px] text-muted-foreground" title={label}>
        {label}
      </p>
      <p className="mt-0.5 text-base font-semibold tabular-nums">{value}</p>
    </div>
  );
}
