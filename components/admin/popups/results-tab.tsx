"use client";

// The popup editor's Results tab (docs/popups/plan.md): shown, closed, clicked
// and, with a discount code, what it sold.

import { useEffect, useMemo, useState } from "react";
import { popupResultsAction } from "@/actions/admin-popups";
import { DateRangeFields, dateRangeError, lastDays } from "@/components/admin/ui/data-table";
import { Bars, BLUE, buckets, bucketKey, ChartCard, Columns, count, ORANGE } from "@/components/admin/ui/chart-blocks";
import type { PopupResults } from "@/lib/popups/model";
import { pageLabel } from "@/lib/popups/pages";

const SHOWN = [{ key: "shown", label: "Shown", color: BLUE }];
const CLICKED = [{ key: "clicked", label: "Clicked", color: ORANGE }];
const rate = (clicked: number, shown: number) => (shown ? `${((clicked / shown) * 100).toFixed(1)}%` : "–");

const NONE: PopupResults = { days: [], pages: [], sales: null };

/** `id` is empty for a popup that hasn't been saved yet. */
export function ResultsTab({ id, code }: { id: string; code: string }) {
  const [from, setFrom] = useState(lastDays(7).from);
  const [to, setTo] = useState(lastDays(7).to);
  const error = dateRangeError(from, to);
  const range = error ? lastDays(7) : { from, to };
  const [found, setFound] = useState<{ for: string; results: PopupResults | null } | null>(null);
  const asked = `${id} ${range.from} ${range.to}`;
  useEffect(() => {
    if (!id) return;
    let stale = false;
    const [, a, b] = asked.split(" ");
    popupResultsAction(id, a, b)
      .catch(() => null)
      .then((results) => !stale && setFound({ for: asked, results }));
    return () => {
      stale = true;
    };
  }, [id, asked]);
  const loading = !!id && found?.for !== asked;
  const failed = !loading && !!id && !found?.results;
  const { days, pages, sales } = found?.results ?? NONE;

  const total = days.reduce((a, d) => ({ shown: a.shown + d.shown, closed: a.closed + d.closed, clicked: a.clicked + d.clicked }), { shown: 0, closed: 0, clicked: 0 });
  const { keys, labels } = useMemo(() => buckets(range.from, range.to), [range.from, range.to]);
  const unit = buckets(range.from, range.to).unit;
  const sum = (key: "shown" | "clicked") => keys.map((k) => days.filter((d) => bucketKey(new Date(`${d.day}T00:00:00`), unit) === k).reduce((n, d) => n + d[key], 0));
  const shown = sum("shown");
  const clicked = sum("clicked");

  const empty = total.shown === 0 && "Not shown to anyone in these dates.";

  return (
    <div className="space-y-4" aria-busy={loading}>
      <div className="flex flex-wrap items-end gap-2">
        <DateRangeFields from={from} to={to} onFrom={setFrom} onTo={setTo} error={error} />
      </div>
      {error && <p className="-mt-2 text-xs text-destructive">{error}</p>}
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          Couldn&apos;t load the results. Reload the page.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Total label="Shown" value={count(total.shown)} />
        <Total label="Closed" value={count(total.closed)} />
        <Total label="Clicked" value={count(total.clicked)} />
        <Total label="Click rate" value={rate(total.clicked, total.shown)} />
      </div>
      {sales && (
        <div className="grid grid-cols-2 gap-3">
          <Total label={`Paid orders with ${code || "its code"}`} value={count(sales.orders)} />
          <Total label="Brought in, before GST" value={`₹${count(Math.round(sales.paise / 100))}`} />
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
      <ChartCard title="Shown, by page" empty={empty} table={{ head: ["Page", "Shown", "Clicked", "Click rate"], rows: pages.map((x) => [pageLabel(x.page), count(x.shown), count(x.clicked), rate(x.clicked, x.shown)]) }}>
        <div className="mt-4">
          <Bars items={pages.map((x) => ({ label: pageLabel(x.page), values: [x.shown] }))} series={SHOWN} fmt={count} ariaLabel="How many times the popup was shown on each page" />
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
