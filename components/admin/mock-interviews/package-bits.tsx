"use client";

// Pieces shared by the admin Packages list and the package editor
// (docs/interview-packs/spec.md P7–P13).

import { useState } from "react";
import { AlertTriangle, Ban, FlaskConical } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { InfoTip } from "@/components/ui/info-tip";
import { DIFFICULTIES, rupees, type PricingByDifficulty } from "@/lib/mock-interviews/model";
import {
  PACKAGE_STATUS_LABELS,
  margin,
  packageCost,
  typeLabel,
  type CostBasis,
  type PackageChecks,
  type PackageItem,
  type PackagePrices,
  type PackageSettings,
  type PackageStatus,
} from "@/lib/mock-interviews/packages-model";
import { cn } from "@/lib/utils";

export const cardCls = "rounded-2xl border bg-card p-4 md:p-5";

export const LEVEL_TONE = {
  Easy: "bg-emerald-500/10 text-emerald-800",
  Medium: "bg-amber-500/15 text-amber-800",
  Hard: "bg-rose-500/10 text-rose-800",
} as const;

/** Build step 1 marker: these screens aren't connected to real data yet. */
export function SampleNote() {
  return (
    <p className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
      <FlaskConical className="size-4 shrink-0 text-amber-700" aria-hidden />
      Sample AI interview packages and sales. Prices use your real AI interview rates; saving comes in the backend step.
    </p>
  );
}

export function PackageStatusBadge({ status }: { status: PackageStatus }) {
  const variant = status === "active" ? "success" : status === "draft" ? "warning" : "neutral";
  return <Badge variant={variant}>{PACKAGE_STATUS_LABELS[status]}</Badge>;
}

/** "2 × Easy · 15 min" chips. */
export function ContentsChips({ items, className }: { items: PackageItem[]; className?: string }) {
  return (
    <span className={cn("flex flex-wrap gap-1", className)}>
      {items.map((it) => (
        <span key={`${it.difficulty}-${it.durationMin}`} className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap", LEVEL_TONE[it.difficulty])}>
          {it.count} × {typeLabel(it)}
        </span>
      ))}
    </span>
  );
}

/** The three prices side by side (P7). */
export function PriceTrio({ prices, discountPercent, levelDiscounts }: { prices: PackagePrices; discountPercent: number; levelDiscounts: string }) {
  const boxes = [
    { n: 1, label: "Actual price", value: prices.actual, note: "List rate × minutes for every interview, added up." },
    {
      n: 2,
      label: "One by one",
      value: prices.oneByOne,
      note: "What booking them one at a time costs today, with each level's discount from Interview settings → Pricing.",
      sub: levelDiscounts,
    },
    { n: 3, label: "Package price", value: prices.package, note: `Actual price less ${discountPercent || 0}%, rounded to the rupee. This is what the buyer pays.` },
  ];
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {boxes.map((b) => (
        <div key={b.n} className={cn("rounded-xl border px-3 py-2.5", b.n === 3 ? "border-primary/40 bg-primary/5" : "bg-white/50")}>
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <span className="inline-flex size-4 items-center justify-center rounded-full bg-muted text-[10px] font-semibold">{b.n}</span>
            {b.label}
            <InfoTip label={`About ${b.label}`}>{b.note}</InfoTip>
          </p>
          <p className={cn("mt-0.5 text-lg font-semibold tabular-nums", b.n === 3 && "text-primary")}>{rupees(b.value)}</p>
          {b.sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{b.sub}</p>}
        </div>
      ))}
    </div>
  );
}

/** "Medium 30% off, Hard 35% off", or why one by one equals the actual price. */
export function levelDiscountNote(items: PackageItem[], pricing: PricingByDifficulty): string {
  const used = DIFFICULTIES.filter((d) => items.some((it) => it.difficulty === d));
  const on = used.filter((d) => pricing[d].discountOn && pricing[d].discountPercent > 0);
  if (used.length === 0) return "";
  if (on.length === 0) return "No level discount is on in Interview settings → Pricing, so this equals the actual price.";
  const parts = used.map((d) => (on.includes(d) ? `${d} ${pricing[d].discountPercent}% off` : `${d} no discount`));
  return parts.join(", ");
}

/** Problems with the current numbers, beside them (P12, P13). */
export function CheckNotes({ checks, settings }: { checks: PackageChecks; settings: PackageSettings }) {
  if (!checks.belowCost && !checks.lowMargin && !checks.dearerThanOneByOne) return null;
  return (
    <div className="space-y-1.5">
      {checks.belowCost && (
        <p className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <Ban className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          The package price doesn&apos;t cover the AI cost and the gateway fee if every interview runs its full length. It can&apos;t be made active like this.
        </p>
      )}
      {checks.lowMargin && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Margin is under your {settings.minMarginPercent}% minimum. Making it active will ask you to confirm.
        </p>
      )}
      {checks.dearerThanOneByOne && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          The package costs more than booking the same interviews one by one at today&apos;s discounts. Raise the package discount, or buyers are better off without it.
        </p>
      )}
    </div>
  );
}

