"use client";

// Public pricing: Monthly/Yearly switch (opens on Yearly), one glass card per
// plan and a feature comparison. Card bullets and the table both come from each
// plan's limits and switches (lib/plan-highlights.ts), never hand-typed text, so
// the page always matches what the app enforces (lib/entitlements.ts).
// Payments aren't built yet: signed-out visitors start the free trial; signed-in
// users manage their plan from Settings → Plan.

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Minus } from "lucide-react";
import { ACCENTS, formatMoney } from "@/lib/admin/plans-model";
import type { PublicPlan } from "@/lib/pricing";
import { planCompareRows, planHighlights } from "@/lib/plan-highlights";
import { cn } from "@/lib/utils";
import { ACTION_BUTTON_BG } from "@/components/ui/button";

type Interval = "monthly" | "yearly";
export type PricingCta = "signup" | "login" | "manage";

function savingsPct(p: PublicPlan): number | null {
  if (p.monthlyPrice <= 0 || p.yearlyPrice <= 0) return null;
  const pct = Math.round((1 - p.yearlyPrice / (p.monthlyPrice * 12)) * 100);
  return pct > 0 ? pct : null;
}

/** The interval a paid card shows: the chosen one, or the only one it offers. */
function shownInterval(p: PublicPlan, want: Interval): Interval {
  if (want === "yearly" && p.yearlyPrice > 0) return "yearly";
  if (want === "monthly" && p.monthlyPrice > 0) return "monthly";
  return p.yearlyPrice > 0 ? "yearly" : "monthly";
}

