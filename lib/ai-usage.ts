import "server-only";

import { db } from "@/lib/db";
import { aiModelPrices, aiUsageLog, mockInterviewConfig } from "@/db/schema";
import { eq } from "drizzle-orm";
import { aiCostPaise, type AiFeature, type AiKeyKind } from "@/lib/ai-usage-model";
import { addFreeTokens } from "@/lib/ai-allowance";
import type { AiProvider } from "@/lib/types";

// Writes one ai_usage_log row per AI call (admin Monitoring → AI usage). Called
// by the shared AI functions in lib/ai.ts after every provider call, whether it
// worked or not. It must never get in the way of the call: errors are logged
// to the console and swallowed. No prompt or reply text is stored.

export interface AiUsageEntry {
  feature: AiFeature;
  keyKind: AiKeyKind;
  userId?: string | null;
  provider: AiProvider;
  model: string;
  tokensIn: number;
  tokensCached: number;
  tokensOut: number;
  ok: boolean;
  error?: string | null;
  durationMs: number;
  /** Central AI: which of the area's keys made the call, and why the backup was used. */
  keySlot?: "primary" | "backup" | null;
  fallbackReason?: string | null;
  /** A counted call by a user on a free plan: also adds to their free total (central AI D11). */
  freePlan?: boolean;
}

type Price = { inputPerMTok: number; cachedPerMTok: number; outputPerMTok: number };

// Prices change rarely; read them at most once a minute per server.
let cache: { at: number; models: Map<string, Price>; modulePrice: Price | null } | null = null;
const PRICE_TTL_MS = 60_000;

async function prices() {
  if (cache && Date.now() - cache.at < PRICE_TTL_MS) return cache;
  const [rows, [m]] = await Promise.all([
    db.select().from(aiModelPrices),
    db
      .select({
        input: mockInterviewConfig.aiInputCostPerMTokPaise,
        cached: mockInterviewConfig.aiCachedInputCostPerMTokPaise,
        output: mockInterviewConfig.aiOutputCostPerMTokPaise,
      })
      .from(mockInterviewConfig)
      .where(eq(mockInterviewConfig.id, "app")),
  ]);
  const models = new Map<string, Price>(
    rows.map((r) => [`${r.provider}:${r.model}`, { inputPerMTok: r.inputPerMTokPaise, cachedPerMTok: r.cachedPerMTokPaise, outputPerMTok: r.outputPerMTokPaise }]),
  );
  const modulePrice = m && (m.input > 0 || m.output > 0) ? { inputPerMTok: m.input, cachedPerMTok: m.cached, outputPerMTok: m.output } : null;
  cache = { at: Date.now(), models, modulePrice };
  return cache;
}

/** Forget cached prices (after admin saves new ones). */
export function clearAiPriceCache() {
  cache = null;
}

/** The estimated cost of a call in paise, or null when its model has no price.
 *  The Mock interviews key uses Module settings' prices, like the interviews do. */
export async function estimateCostPaise(e: Pick<AiUsageEntry, "keyKind" | "provider" | "model" | "tokensIn" | "tokensCached" | "tokensOut">): Promise<number | null> {
  const p = await prices();
  const price = e.keyKind === "module" ? (p.modulePrice ?? p.models.get(`${e.provider}:${e.model}`)) : p.models.get(`${e.provider}:${e.model}`);
  return price ? aiCostPaise(e, price) : null;
}

export async function logAiUsage(e: AiUsageEntry): Promise<void> {
  try {
    const costPaise = e.ok || e.tokensIn || e.tokensOut ? await estimateCostPaise(e) : null;
    await db.insert(aiUsageLog).values({
      feature: e.feature,
      keyKind: e.keyKind,
      userId: e.userId ?? null,
      provider: e.provider,
      model: e.model.slice(0, 200),
      tokensIn: Math.max(0, Math.round(e.tokensIn)),
      tokensCached: Math.max(0, Math.round(e.tokensCached)),
      tokensOut: Math.max(0, Math.round(e.tokensOut)),
      ok: e.ok,
      error: e.error ? e.error.slice(0, 40) : null,
      durationMs: Math.max(0, Math.round(e.durationMs)),
      costPaise,
      keySlot: e.keySlot ?? null,
      fallbackReason: e.fallbackReason ? e.fallbackReason.slice(0, 40) : null,
      freePlan: !!e.freePlan,
    });
    if (e.freePlan && e.userId) await addFreeTokens(e.userId, Math.round(e.tokensIn + e.tokensOut));
  } catch (err) {
    console.error("[ai-usage] couldn't log an AI call:", err instanceof Error ? err.message : err);
  }
}
