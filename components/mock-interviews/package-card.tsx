// One AI interview package as buyers see it (docs/interview-packs/spec.md P15–P16):
// actual price struck through, the package price, "Save X%", what's inside, how
// long it lasts, and no refunds. Shared by the in-app packages page, the public
// AI mock interviews page and the admin editor's preview, so all three match.

import { Ban, CalendarClock, Star } from "lucide-react";
import { rupees } from "@/lib/mock-interviews/model";
import { interviewCount, savingPercent, sortItems, type PackageItem } from "@/lib/mock-interviews/packages-model";
import { cn } from "@/lib/utils";

const LEVEL_TONE = {
  Easy: "bg-emerald-500/10 text-emerald-800",
  Medium: "bg-amber-500/15 text-amber-800",
  Hard: "bg-rose-500/10 text-rose-800",
} as const;

export interface PackageCardData {
  name: string;
  description: string;
  popular: boolean;
  items: PackageItem[];
  /** Paise. */
  actual: number;
  /** Paise: what the buyer pays. */
  price: number;
  validityDays: number;
}

/**
 * `marketing` is for the public AI mock interviews page: it calls the package a
 * mock interview package and shows the price per interview. The app and the
 * admin preview keep the in-app names.
 */
export function PackageCard({
  pkg,
  action,
  className,
  glass,
  marketing,
}: {
  pkg: PackageCardData;
  action?: React.ReactNode;
  className?: string;
  glass?: boolean;
  marketing?: boolean;
}) {
  const save = savingPercent({ actual: pkg.actual, package: pkg.price });
  const items = sortItems(pkg.items);
  const n = interviewCount(items);
  return (
    <div
      className={cn(
        "relative flex h-full flex-col rounded-2xl p-4 sm:p-5",
        glass ? "glass" : "border bg-card shadow-sm",
        pkg.popular && "border-amber-400/70 ring-2 ring-amber-400/25",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-wide text-primary uppercase">{marketing ? "Mock interview package" : "AI mock interviews"}</p>
          <h3 className="mt-0.5 text-lg font-semibold break-words">{pkg.name.trim() || "Package name"}</h3>
        </div>
        {pkg.popular && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] font-medium text-amber-800">
            <Star className="size-3" aria-hidden /> Popular
          </span>
        )}
      </div>
      {pkg.description.trim() && <p className="mt-1 text-sm text-muted-foreground">{pkg.description}</p>}

      <div className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-3xl font-semibold tracking-tight tabular-nums">{rupees(pkg.price)}</span>
        {pkg.actual > pkg.price && <s className="text-sm text-muted-foreground tabular-nums">{rupees(pkg.actual)}</s>}
        {save > 0 && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">Save {save}%</span>}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {n} {marketing ? "mock" : "AI"} {n === 1 ? "interview" : "interviews"}
        {marketing && n > 1 && <> · about {rupees(Math.round(pkg.price / n / 100) * 100)} each</>}
      </p>

      {/* The count sits right before what it counts ("2× Easy 15 min"), so it reads as one line. */}
      <ul className="mt-4 divide-y rounded-xl border bg-muted/30" aria-label="What's inside">
        {items.map((it) => (
          <li key={`${it.difficulty}-${it.durationMin}`} className="flex items-center gap-2.5 px-3 py-2 text-sm">
            <span className="w-7 shrink-0 font-semibold tabular-nums">{it.count}×</span>
            <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-medium", LEVEL_TONE[it.difficulty])}>{it.difficulty}</span>
            <span>{it.durationMin} min</span>
          </li>
        ))}
      </ul>

      {/* Exact days and when they start counting, not "3 months" (owner, December 7, 2026). */}
      {/* Validity and no refunds both stand out, so nobody buys without seeing them (owner, December 7, 2026). */}
      <ul className="mt-4 space-y-1.5 text-xs text-muted-foreground">
        <li className="flex items-start gap-1.5">
          <CalendarClock className="mt-px size-3.5 shrink-0 text-primary" aria-hidden />
          <span>
            <strong className="font-semibold text-foreground">
              Valid for {Number.isInteger(pkg.validityDays) && pkg.validityDays > 0 ? `${pkg.validityDays} ${pkg.validityDays === 1 ? "day" : "days"}` : "…"}
            </strong>{" "}
            from the day you buy
          </span>
        </li>
        <li className="flex items-start gap-1.5">
          <Ban className="mt-px size-3.5 shrink-0 text-rose-600" aria-hidden />
          <span>
            <strong className="font-semibold text-rose-700">No refunds</strong> once bought, even for credits you don&apos;t use
          </span>
        </li>
      </ul>
      {action && <div className="mt-auto pt-4">{action}</div>}
    </div>
  );
}
