"use client";

// The dollar rate, the last daily price update and "Update now", shared by
// Settings → AI model prices and Mock interviews → Module settings → AI
// service. Both run the same update job (runAiPriceSyncAction).

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { runAiPriceSyncAction } from "@/actions/admin-ai-prices";
import { formatDateTime } from "@/lib/utils";
import type { AiPricesData } from "@/lib/admin/ai-prices-data";

/** Rupees, as the price list shows them. */
export const priceMoney = (r: number) => `₹${r.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export function AiPriceSyncStrip({ sync, onData }: { sync: AiPricesData["sync"]; onData: (d: AiPricesData) => void }) {
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const last = sync.summary;

  async function syncNow() {
    setSyncing(true);
    setError("");
    const res = await runAiPriceSyncAction().catch(() => ({ ok: false as const, error: "Couldn't run the update. Try again." }));
    setSyncing(false);
    if (!res.ok) setError(res.error);
    else onData(res.data);
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-muted/30 px-3 py-2 text-xs">
      <span>
        <span className="text-muted-foreground">1 USD = </span>
        <span className="font-medium tabular-nums">{sync.usdInr ? `₹${sync.usdInr.toFixed(2)}` : "not fetched yet"}</span>
        {sync.rateSource && sync.rateAt && (
          <span className="text-muted-foreground" suppressHydrationWarning>
            {" "}
            · {sync.rateSource}, {formatDateTime(sync.rateAt.slice(0, 10))}
          </span>
        )}
      </span>
      <span>
        <span className="text-muted-foreground">Last update: </span>
        {sync.lastRunAt ? <span suppressHydrationWarning>{formatDateTime(sync.lastRunAt)}</span> : "never"}
        {last && !last.error && (
          <span className="text-muted-foreground">
            {" "}
            · {last.updated} updated{last.fromAi ? `, ${last.fromAi} AI estimate${last.fromAi === 1 ? "" : "s"}` : ""}
            {last.newerForManual ? `, ${last.newerForManual} newer than yours` : ""}
          </span>
        )}
      </span>
      <Button variant="outline" className="ml-auto min-h-11 sm:min-h-9" onClick={syncNow} disabled={syncing}>
        <RefreshCw className={syncing ? "size-3.5 animate-spin" : "size-3.5"} aria-hidden />
        {syncing ? "Updating…" : "Update now"}
      </Button>
      {error && <p className="w-full text-destructive">{error}</p>}
      {last?.error && <p className="w-full text-destructive">{last.error}</p>}
      {last && !last.error && (last.notFound.length > 0 || last.aiNote) && (
        <p className="w-full text-muted-foreground">
          {last.notFound.length > 0 && <>No price found for {last.notFound.map((k) => k.split(":").slice(1).join(":")).join(", ")}. </>}
          {last.aiNote}
        </p>
      )}
    </div>
  );
}
