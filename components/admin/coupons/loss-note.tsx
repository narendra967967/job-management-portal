"use client";

// In a code's window: which AI interviews and packages this code would sell at a
// loss, before it's saved (lib/coupons/profit.ts). Only a warning; admin may mean it.

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { loadOffersAction } from "@/actions/admin-packages";
import { lossesWith, type CodeTerms, type Offers } from "@/lib/coupons/profit";
import { exact } from "@/lib/mock-interviews/admin-model";

export function LossNote({ terms }: { terms: CodeTerms[] }) {
  const [on, setOn] = useState<Offers | null>(null);
  useEffect(() => {
    let live = true;
    // Nothing to say if it doesn't load: saving the code doesn't depend on it.
    loadOffersAction()
      .then((r) => live && setOn(r))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!on) return null;
  const losses = lossesWith(on.offers, terms, on.gatewayFeePercent);
  if (!losses.length) return null;
  const commission = losses.some((l) => l.commissionPaise > 0);
  return (
    <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
      <p className="flex items-start gap-2 font-medium">
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        With this code you&apos;d lose money on {losses.length === 1 ? "one thing" : `${losses.length} things`} you sell
      </p>
      <ul className="mt-1.5 space-y-0.5 pl-5.5 tabular-nums">
        {losses.slice(0, 5).map((l) => (
          <li key={`${l.offer.target}-${l.offer.label}-${l.code.target}`}>
            {l.offer.label}: they pay {exact(l.paidPaise)}, you lose {exact(-l.profitPaise)}
          </li>
        ))}
        {losses.length > 5 && <li>and {losses.length - 5} more</li>}
      </ul>
      <p className="mt-1.5 pl-5.5">
        That&apos;s if every interview runs its full length, after the voice, the AI{commission ? ", the gateway fee and the partner's commission" : " and the gateway fee"}. Lower the discount, or leave these out of the code.
      </p>
    </div>
  );
}
