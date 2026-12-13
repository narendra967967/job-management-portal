"use client";

// Admin chart building blocks (dataviz skill): a chart card with legend and a
// Table view, stacked columns over time, horizontal bars, a line and a heat map,
// each with values on hover or tap; plus the validated colors, formatters and
// day / week / month buckets. Used by Orders & payments and Coupons & discounts.
//
// Colors (validated): categories use slots 1–3 (blue, orange, aqua), which pass
// every pair check; payment outcomes use paid green, canceled gray (deliberately
// neutral), not completed yellow and failed red, stacked in that order so no
// failing pair touches. Several sit under 3:1 on white, so every chart has a
// legend, values on hover or tap, and a table view.

import { useState } from "react";
import { InfoTip } from "@/components/ui/info-tip";
import { formatPaise } from "@/lib/billing-model";
import { cn } from "@/lib/utils";
import { usePointed } from "./use-pointed";

export const BLUE = "#257de0";
export const ORANGE = "#f47230";
export const AQUA = "#00b894";
export const OUTCOME = { paid: "#0aac23", cancelled: "#9ca3af", created: "#f2a600", failed: "#dc3c3d" } as const;
// Sequential blue, light → dark, for the heat map.
export const RAMP = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"];

export type Series = { key: string; label: string; color: string };
export type Grid = { labels: string[]; series: Series[]; values: number[][] };
export type Fmt = (n: number) => string;

export const money: Fmt = (p) => formatPaise(p, "INR").replace(/\.00$/, "");
export const count: Fmt = (n) => n.toLocaleString("en-IN");
export const pct: Fmt = (n) => `${n.toFixed(0)}%`;

/* ---------------- time buckets ---------------- */

export type Unit = "day" | "week" | "month";
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function bucketKey(d: Date, unit: Unit): string {
  if (unit === "month") return ymd(d).slice(0, 7);
  if (unit === "week") {
    const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    return ymd(m);
  }
  return ymd(d);
}
/** Every bucket in the range (so empty days still show), with short labels. */
export function buckets(from: string, to: string): { unit: Unit; keys: string[]; labels: string[] } {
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

export function ChartCard({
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
export const edgeAlign = (i: number, n: number) => (n > 1 && i === 0 ? "flex justify-start" : n > 1 && i === n - 1 ? "flex justify-end" : "text-center");

/** Which x labels to print so they never crowd (first, last and evenly between). */
export const showLabel = (i: number, n: number, room = 7) => n <= room || i === 0 || i === n - 1 || i % Math.ceil(n / room) === 0;

/** Vertical columns over time, stacked by series. Hover or tap a column for its values. */
export function Columns({ grid, fmt, ariaLabel }: { grid: Grid; fmt: Fmt; ariaLabel: string }) {
  const [hover, setHover] = usePointed(grid.labels.length);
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
export function Bars({ items, series, fmt, ariaLabel }: { items: { label: string; values: number[] }[]; series: Series[]; fmt: Fmt; ariaLabel: string }) {
  const [hover, setHover] = usePointed(items.length);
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
export function Line({ labels, values, fmt, ariaLabel, maxValue }: { labels: string[]; values: (number | null)[]; fmt: Fmt; ariaLabel: string; maxValue?: number }) {
  const [hover, setHover] = usePointed(labels.length);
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

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const SLOTS = ["12–3 am", "3–6 am", "6–9 am", "9 am–12 pm", "12–3 pm", "3–6 pm", "6–9 pm", "9 pm–12 am"];
// Column heads: where each 3-hour block starts.
export const SLOT_HEADS = ["12a", "3a", "6a", "9a", "12p", "3p", "6p", "9p"];

/** Day of week × 3-hour block, shaded by how many payments. */
export function Heat({ cells, ariaLabel }: { cells: number[][]; ariaLabel: string }) {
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