export function PricingPlans({
  plans,
  cta,
  trial,
  currentPlanId,
  aiInterviews = false,
}: {
  plans: PublicPlan[];
  cta: PricingCta;
  trial: boolean;
  currentPlanId: string | null;
  aiInterviews?: boolean;
}) {
  const [interval, setBilling] = useState<Interval>("yearly");
  const hasBoth = plans.some((p) => !p.isFree && p.monthlyPrice > 0 && p.yearlyPrice > 0);
  // The smallest yearly saving across plans, so the label is never overstated.
  const savings = plans.map(savingsPct).filter((v): v is number => v !== null);
  const saving = savings.length ? Math.min(...savings) : 0;
  // Every line comes from the plans' own values; a row shows only where plans differ.
  const rows = planCompareRows(plans, { interviews: aiInterviews, yearly: interval === "yearly" });

  return (
    <>
      {hasBoth && (
        <div className="mt-10 flex justify-center">
          <div role="radiogroup" aria-label="Billing period" className="glass-subtle inline-flex rounded-full p-1">
            {(["monthly", "yearly"] as const).map((iv) => (
              <button
                key={iv}
                type="button"
                role="radio"
                aria-checked={interval === iv}
                onClick={() => setBilling(iv)}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-medium transition-colors",
                  interval === iv ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {iv === "monthly" ? "Monthly" : "Yearly"}
                {iv === "yearly" && saving > 0 && (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      interval === "yearly" ? "bg-white/20" : "bg-emerald-500/15 text-emerald-700",
                    )}
                  >
                    Save about {saving}%
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Flex-wrap (not grid) so an odd last card centres on tablets. */}
      <div className={cn("mx-auto mt-10 flex flex-wrap justify-center gap-5", plans.length >= 3 ? "max-w-6xl" : "max-w-4xl")}>
        {plans.map((p, i) => (
          <PlanCard
            key={p.id}
            plan={p}
            prev={plans[i - 1]}
            interval={interval}
            interviews={aiInterviews}
            cta={cta}
            trial={trial}
            current={p.id === currentPlanId}
            threeUp={plans.length >= 3}
          />
        ))}
      </div>

      {rows.length > 0 && plans.length > 1 && (
        <div className="mx-auto mt-20 max-w-4xl">
          <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">Compare plans</h2>
          <div className="glass mt-8 overflow-hidden rounded-2xl">
            <table className="w-full table-fixed text-left text-sm">
              <caption className="sr-only">Features and limits by plan</caption>
              <thead>
                <tr className="border-b border-white/70">
                  <th scope="col" className="w-[40%] px-3 py-3 font-medium text-muted-foreground sm:px-5">Feature</th>
                  {plans.map((p) => (
                    <th key={p.id} scope="col" className="px-2 py-3 text-center font-semibold sm:px-3">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/60">
                {rows.map((r) => (
                  <tr key={r.label}>
                    <th scope="row" className="px-3 py-3 font-normal sm:px-5">{r.label}</th>
                    {plans.map((p, i) => {
                      const v = r.cells[i];
                      return (
                        <td key={p.id} className="px-2 py-3 text-center text-xs sm:px-3 sm:text-sm">
                          {v === true ? (
                            <Check className={cn("mx-auto size-4", ACCENTS[p.accent].check)} aria-label="Included" />
                          ) : v === false ? (
                            <Minus className="mx-auto size-4 text-muted-foreground/60" aria-label="Not included" />
                          ) : (
                            <span className="font-medium">{v}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

function PlanCard({
  plan: p,
  prev,
  interval,
  interviews,
  cta,
  trial,
  current,
  threeUp,
}: {
  plan: PublicPlan;
  /** The next cheaper plan, for "Everything in …, plus:". */
  prev?: PublicPlan;
  interval: Interval;
  interviews: boolean;
  cta: PricingCta;
  trial: boolean;
  current: boolean;
  /** Three or more plans: three cards per row on laptops. */
  threeUp: boolean;
}) {
  const accent = ACCENTS[p.accent];
  const iv = shownInterval(p, interval);
  const saving = savingsPct(p);
  // Public words; anything this plan doesn't include (0 or off) isn't listed.
  const { intro, items } = planHighlights(p, prev, { words: "public", interviews, yearly: iv === "yearly" });

  let price: string;
  let per: string;
  let note: string;
  if (p.isFree) {
    price = formatMoney(0, p.currency);
    per = "";
    note = p.freeDurationDays > 0 ? `Free for ${p.freeDurationDays} days, no card needed` : "Free, no card needed";
  } else if (iv === "yearly") {
    price = formatMoney(p.yearlyPrice, p.currency);
    per = "/year";
    note = `${formatMoney(Math.round(p.yearlyPrice / 12), p.currency)}/month, billed yearly${saving ? ` · Save ${saving}%` : ""}`;
  } else {
    price = formatMoney(p.monthlyPrice, p.currency);
    per = "/month";
    note = p.yearlyPrice > 0 ? `Or ${formatMoney(p.yearlyPrice, p.currency)}/year${saving ? `, save ${saving}%` : ""}` : "Billed monthly";
  }

  const href = cta === "manage" ? "/settings?tab=plan" : cta === "signup" ? "/signup" : "/login";
  const label =
    cta === "manage"
      ? current
        ? "Your current plan"
        : "Manage plan"
      : cta === "signup"
        ? p.isFree
          ? trial
            ? "Start free trial"
            : "Get started free"
          : `Choose ${p.name}`
        : "Log in";

  return (
    <div
      className={cn(
        "glass relative flex w-full flex-col rounded-3xl p-6 md:w-[calc(50%-0.625rem)]",
        threeUp && "lg:w-[calc(33.333%-0.84rem)]",
        p.popular && `ring-2 ${accent.ring}`,
      )}
    >
      {(p.popular || current) && (
        <span
          className={cn(
            "absolute -top-3 left-6 rounded-full px-3 py-1 text-xs font-semibold text-white shadow-sm bg-gradient-to-r",
            current ? "from-emerald-600 to-emerald-700" : accent.grad,
          )}
        >
          {current ? "Your plan" : "Most popular"}
        </span>
      )}

      <h3 className="text-lg font-semibold">{p.name}</h3>
      {p.summary && <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{p.summary}</p>}

      <div className="mt-5">
        <p className="flex items-baseline gap-1">
          <span className="text-4xl font-semibold tracking-tight tabular-nums">{price}</span>
          {per && <span className="text-sm text-muted-foreground">{per}</span>}
        </p>
        <p className="mt-1.5 text-xs text-muted-foreground">{note}</p>
      </div>

      <Link
        href={href}
        className={cn(
          "mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-medium transition-all active:translate-y-px",
          p.popular
            ? ACTION_BUTTON_BG
            : "glass-strong hover:bg-white/80",
        )}
      >
        {label} {!current && <ArrowRight className="size-4" aria-hidden />}
      </Link>

      {items.length > 0 && (
        <div className="mt-6 border-t border-white/70 pt-5">
          {intro && <p className="mb-3 text-sm font-medium">{intro}</p>}
          <ul className="space-y-2.5">
            {items.map((f) => (
              <li key={f} className="flex items-start gap-2.5 text-sm">
                <Check className={cn("mt-0.5 size-4 shrink-0", accent.check)} aria-hidden />
                <span>{f}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
