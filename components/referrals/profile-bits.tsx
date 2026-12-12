"use client";

// Pieces the admin's partner page and the partner's own dashboard share, so the
// two stay the same profile.

import { Globe } from "lucide-react";
import { money } from "@/components/admin/ui/chart-blocks";
import { COMMISSION_STATUS_LABELS, type Balances, type CommissionStatus } from "@/lib/referrals/model";
import { cn } from "@/lib/utils";

/** How the earned money splits; the bar and the boxes share these colors. */
const SPLIT = [
  { status: "paid", key: "paidPaise", color: "bg-emerald-600" },
  { status: "available", key: "availablePaise", color: "bg-primary" },
  { status: "pending", key: "pendingPaise", color: "bg-amber-500" },
] as const;

function EarningBox({ label, value, dot, onClick }: { label: string; value: string; dot?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title="See these sales" className="rounded-xl bg-muted/50 px-3 py-2.5 text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {dot && <span className={cn("size-2 rounded-full", dot)} aria-hidden />}
        {label}
      </span>
      <span className="mt-0.5 block text-base font-semibold tabular-nums">{value}</span>
    </button>
  );
}

/** The bar of paid / available / pending, and a box per number that opens the sales behind it. */
export function EarningsSplit({ balance: b, onPick }: { balance: Balances; onPick: (s: "all" | CommissionStatus) => void }) {
  return (
    <>
      <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        {b.earnedPaise > 0 && SPLIT.map((x) => b[x.key] > 0 && <span key={x.status} className={cn("h-full", x.color)} style={{ width: `${(b[x.key] / b.earnedPaise) * 100}%` }} />)}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <EarningBox label="Earned" value={money(b.earnedPaise)} onClick={() => onPick("all")} />
        {SPLIT.map((x) => (
          <EarningBox key={x.status} label={COMMISSION_STATUS_LABELS[x.status]} value={money(b[x.key])} dot={x.color} onClick={() => onPick(x.status)} />
        ))}
        <EarningBox label="Sales" value={b.sales.toLocaleString("en-IN")} onClick={() => onPick("all")} />
        <EarningBox label="Brought in" value={money(b.revenuePaise)} onClick={() => onPick("all")} />
      </div>
    </>
  );
}

/** Where they promote, as chips. */
export function PromoLinks({ links }: { links: string[] }) {
  if (!links.length) return null;
  return (
    <ul aria-label="Where they promote" className="mt-3 flex flex-wrap gap-2">
      {links.map((l) => (
        <li key={l} className="max-w-full">
          <a href={l} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border bg-background/60 px-3 text-xs font-medium hover:border-primary/40 hover:text-primary sm:min-h-8">
            <Globe className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{l.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The tabs over the records; the panel below uses id "partner-records". */
export function RecordTabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: readonly { id: T; label: string }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex rounded-xl bg-muted/70 p-1">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          id={`tab-${t.id}`}
          aria-selected={value === t.id}
          aria-controls="partner-records"
          onClick={() => onChange(t.id)}
          className={cn("min-h-11 rounded-lg px-4 text-sm font-medium transition-colors sm:min-h-8", value === t.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
