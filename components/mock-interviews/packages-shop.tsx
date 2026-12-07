"use client";

// Mock interviews → AI interview packages (docs/interview-packs/spec.md P15–P18).
// The buyer's unused credits, the packages on sale, and a confirm-and-pay step.
// Build step 1: sample data; paying isn't wired yet.

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Bot, CalendarClock, CheckCircle2, Info, PackageOpen, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { PackageCard, type PackageCardData } from "@/components/mock-interviews/package-card";
import { CtaGlow, ctaClass } from "@/components/mock-interviews/cta";
import { longDate, rupees } from "@/lib/mock-interviews/model";
import { interviewCount, savingPercent, sortItems, typeLabel, validityLabel } from "@/lib/mock-interviews/packages-model";
import type { MyCredit } from "@/lib/mock-interviews/packages-sample";
import { useMounted } from "@/lib/use-mounted";
import { cn } from "@/lib/utils";

type ShopPackage = PackageCardData & { id: string };
const SOON_MS = 7 * 86_400_000;

export function PackagesShop({ packages, credits, openId }: { packages: ShopPackage[]; credits: MyCredit[]; openId?: string }) {
  const mounted = useMounted();
  const [buying, setBuying] = useState<ShopPackage | null>(null);
  // A link from the public page (?package=) opens that package's checkout.
  useEffect(() => {
    const p = openId ? packages.find((x) => x.id === openId) : undefined;
    if (p) setBuying(p);
  }, [openId, packages]);
  const left = credits.filter((c) => c.left > 0);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex items-center gap-3 bg-gradient-to-r from-primary/12 via-violet-500/8 to-transparent p-4 md:p-5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm">
            <PackageOpen className="size-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight">AI interview packages</h1>
            <p className="text-sm text-muted-foreground">
              Buy several AI mock interviews at once for less than booking them one by one. Each one is for the exact level and length shown.
            </p>
          </div>
        </div>
      </section>

      {left.length > 0 && <MyCredits credits={left} mounted={mounted} />}

      {packages.length === 0 ? (
        <p className="rounded-2xl border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">No AI interview packages are on sale right now.</p>
      ) : (
        <section aria-label="Packages on sale">
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-3">
            {packages.map((p) => (
              <PackageCard
                key={p.id}
                pkg={p}
                action={
                  <Button variant="action" size="lg" className="w-full" onClick={() => setBuying(p)}>
                    Buy for {rupees(p.price)}
                  </Button>
                }
              />
            ))}
          </div>
        </section>
      )}

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Packages are for AI mock interviews only, not Expert interviews or Lead management. Credits included with your plan are used first, then package credits,
        then you pay per interview.
      </p>

      <BuyDialog pkg={buying} mounted={mounted} onClose={() => setBuying(null)} />
    </div>
  );
}

/** Unused credits, by interview type (P17–P18). */
function MyCredits({ credits, mounted }: { credits: MyCredit[]; mounted: boolean }) {
  const total = credits.reduce((n, c) => n + c.left, 0);
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm md:p-5" aria-labelledby="my-credits">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="my-credits" className="flex items-center gap-2 text-base font-semibold">
          <Sparkles className="size-4 text-primary" aria-hidden />
          Your AI interview credits
        </h2>
        <span className="text-sm text-muted-foreground">{total} left</span>
      </div>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-3">
        {credits.map((c) => {
          const soon = mounted && new Date(c.expiresAt).getTime() - Date.now() < SOON_MS;
          return (
            <li key={`${c.difficulty}-${c.durationMin}-${c.packageName}`} className={cn("rounded-xl border p-3", soon ? "border-amber-400/70 bg-amber-50/60" : "bg-white/50")}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{typeLabel(c)}</span>
                <span className="text-sm tabular-nums">
                  <strong>{c.left}</strong> of {c.total} left
                </span>
              </div>
              <p className={cn("mt-1 flex items-center gap-1 text-xs", soon ? "font-medium text-amber-800" : "text-muted-foreground")}>
                {soon ? <AlertTriangle className="size-3.5 shrink-0" aria-hidden /> : <CalendarClock className="size-3.5 shrink-0" aria-hidden />}
                {soon ? "Expires " : "Use by "}
                {mounted ? longDate(c.expiresAt) : "…"} · {c.packageName}
              </p>
              <Link
                href={`/mock-interviews/ai/new?level=${c.difficulty}&length=${c.durationMin}`}
                className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline sm:min-h-0"
              >
                Book with a credit
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Confirm what's being bought, then pay (P4, P5, P15, P26). Sample: paying isn't wired. */
function BuyDialog({ pkg, mounted, onClose }: { pkg: ShopPackage | null; mounted: boolean; onClose: () => void }) {
  const items = pkg ? sortItems(pkg.items) : [];
  const n = interviewCount(items);
  const until = pkg && mounted ? longDate(new Date(Date.now() + pkg.validityDays * 86_400_000).toISOString()) : "";
  const save = pkg ? savingPercent({ actual: pkg.actual, package: pkg.price }) : 0;
  return (
    <Dialog open={pkg !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bot className="size-4 text-primary" aria-hidden />
            {pkg?.name}
          </DialogTitle>
          <DialogDescription>
            {n} AI mock {n === 1 ? "interview" : "interviews"}, to use by {until || "…"}.
          </DialogDescription>
        </DialogHeader>
        {pkg && (
          <div className="space-y-3 text-sm">
            <ul className="divide-y rounded-xl border">
              {items.map((it) => (
                <li key={`${it.difficulty}-${it.durationMin}`} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span>{typeLabel(it)}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {it.count} {it.count === 1 ? "credit" : "credits"}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex items-baseline justify-between gap-2 rounded-xl bg-muted/50 px-3 py-2.5">
              <span className="text-muted-foreground">You pay</span>
              <span className="flex items-baseline gap-2">
                {pkg.actual > pkg.price && <s className="text-xs text-muted-foreground tabular-nums">{rupees(pkg.actual)}</s>}
                <span className="text-xl font-semibold tabular-nums">{rupees(pkg.price)}</span>
              </span>
            </div>
            {save > 0 && (
              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="size-3.5" aria-hidden />
                Save {save}% on the full price
              </p>
            )}
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                Each credit is for that exact level and length. Credits last {validityLabel(pkg.validityDays)} from today.
              </li>
              <li className="flex gap-2">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>
                  No refunds, including credits you don&apos;t use.{" "}
                  <a href="/refunds" target="_blank" rel="noopener" className="underline underline-offset-2 hover:text-foreground">
                    Refund policy
                  </a>
                </span>
              </li>
            </ul>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <CtaGlow className="w-full sm:w-auto">
            <button
              type="button"
              className={cn(ctaClass({ size: "md" }), "w-full sm:w-auto")}
              onClick={() => toast.info("Sample screen", "Paying for AI interview packages comes in the backend step.")}
            >
              Pay {pkg ? rupees(pkg.price) : ""}
            </button>
          </CtaGlow>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
