"use client";

// Mock interviews → Module settings → AI service: what the interview models
// cost, read from Settings → AI model prices (the one place prices are kept).
// Each interview's AI cost and AI usage both use these rows. Editing stays on
// the Settings page; "Update now" runs the same daily update as there.

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { TableBox } from "@/components/admin/ui/data-table";
import { InfoTip } from "@/components/ui/info-tip";
import { AiPriceSyncStrip, priceMoney } from "@/components/admin/settings/ai-price-sync-strip";
import { AI_PRICE_SOURCE_LABELS } from "@/lib/ai-price-sync-model";
import { AI_PROVIDER_LABELS } from "@/lib/types";
import type { AiPricesData } from "@/lib/admin/ai-prices-data";

const PRICES_URL = "/jmp-admin/settings?section=ai-prices";

export function InterviewModelPrices({ initial }: { initial: AiPricesData }) {
  const [data, setData] = useState(initial);
  const rows = data.interviewModels.map((m) => ({ ...m, price: data.rows.find((r) => r.provider === m.provider && r.model === m.model) ?? null }));
  const missing = [...new Set(rows.filter((r) => !r.price).map((r) => `${r.model} on ${AI_PROVIDER_LABELS[r.provider] ?? r.provider}`))];

  return (
    <section className="rounded-2xl border bg-card p-4 md:p-5">
      <h2 className="flex items-center gap-1.5 text-base font-semibold">
        AI model prices
        <InfoTip label="About interview AI prices">
          Each interview&apos;s AI cost is worked out from the tokens it used and the price of the model each call ran on,
          from Settings → AI model prices. AI usage uses the same prices, so the two always agree. Prices update every day;
          to change one, open the full list. A change applies to calls made after it, never to past interviews.
        </InfoTip>
      </h2>

      <AiPriceSyncStrip sync={data.sync} onData={setData} />

      {missing.length > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
          <span>
            No price for {missing.join(" or ")}, so interview calls on it show no AI cost.{" "}
            <Link href={PRICES_URL} className="font-medium text-primary hover:underline">
              Add it in AI model prices
            </Link>
          </span>
        </p>
      )}

      <div className="mt-3">
        {rows.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
            No Mock interviews AI key is set up yet, so there are no models to price.
          </p>
        ) : (
          <TableBox minWidth={640}>
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Key</th>
                <th className="px-3 py-2 font-medium">Model</th>
                <th className="px-3 py-2 font-medium">Provider</th>
                <th className="px-3 py-2 text-right font-medium">Input</th>
                <th className="px-3 py-2 text-right font-medium">Cached input</th>
                <th className="px-3 py-2 text-right font-medium">Output</th>
                <th className="px-3 py-2 font-medium">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.slot}>
                  <td className="px-3 py-2 text-muted-foreground">{r.slot === "primary" ? "Primary" : "Backup"}</td>
                  <td className="px-3 py-2 font-medium">{r.model}</td>
                  <td className="px-3 py-2 text-muted-foreground">{AI_PROVIDER_LABELS[r.provider] ?? r.provider}</td>
                  {r.price ? (
                    <>
                      <td className="px-3 py-2 text-right tabular-nums">{priceMoney(r.price.input)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {r.price.cached ? priceMoney(r.price.cached) : <span className="text-muted-foreground">as input</span>}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{priceMoney(r.price.output)}</td>
                      <td className="px-3 py-2">
                        <Badge variant={r.price.source === "ai" ? "warning" : r.price.source === "list" ? "success" : "neutral"}>
                          {AI_PRICE_SOURCE_LABELS[r.price.source]}
                        </Badge>
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="px-3 py-2 text-right text-muted-foreground">-</td>
                      <td className="px-3 py-2 text-right text-muted-foreground">-</td>
                      <td className="px-3 py-2 text-right text-muted-foreground">-</td>
                      <td className="px-3 py-2">
                        <Badge variant="warning">No price</Badge>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </TableBox>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          Prices in ₹ per million tokens.{" "}
          <Link href={PRICES_URL} className="font-medium text-primary hover:underline">
            Change prices in Settings → AI model prices
          </Link>
        </p>
      </div>
    </section>
  );
}
