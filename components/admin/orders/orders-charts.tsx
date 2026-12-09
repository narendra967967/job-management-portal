"use client";

// Admin → Orders & payments: charts under the table (owner, December 9, 2026).
// They're drawn from exactly the rows the filters above select, so changing a
// filter changes the charts. Grouped by how often they're used: money, then
// payment health, then customers and timing.
//
// Colors (dataviz skill, validated): categories use slots 1–3 (blue, orange,
// aqua), which pass every pair check; payment outcomes use paid green, canceled
// gray (deliberately neutral), not completed yellow and failed red, stacked in
// that order so no failing pair touches. Several sit under 3:1 on white, so every
// chart has a legend, values on hover or tap, and a table view.

import { useMemo, useState } from "react";
import { InfoTip } from "@/components/ui/info-tip";
import { ORDER_STATUS_LABELS, formatPaise, type AdminOrderRow } from "@/lib/billing-model";
import { cn } from "@/lib/utils";

const BLUE = "#257de0";
const ORANGE = "#f47230";
const AQUA = "#00b894";
const OUTCOME = { paid: "#0aac23", cancelled: "#9ca3af", created: "#f2a600", failed: "#dc3c3d" } as const;
// Sequential blue, light → dark, for the heat map.
const RAMP = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"];

type Series = { key: string; label: string; color: string };
type Grid = { labels: string[]; series: Series[]; values: number[][] };
type Fmt = (n: number) => string;

const money: Fmt = (p) => formatPaise(p, "INR").replace(/\.00$/, "");
const count: Fmt = (n) => n.toLocaleString("en-IN");
const pct: Fmt = (n) => `${n.toFixed(0)}%`;
const SOLD = {
  plan: { label: "Plans", color: BLUE },
  ai_interview: { label: "AI mock interviews", color: ORANGE },
  ai_interview_package: { label: "AI interview packages", color: AQUA },
} as const;
const soldOf = (r: AdminOrderRow): keyof typeof SOLD => (r.kind === "ai_interview" || r.kind === "ai_interview_package" ? r.kind : "plan");

/* ---------------- time buckets ---------------- */

