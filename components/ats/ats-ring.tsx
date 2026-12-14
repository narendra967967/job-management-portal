import { atsBand } from "@/lib/ats-reports/model";
import { cn } from "@/lib/utils";

/** The score as a ring, colored by band. Put the band's word beside it. */
export function AtsRing({ value, size, big = false }: { value: number; size: number; big?: boolean }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} className="fill-none stroke-muted" strokeWidth={big ? 9 : 11} />
        <circle cx="50" cy="50" r={r} className={cn("fill-none", atsBand(value).ring)} strokeWidth={big ? 9 : 11} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={cn("font-semibold tabular-nums", big ? "text-3xl" : "text-[11px]")}>{value}</span>
        {big && <span className="text-[10px] text-muted-foreground">out of 100</span>}
      </span>
    </span>
  );
}