/** Profit on each of the three prices, worst case AND typical together (P8–P11), as
 *  stacked bars per price: AI cost + gateway fee + profit = what's charged. All
 *  bars share one rupee scale. Colors are categorical slots 2, 3, 1 of the
 *  validated palette (orange, aqua, blue: adjacent pairs pass CVD and normal
 *  vision); two sit under 3:1 on white, so every segment is labeled in the
 *  legend and on hover, and the numbers are one tap away as a table. */
const SEG = {
  cost: { label: "AI cost", color: "#f47230" },
  fee: { label: "Gateway fee", color: "#00b894" },
  profit: { label: "Profit", color: "#257de0" },
} as const;
type SegKey = keyof typeof SEG;

export function ProfitTable({ items, prices, basis, settings }: { items: PackageItem[]; prices: PackagePrices; basis: CostBasis; settings: PackageSettings }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const [hover, setHover] = useState<{ key: string; seg: SegKey } | null>(null);
  // Both cases side by side (owner): worst = every interview runs its full length; typical = minutes actually used.
  const costs = { worst: packageCost(items, basis, "worst"), typical: packageCost(items, basis, "typical") };
  const CASES = [
    { id: "worst", label: "Worst case" },
    { id: "typical", label: "Typical" },
  ] as const;
  const groups = [
    { label: "1. Actual price", price: prices.actual },
    { label: "2. One by one", price: prices.oneByOne },
    { label: "3. Package price", price: prices.package, main: true },
  ].map((g) => ({ ...g, cases: CASES.map((c) => ({ ...c, m: margin(g.price, costs[c.id], settings.gatewayFeePercent) })) }));
  // One shared scale across every bar (a loss runs past its price).
  const max = Math.max(1, ...groups.flatMap((g) => g.cases.map((c) => Math.max(c.m.price, c.m.cost + c.m.fee))));
  const pct = (v: number) => `${(Math.max(0, v) / max) * 100}%`;
  const used = DIFFICULTIES.filter((d) => items.some((it) => it.difficulty === d));

  return (
    <section className={cardCls}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold">Profit</h2>
          <InfoTip label="About profit">
            Each bar splits a price into the AI cost, the payment gateway fee ({settings.gatewayFeePercent}%) and what&apos;s left as profit. Worst case assumes every
            interview runs its full length; typical uses the minutes candidates actually use. Guardrails use worst case.
          </InfoTip>
        </div>
        <Segmented
          label="Show as"
          value={view}
          onChange={setView}
          options={[
            ["chart", "Chart"],
            ["table", "Table"],
          ]}
        />
      </div>

      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Add interview types to see the profit.</p>
      ) : view === "chart" ? (
        <>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
            {(Object.keys(SEG) as SegKey[]).map((k) => (
              <li key={k} className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm" style={{ background: SEG[k].color }} aria-hidden />
                {SEG[k].label}
              </li>
            ))}
          </ul>
          <div className="mt-3 space-y-4">
            {groups.map((g) => {
              const hovered = g.cases.flatMap((c) => (hover?.key === `${g.label}|${c.id}` ? [{ c, seg: hover.seg }] : []))[0];
              return (
                <div key={g.label} className={cn("rounded-xl p-2.5", g.main ? "bg-primary/5 ring-1 ring-primary/20" : "bg-muted/30")}>
                  <p className={cn("text-sm", g.main && "font-semibold")}>
                    {g.label} <span className="text-muted-foreground tabular-nums">· {rupees(g.price)}</span>
                  </p>
                  <div className="mt-2 space-y-2">
                    {g.cases.map(({ id, label, m }) => {
                      const parts: { key: SegKey; value: number }[] = [
                        { key: "cost", value: m.cost },
                        { key: "fee", value: m.fee },
                        { key: "profit", value: m.profit },
                      ];
                      const shown = parts.filter((p) => p.value > 0);
                      const total = shown.reduce((n, p) => n + p.value, 0);
                      const rowKey = `${g.label}|${id}`;
                      return (
                        <div key={id}>
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <span className="text-muted-foreground">{label}</span>
                            <span className={cn("text-right font-medium tabular-nums", marginTone(m.percent, m.profit, settings))}>
                              {m.profit < 0 ? `Loss ${rupees(-m.profit)}` : `${rupees(m.profit)} profit`} · {m.percent.toFixed(0)}%
                            </span>
                          </div>
                          <div
                            className="relative mt-1 h-5 rounded bg-card/70"
                            role="img"
                            aria-label={`${g.label}, ${label}: charged ${rupees(m.price)}; AI cost ${rupees(m.cost)}, gateway fee ${rupees(m.fee)}, ${m.profit < 0 ? `loss ${rupees(-m.profit)}` : `profit ${rupees(m.profit)}`}, margin ${m.percent.toFixed(0)}%.`}
                          >
                            <div className="absolute inset-y-0 left-0 flex gap-[2px]" style={{ width: pct(total) }}>
                              {shown.map((p, j) => (
                                <button
                                  key={p.key}
                                  type="button"
                                  tabIndex={-1}
                                  aria-hidden
                                  onMouseEnter={() => setHover({ key: rowKey, seg: p.key })}
                                  onMouseLeave={() => setHover(null)}
                                  onClick={() => setHover(hover?.key === rowKey && hover.seg === p.key ? null : { key: rowKey, seg: p.key })}
                                  className={cn(
                                    "h-full min-w-[3px] transition-opacity",
                                    j === 0 && "rounded-l",
                                    j === shown.length - 1 && "rounded-r",
                                    hover && !(hover.key === rowKey && hover.seg === p.key) && "opacity-60",
                                  )}
                                  style={{ width: `${(p.value / total) * 100}%`, background: SEG[p.key].color }}
                                />
                              ))}
                            </div>
                            {m.profit < 0 && <div className="absolute -inset-y-1 w-0.5 rounded bg-foreground" style={{ left: pct(m.price) }} aria-hidden />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-1 min-h-4 text-xs text-muted-foreground tabular-nums">
                    {hovered
                      ? `${hovered.c.label}, ${SEG[hovered.seg].label}: ${rupees(Math.abs(hovered.c.m[hovered.seg === "cost" ? "cost" : hovered.seg === "fee" ? "fee" : "profit"]))}, ${g.price > 0 ? Math.round((Math.abs(hovered.c.m[hovered.seg === "cost" ? "cost" : hovered.seg === "fee" ? "fee" : "profit"]) / g.price) * 100) : 0}% of ${rupees(g.price)}`
                      : g.cases.some((c) => c.m.profit < 0)
                        ? "Costs run past the price (the dark line)."
                        : ""}
                  </p>
                </div>
              );
            })}
          </div>
          {/* Only the AI cost differs between the cases, so the gap is the same for every price. */}
          <p className="mt-3 text-xs text-muted-foreground">
            Typical leaves {rupees(Math.max(0, costs.worst - costs.typical))} more profit than worst case on every price: only the AI cost changes between them.
          </p>
        </>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Price</th>
                <th className="px-3 py-2 font-medium">Case</th>
                <th className="px-3 py-2 text-right font-medium">Charged</th>
                <th className="px-3 py-2 text-right font-medium">AI cost</th>
                <th className="px-3 py-2 text-right font-medium">Gateway fee</th>
                <th className="px-3 py-2 text-right font-medium">Profit</th>
                <th className="py-2 pl-3 text-right font-medium">Margin</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) =>
                g.cases.map(({ id, label, m }, i) => (
                  <tr key={`${g.label}|${id}`} className={cn(i === 1 ? "border-b last:border-0" : "", g.main && "bg-primary/5", g.main && "font-medium")}>
                    {i === 0 && (
                      <td rowSpan={2} className="py-2 pr-3 align-top whitespace-nowrap">
                        {g.label}
                      </td>
                    )}
                    <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{label}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{rupees(m.price)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{rupees(m.cost)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{rupees(m.fee)}</td>
                    <td className={cn("px-3 py-2 text-right tabular-nums", m.profit < 0 ? "text-destructive" : "text-emerald-700")}>{m.profit < 0 ? `-${rupees(-m.profit)}` : rupees(m.profit)}</td>
                    <td className={cn("py-2 pl-3 text-right tabular-nums", marginTone(m.percent, m.profit, settings))}>{m.percent.toFixed(0)}%</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      )}

      {items.length > 0 && (
        <>
          <p className="mt-3 text-[11px] text-muted-foreground">AI cost per minute used:</p>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {used.map((d) => {
              const c = basis[d];
              return (
                <li key={d}>
                  <span className="font-medium">{d}</span> {rupees(c.paisePerMin)}{" "}
                  {c.source === "real" ? (
                    <span className="text-muted-foreground">from {c.interviews} interviews in the last 30 days</span>
                  ) : (
                    <span className="text-amber-700">your estimate (only {c.interviews} real interviews so far)</span>
                  )}
                  <span className="text-muted-foreground">; typical uses {Math.round(c.typicalShare * 100)}% of booked minutes</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function Segmented<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-grid grid-cols-2 gap-1 rounded-lg bg-muted/70 p-1">
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn("min-h-11 rounded-md px-3 text-xs font-medium sm:min-h-8", value === v ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export function marginTone(percent: number, profit: number, s: PackageSettings) {
  if (profit < 0) return "text-destructive";
  if (percent < s.minMarginPercent) return "text-amber-700";
  return "text-emerald-700";
}