type Unit = "day" | "week" | "month";
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function bucketKey(d: Date, unit: Unit): string {
  if (unit === "month") return ymd(d).slice(0, 7);
  if (unit === "week") {
    const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    return ymd(m);
  }
  return ymd(d);
}
/** Every bucket in the range (so empty days still show), with short labels. */
function buckets(from: string, to: string): { unit: Unit; keys: string[]; labels: string[] } {
  const a = new Date(`${from}T00:00:00`);
  const b = new Date(`${to}T00:00:00`);
  const days = Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1;
  const unit: Unit = days <= 35 ? "day" : days <= 200 ? "week" : "month";
  const keys: string[] = [];
  for (let d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) {
    const k = bucketKey(d, unit);
    if (keys[keys.length - 1] !== k) keys.push(k);
  }
  const labels = keys.map((k) =>
    unit === "month"
      ? new Date(`${k}-01T00:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" })
      : new Date(`${k}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
  );
  return { unit, keys, labels };
}

/* ---------------- building blocks ---------------- */

function ChartCard({
  title,
  info,
  legend,
  table,
  empty,
  className,
  children,
}: {
  title: string;
  info?: React.ReactNode;
  legend?: Series[];
  table: { head: string[]; rows: string[][] };
  empty?: string | false;
  className?: string;
  children: React.ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={cn("min-w-0 rounded-2xl border bg-card p-4", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <h3 className="text-sm font-semibold">{title}</h3>
          {info && <InfoTip label={`About ${title}`}>{info}</InfoTip>}
        </div>
        {!empty && (
          <div role="radiogroup" aria-label={`${title}: show as`} className="inline-grid grid-cols-2 gap-1 rounded-lg bg-muted/70 p-1">
            {(["Chart", "Table"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={asTable === (v === "Table")}
                onClick={() => setAsTable(v === "Table")}
                className={cn("min-h-11 rounded-md px-2.5 text-xs font-medium sm:min-h-7", asTable === (v === "Table") ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}
              >
                {v}
              </button>
            ))}
          </div>
        )}
      </div>
      {empty ? (
        <p className="mt-6 mb-4 text-center text-sm text-muted-foreground">{empty}</p>
      ) : asTable ? (
        <div className="mt-3 max-h-80 overflow-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-card">
              <tr className="border-b text-left text-muted-foreground">
                {table.head.map((h, i) => (
                  <th key={h} className={cn("px-2 py-1.5 font-medium", i > 0 && "text-right")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i} className="border-b last:border-0">
                  {r.map((c, j) => (
                    <td key={j} className={cn("px-2 py-1.5", j > 0 && "text-right tabular-nums")}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {legend && legend.length > 1 && (
            <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
              {legend.map((s) => (
                <li key={s.key} className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
                  {s.label}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3">{children}</div>
        </>
      )}
    </section>
  );
}

/** The first and last x labels hug the edges so they're never cut off. */
const edgeAlign = (i: number, n: number) => (n > 1 && i === 0 ? "flex justify-start" : n > 1 && i === n - 1 ? "flex justify-end" : "text-center");

/** Which x labels to print so they never crowd (first, last and evenly between). */
const showLabel = (i: number, n: number, room = 7) => n <= room || i === 0 || i === n - 1 || i % Math.ceil(n / room) === 0;

/** Vertical columns over time, stacked by series. Hover or tap a column for its values. */
function Columns({ grid, fmt, ariaLabel }: { grid: Grid; fmt: Fmt; ariaLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const totals = grid.labels.map((_, i) => grid.series.reduce((n, _s, j) => n + grid.values[j][i], 0));
  const max = Math.max(1, ...totals);
  return (
    <div>
      <div className="relative" role="img" aria-label={ariaLabel}>
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-border" aria-hidden />
        <span className="pointer-events-none absolute -top-4 left-0 text-[10px] text-muted-foreground tabular-nums">{fmt(max)}</span>
        <div className="flex h-40 items-end gap-[2px] border-b border-border">
          {grid.labels.map((label, i) => (
            <button
              key={label + i}
              type="button"
              tabIndex={-1}
              aria-hidden
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onClick={() => setHover(hover === i ? null : i)}
              className={cn("relative flex h-full min-w-0 flex-1 flex-col-reverse gap-[2px]", hover !== null && hover !== i && "opacity-60")}
            >
              {grid.series.map((s, j) => {
                const v = grid.values[j][i];
                if (v <= 0) return null;
                return <span key={s.key} className="block w-full first:rounded-b-none last:rounded-t" style={{ height: `${(v / max) * 100}%`, background: s.color, minHeight: 2 }} />;
              })}
            </button>
          ))}
        </div>
        {hover !== null && (
          <div className="pointer-events-none absolute top-1 z-10 w-52 max-w-full rounded-lg border bg-card px-2.5 py-1.5 text-xs whitespace-nowrap shadow-md" style={{ left: `clamp(0px, calc(${((hover + 0.5) / grid.labels.length) * 100}% - 6.5rem), calc(100% - 13rem))` }}>
            <p className="font-medium">{grid.labels[hover]}</p>
            {grid.series.map((s, j) => (
              <p key={s.key} className="flex items-center justify-between gap-3 tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <span className="size-2 rounded-sm" style={{ background: s.color }} aria-hidden />
                  {s.label}
                </span>
                {fmt(grid.values[j][hover])}
              </p>
            ))}
            {grid.series.length > 1 && <p className="mt-0.5 flex justify-between gap-3 border-t pt-0.5 font-medium tabular-nums">Total <span>{fmt(totals[hover])}</span></p>}
          </div>
        )}
      </div>
      <div className="mt-1 flex gap-[2px] text-[10px] text-muted-foreground">
        {grid.labels.map((l, i) => (
          <span key={l + i} className={cn("min-w-0 flex-1 whitespace-nowrap", edgeAlign(i, grid.labels.length))}>
            {showLabel(i, grid.labels.length) ? l : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Horizontal bars, one row per item, optionally stacked by series. Value on the right. */
function Bars({ items, series, fmt, ariaLabel }: { items: { label: string; values: number[] }[]; series: Series[]; fmt: Fmt; ariaLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...items.map((it) => it.values.reduce((a, b) => a + b, 0)));
  return (
    <ul className="space-y-2" role="img" aria-label={ariaLabel}>
      {items.map((it, i) => {
        const total = it.values.reduce((a, b) => a + b, 0);
        return (
          <li key={it.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => setHover(hover === i ? null : i)}>
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="min-w-0 truncate" title={it.label}>
                {it.label}
              </span>
              <span className="shrink-0 tabular-nums">{fmt(total)}</span>
            </div>
            <div className="mt-1 flex h-3 gap-[2px]" style={{ width: `${(total / max) * 100}%` }}>
              {series.map((s, j) =>
                it.values[j] > 0 ? (
                  <span key={s.key} className="block h-full first:rounded-l last:rounded-r" style={{ width: `${(it.values[j] / total) * 100}%`, background: s.color, minWidth: 3 }} />
                ) : null,
              )}
            </div>
            {hover === i && series.length > 1 && (
              <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">{series.map((s, j) => `${s.label} ${fmt(it.values[j])}`).join(" · ")}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** One line over time (gaps where there's no value). Hover or tap for the value. */
function Line({ labels, values, fmt, ariaLabel, maxValue }: { labels: string[]; values: (number | null)[]; fmt: Fmt; ariaLabel: string; maxValue?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = maxValue ?? Math.max(1, ...values.map((v) => v ?? 0));
  const n = labels.length;
  // Each point sits at the middle of its period, in line with its label below.
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (v: number) => 100 - (v / max) * 100;
  const segments: string[] = [];
  let cur = "";
  values.forEach((v, i) => {
    if (v === null) {
      if (cur) segments.push(cur);
      cur = "";
    } else cur += `${cur ? "L" : "M"}${x(i)},${y(v)} `;
  });
  if (cur) segments.push(cur);
  const hv = hover !== null ? values[hover] : null;
  return (
    <div>
      <div className="relative h-40 border-b border-border" role="img" aria-label={ariaLabel}>
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-border" aria-hidden />
        <span className="pointer-events-none absolute -top-4 left-0 text-[10px] text-muted-foreground tabular-nums">{fmt(max)}</span>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          {segments.map((d, i) => (
            <path key={i} d={d} fill="none" stroke={BLUE} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          ))}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={100} stroke="currentColor" className="text-border" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
        </svg>
        {/* A value with no neighbor to join gets a dot, so it doesn't vanish. */}
        {values.map((v, i) =>
          v !== null && (values[i - 1] ?? null) === null && (values[i + 1] ?? null) === null && hover !== i ? (
            <span key={i} className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${x(i)}%`, top: `${y(v)}%`, background: BLUE }} aria-hidden />
          ) : null,
        )}
        {hover !== null && hv !== null && (
          <span className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card" style={{ left: `${x(hover)}%`, top: `${y(hv)}%`, background: BLUE }} aria-hidden />
        )}
        <div className="absolute inset-0 flex">
          {labels.map((l, i) => (
            <button key={l + i} type="button" tabIndex={-1} aria-hidden className="h-full flex-1" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => setHover(hover === i ? null : i)} />
          ))}
        </div>
        {hover !== null && (
          <div className="pointer-events-none absolute top-1 z-10 rounded-lg border bg-card px-2.5 py-1.5 text-xs shadow-md" style={{ left: `clamp(0px, calc(${x(hover)}% - 3.5rem), calc(100% - 7rem))` }}>
            <p className="font-medium">{labels[hover]}</p>
            <p className="tabular-nums">{hv === null ? "No payments" : fmt(hv)}</p>
          </div>
        )}
      </div>
      <div className="mt-1 flex text-[10px] text-muted-foreground">
        {labels.map((l, i) => (
          <span key={l + i} className={cn("min-w-0 flex-1 whitespace-nowrap", edgeAlign(i, n))}>
            {showLabel(i, n) ? l : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SLOTS = ["12–3 am", "3–6 am", "6–9 am", "9 am–12 pm", "12–3 pm", "3–6 pm", "6–9 pm", "9 pm–12 am"];
// Column heads: where each 3-hour block starts.
const SLOT_HEADS = ["12a", "3a", "6a", "9a", "12p", "3p", "6p", "9p"];

/** Day of week × 3-hour block, shaded by how many payments. */
function Heat({ cells, ariaLabel }: { cells: number[][]; ariaLabel: string }) {
  const [hover, setHover] = useState<[number, number] | null>(null);
  const max = Math.max(1, ...cells.flat());
  const shade = (v: number) => (v === 0 ? undefined : RAMP[Math.min(RAMP.length - 1, Math.floor((v / max) * (RAMP.length - 1) + 0.0001))]);
  return (
    <div role="img" aria-label={ariaLabel}>
      <div className="grid grid-cols-[2.5rem_repeat(8,minmax(0,1fr))] gap-[2px] text-[10px]">
        <span />
        {SLOTS.map((s, i) => (
          <span key={s} className="truncate text-center text-muted-foreground" title={s}>
            {SLOT_HEADS[i]}
          </span>
        ))}
        {DAYS.map((d, r) => (
          <div key={d} className="contents">
            <span className="self-center text-muted-foreground">{d}</span>
            {cells[r].map((v, c) => (
              <button
                key={c}
                type="button"
                tabIndex={-1}
                aria-hidden
                onMouseEnter={() => setHover([r, c])}
                onMouseLeave={() => setHover(null)}
                onClick={() => setHover(hover && hover[0] === r && hover[1] === c ? null : [r, c])}
                className={cn("h-7 rounded-sm bg-muted/50", hover && hover[0] === r && hover[1] === c && "ring-2 ring-foreground/40")}
                style={{ background: shade(v) }}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="tabular-nums">{hover ? `${DAYS[hover[0]]}, ${SLOTS[hover[1]]}: ${count(cells[hover[0]][hover[1]])} paid` : "Tap a square for its count"}</span>
        <span className="inline-flex items-center gap-1.5">
          Fewer
          <span className="flex">
            {RAMP.map((c) => (
              <span key={c} className="h-2.5 w-3" style={{ background: c }} />
            ))}
          </span>
          More
        </span>
      </div>
    </div>
  );
}

/* ---------------- the charts ---------------- */

export function OrdersCharts({ rows, from, to, capped }: { rows: AdminOrderRow[]; from: string; to: string; capped: boolean }) {
  const data = useMemo(() => {
    const { unit, keys, labels } = buckets(from, to);
    const at = new Map(keys.map((k, i) => [k, i]));
    const idx = (iso: string) => at.get(bucketKey(new Date(iso), unit)) ?? -1;
    const paid = rows.filter((r) => r.status === "paid" && r.paidAt);
    const zero = () => keys.map(() => 0);

    // 1. Revenue over time, by what was sold (before GST).
    const soldKeys = Object.keys(SOLD) as (keyof typeof SOLD)[];
    const revBySold = soldKeys.map(() => zero());
    for (const r of paid) {
      const i = idx(r.paidAt!);
      if (i >= 0) revBySold[soldKeys.indexOf(soldOf(r))][i] += r.base;
    }
    const soldSeries: Series[] = soldKeys.map((k) => ({ key: k, ...SOLD[k] }));

    // 2. Revenue by what was sold.
    const soldTotals = soldKeys.map((k, j) => ({ label: SOLD[k].label, value: revBySold[j].reduce((a, b) => a + b, 0) }));

    // 3. Revenue by plan, monthly vs yearly (top 8, the rest as Other).
    const planRows = paid.filter((r) => soldOf(r) === "plan");
    const byPlan = new Map<string, [number, number]>();
    for (const r of planRows) {
      const v = byPlan.get(r.planName) ?? [0, 0];
      v[r.period === "yearly" ? 1 : 0] += r.base;
      byPlan.set(r.planName, v);
    }
    let planItems = [...byPlan.entries()].map(([label, values]) => ({ label, values: [...values] })).sort((a, b) => b.values[0] + b.values[1] - (a.values[0] + a.values[1]));
    if (planItems.length > 8) {
      const rest = planItems.slice(7).reduce((acc, it) => [acc[0] + it.values[0], acc[1] + it.values[1]], [0, 0]);
      planItems = [...planItems.slice(0, 7), { label: "Other", values: rest }];
    }

    // 4. Plan money by order type.
    const typeKeys = ["new", "renew", "upgrade"] as const;
    const byType = typeKeys.map(() => zero());
    for (const r of planRows) {
      const t = typeKeys.indexOf(r.kind as (typeof typeKeys)[number]);
      const i = idx(r.paidAt!);
      if (t >= 0 && i >= 0) byType[t][i] += r.base;
    }

    // 5. GST collected: price before GST and GST.
    const base = zero();
    const gst = zero();
    for (const r of paid) {
      const i = idx(r.paidAt!);
      if (i >= 0) {
        base[i] += r.base;
        gst[i] += r.tax;
      }
    }

    // 6. Average order value (before GST).
    const paidCount = zero();
    for (const r of paid) {
      const i = idx(r.paidAt!);
      if (i >= 0) paidCount[i]++;
    }
    const aov = keys.map((_, i) => (paidCount[i] ? Math.round(base[i] / paidCount[i]) : null));

    // 7–8. Outcomes of every attempt, by when it started.
    const outcomeKeys = ["paid", "cancelled", "created", "failed"] as const;
    const outcomes = outcomeKeys.map(() => zero());
    for (const r of rows) {
      const o = outcomeKeys.indexOf(r.status as (typeof outcomeKeys)[number]);
      const i = idx(r.createdAt);
      if (o >= 0 && i >= 0) outcomes[o][i]++;
    }
    const attempts = keys.map((_, i) => outcomes.reduce((n, s) => n + s[i], 0));
    const success = keys.map((_, i) => (attempts[i] ? (outcomes[0][i] / attempts[i]) * 100 : null));

    // 9. Why payments fail.
    const reasons = new Map<string, number>();
    for (const r of rows) if (r.status === "failed") {
      const k = (r.failureReason ?? "").trim().replace(/\s+/g, " ").slice(0, 90) || "No reason given";
      reasons.set(k, (reasons.get(k) ?? 0) + 1);
    }
    let reasonItems = [...reasons.entries()].map(([label, n]) => ({ label, values: [n] })).sort((a, b) => b.values[0] - a.values[0]);
    if (reasonItems.length > 8) reasonItems = [...reasonItems.slice(0, 7), { label: "Other reasons", values: [reasonItems.slice(7).reduce((n, it) => n + it.values[0], 0)] }];

    // 10. How people pay.
    const METHOD: Record<string, string> = { upi: "UPI", card: "Card", netbanking: "Net banking", wallet: "Wallet", emi: "EMI", paylater: "Pay later" };
    const methods = new Map<string, [number, number]>();
    for (const r of paid) {
      const k = r.method ? (METHOD[r.method.toLowerCase()] ?? r.method) : "Not recorded";
      const v = methods.get(k) ?? [0, 0];
      v[0]++;
      v[1] += r.base;
      methods.set(k, v);
    }
    const methodList = [...methods.entries()].sort((a, b) => b[1][0] - a[1][0]);

    // 11. Paying customers: first-time (first ever payment in that period) vs returning.
    const firstTime = zero();
    const returning = zero();
    const seen = keys.map(() => new Set<string>());
    for (const r of paid) {
      const i = idx(r.paidAt!);
      const who = r.user?.email?.toLowerCase();
      if (i < 0 || !who || seen[i].has(who)) continue;
      seen[i].add(who);
      const first = r.userFirstPaidAt && bucketKey(new Date(r.userFirstPaidAt), unit) === keys[i];
      (first ? firstTime : returning)[i]++;
    }

    // 12. When people pay (local time).
    const heat = DAYS.map(() => SLOTS.map(() => 0));
    for (const r of paid) {
      const d = new Date(r.paidAt!);
      heat[(d.getDay() + 6) % 7][Math.floor(d.getHours() / 3)]++;
    }

    return { unit, labels, revBySold, soldSeries, soldTotals, planItems, byType, base, gst, aov, outcomes, outcomeKeys, attempts, success, reasonItems, methodList, firstTime, returning, heat, paidCount: paid.length, hasTest: rows.some((r) => r.mode === "test") };
  }, [rows, from, to]);

  const per = data.unit === "day" ? "day" : data.unit === "week" ? "week" : "month";
  const { labels } = data;
  const noPaid = data.paidCount === 0 && "No paid orders in this selection.";
  const timeTable = (series: Series[], values: number[][], fmt: Fmt) => ({
    head: [data.unit === "month" ? "Month" : data.unit === "week" ? "Week of" : "Day", ...series.map((s) => s.label)],
    rows: labels.map((l, i) => [l, ...series.map((_, j) => fmt(values[j][i]))]),
  });
  const outcomeSeries: Series[] = data.outcomeKeys.map((k) => ({ key: k, label: ORDER_STATUS_LABELS[k], color: OUTCOME[k] }));
  const typeSeries: Series[] = [
    { key: "new", label: "New", color: BLUE },
    { key: "renew", label: "Renewal", color: ORANGE },
    { key: "upgrade", label: "Upgrade", color: AQUA },
  ];
  const periodSeries: Series[] = [
    { key: "monthly", label: "Monthly", color: BLUE },
    { key: "yearly", label: "Yearly", color: ORANGE },
  ];
  const gstSeries: Series[] = [
    { key: "base", label: "Before GST", color: BLUE },
    { key: "gst", label: "GST", color: ORANGE },
  ];
  const custSeries: Series[] = [
    { key: "first", label: "First-time", color: BLUE },
    { key: "returning", label: "Returning", color: ORANGE },
  ];
  const groupCls = "grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2";

  return (
    <div className="space-y-6">
      {(capped || data.hasTest) && (
        <p className="text-xs text-muted-foreground">
          {capped && "Charts cover the newest 5,000 orders in this range. "}
          {data.hasTest && "Includes test payments; set Payment mode to Live to leave them out."}
        </p>
      )}

      <div className="space-y-3">
        <h2 className="text-base font-semibold">Money</h2>
        <ChartCard
          title="Revenue over time"
          info={`Paid orders, before GST, per ${per}, by what was sold.`}
          legend={data.soldSeries}
          empty={noPaid}
          table={timeTable(data.soldSeries, data.revBySold, money)}
        >
          <Columns grid={{ labels, series: data.soldSeries, values: data.revBySold }} fmt={money} ariaLabel={`Revenue per ${per}, by what was sold`} />
        </ChartCard>
        <div className={groupCls}>
          <ChartCard
            title="Revenue by what was sold"
            info="Before GST."
            empty={noPaid}
            table={{ head: ["Sold", "Revenue", "Share"], rows: data.soldTotals.map((s) => [s.label, money(s.value), pct((s.value / Math.max(1, data.soldTotals.reduce((n, t) => n + t.value, 0))) * 100)]) }}
          >
            <Bars items={data.soldTotals.map((s) => ({ label: s.label, values: [s.value] }))} series={[{ key: "v", label: "Revenue", color: BLUE }]} fmt={money} ariaLabel="Revenue by what was sold" />
          </ChartCard>
          <ChartCard
            title="Revenue by plan"
            info="Plan payments before GST, split by monthly and yearly billing. Top 7 plans, the rest as Other."
            legend={periodSeries}
            empty={data.planItems.length === 0 && "No paid plan orders in this selection."}
            table={{ head: ["Plan", "Monthly", "Yearly"], rows: data.planItems.map((p) => [p.label, money(p.values[0]), money(p.values[1])]) }}
          >
            <Bars items={data.planItems} series={periodSeries} fmt={money} ariaLabel="Revenue by plan, monthly and yearly" />
          </ChartCard>
          <ChartCard
            title="New, renewal and upgrade"
            info={`Plan payments before GST, per ${per}, by order type. Renewals show people paying again.`}
            legend={typeSeries}
            empty={data.planItems.length === 0 && "No paid plan orders in this selection."}
            table={timeTable(typeSeries, data.byType, money)}
          >
            <Columns grid={{ labels, series: typeSeries, values: data.byType }} fmt={money} ariaLabel={`Plan revenue per ${per}, by order type`} />
          </ChartCard>
          <ChartCard title="GST collected" info={`Paid orders per ${per}: the price before GST and the GST on top.`} legend={gstSeries} empty={noPaid} table={timeTable(gstSeries, [data.base, data.gst], money)}>
            <Columns grid={{ labels, series: gstSeries, values: [data.base, data.gst] }} fmt={money} ariaLabel={`Price before GST and GST per ${per}`} />
          </ChartCard>
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-semibold">Payment health</h2>
        <div className={groupCls}>
          <ChartCard
            title="Payment outcomes"
            info={`Every payment attempt per ${per}, by when it started.`}
            legend={outcomeSeries}
            empty={data.attempts.every((n) => n === 0) && "No payment attempts in this selection."}
            table={timeTable(outcomeSeries, data.outcomes, count)}
          >
            <Columns grid={{ labels, series: outcomeSeries, values: data.outcomes }} fmt={count} ariaLabel={`Payment attempts per ${per}, by outcome`} />
          </ChartCard>
          <ChartCard
            title="Success rate"
            info={`Share of attempts that ended paid, per ${per}. Gaps mean no attempts.`}
            empty={data.attempts.every((n) => n === 0) && "No payment attempts in this selection."}
            table={{ head: [data.unit === "month" ? "Month" : data.unit === "week" ? "Week of" : "Day", "Attempts", "Paid", "Success rate"], rows: labels.map((l, i) => [l, count(data.attempts[i]), count(data.outcomes[0][i]), data.success[i] === null ? "-" : pct(data.success[i]!)]) }}
          >
            <Line labels={labels} values={data.success} fmt={pct} maxValue={100} ariaLabel={`Payment success rate per ${per}`} />
          </ChartCard>
          <ChartCard
            title="Why payments fail"
            info="Failed payments by the reason the gateway gave. Top 7, the rest as Other reasons."
            empty={data.reasonItems.length === 0 && "No failed payments in this selection."}
            table={{ head: ["Reason", "Failed"], rows: data.reasonItems.map((r) => [r.label, count(r.values[0])]) }}
          >
            <Bars items={data.reasonItems} series={[{ key: "n", label: "Failed", color: BLUE }]} fmt={count} ariaLabel="Failed payments by reason" />
          </ChartCard>
          <ChartCard
            title="How people pay"
            info="Paid orders by payment method: how many, and how much before GST."
            empty={noPaid}
            table={{ head: ["Method", "Payments", "Amount"], rows: data.methodList.map(([m, v]) => [m, count(v[0]), money(v[1])]) }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-2 text-[11px] font-medium text-muted-foreground">By number</p>
                <Bars items={data.methodList.map(([m, v]) => ({ label: m, values: [v[0]] }))} series={[{ key: "n", label: "Payments", color: BLUE }]} fmt={count} ariaLabel="Payments by method, by number" />
              </div>
              <div>
                <p className="mb-2 text-[11px] font-medium text-muted-foreground">By amount</p>
                <Bars items={data.methodList.map(([m, v]) => ({ label: m, values: [v[1]] }))} series={[{ key: "a", label: "Amount", color: BLUE }]} fmt={money} ariaLabel="Payments by method, by amount" />
              </div>
            </div>
          </ChartCard>
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-semibold">Customers and timing</h2>
        <div className={groupCls}>
          <ChartCard
            title="Paying customers"
            info={`People who paid per ${per}. First-time means their first payment ever was in that ${per}.`}
            legend={custSeries}
            empty={noPaid}
            table={timeTable(custSeries, [data.firstTime, data.returning], count)}
          >
            <Columns grid={{ labels, series: custSeries, values: [data.firstTime, data.returning] }} fmt={count} ariaLabel={`Paying customers per ${per}, first-time and returning`} />
          </ChartCard>
          <ChartCard
            title="Average order value"
            info={`Average paid order before GST, per ${per}. Gaps mean no payments.`}
            empty={noPaid}
            table={{ head: [data.unit === "month" ? "Month" : data.unit === "week" ? "Week of" : "Day", "Average order"], rows: labels.map((l, i) => [l, data.aov[i] === null ? "-" : money(data.aov[i]!)]) }}
          >
            <Line labels={labels} values={data.aov} fmt={money} ariaLabel={`Average order value per ${per}`} />
          </ChartCard>
          <ChartCard
            title="When people pay"
            info="Paid orders by day of the week and time of day, in your time zone."
            empty={noPaid}
            className="lg:col-span-2"
            table={{ head: ["Day", ...SLOTS], rows: DAYS.map((d, r) => [d, ...data.heat[r].map(count)]) }}
          >
            <Heat cells={data.heat} ariaLabel="Paid orders by day of week and time of day" />
          </ChartCard>
        </div>
      </div>
    </div>
  );
}
