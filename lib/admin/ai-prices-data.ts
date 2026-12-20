import "server-only";

import { asc, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiKeys, aiModelPrices, aiPriceSync, aiUsageLog } from "@/db/schema";
import type { AiPriceSource, AiPriceSyncSummary } from "@/lib/ai-price-sync-model";
import { voiceProvider } from "@/lib/mock-interviews/voices";
import { AI_PROVIDER_DEFAULT_MODEL, type AiProvider } from "@/lib/types";

// Admin → Settings → AI model prices: the price list used to estimate the cost
// of AI calls (admin Monitoring → AI usage), and the models seen or set up
// that have no price yet.

export interface AiPriceRow {
  provider: AiProvider;
  model: string;
  /** Rupees per million tokens. */
  input: number;
  cached: number;
  output: number;
  source: AiPriceSource;
  /** For a price set by admin: what the daily update found, in rupees, when it differs. */
  latest: { input: number; cached: number; output: number; at: string } | null;
  updatedAt: string;
}

export interface AiPriceSyncStatus {
  usdInr: number | null;
  rateSource: string | null;
  rateAt: string | null;
  lastRunAt: string | null;
  summary: AiPriceSyncSummary | null;
}

export interface UnpricedModel {
  provider: AiProvider;
  model: string;
  /** AI calls on it in the last 90 days (0 = set up, not used yet). */
  calls: number;
}

/** A model the Mock interviews AI keys run on (Module settings → AI service shows their prices). */
export interface InterviewModel {
  slot: "primary" | "backup";
  provider: AiProvider;
  model: string;
}

export interface AiPricesData {
  rows: AiPriceRow[];
  unpriced: UnpricedModel[];
  sync: AiPriceSyncStatus;
  interviewModels: InterviewModel[];
}

export async function loadAiPrices(): Promise<AiPricesData> {
  const since = new Date(Date.now() - 90 * 86_400_000);
  const [rows, used, keys, [sync]] = await Promise.all([
    db.select().from(aiModelPrices).orderBy(asc(aiModelPrices.provider), asc(aiModelPrices.model)),
    db
      .select({ provider: aiUsageLog.provider, model: aiUsageLog.model, calls: sql<number>`count(*)::int` })
      .from(aiUsageLog)
      .where(gte(aiUsageLog.createdAt, since))
      .groupBy(aiUsageLog.provider, aiUsageLog.model)
      .orderBy(desc(sql`count(*)`)),
    db
      .select({ area: aiKeys.area, slot: aiKeys.slot, provider: aiKeys.provider, models: aiKeys.models, key: sql<boolean>`${aiKeys.keyCiphertext} is not null` })
      .from(aiKeys),
    db.select().from(aiPriceSync).where(eq(aiPriceSync.id, "app")),
  ]);
  const priced = new Set(rows.map((r) => `${r.provider}:${r.model}`));
  const unpriced = new Map<string, UnpricedModel>();
  for (const u of used) {
    // Voices are charged by the character, with their price in Interview settings → Conversation mode.
    if (voiceProvider(u.provider)) continue;
    const k = `${u.provider}:${u.model}`;
    if (!priced.has(k)) unpriced.set(k, { provider: u.provider as AiProvider, model: u.model, calls: u.calls });
  }
  // Models set up on the central keys (every group, primary and backup), even before their first call.
  for (const c of keys) {
    if (!c.key) continue;
    const groups = c.area === "app" ? ["quick", "writing", "reading", "admin"] : ["default"];
    for (const g of groups) {
      const model = c.models?.[g]?.trim() || AI_PROVIDER_DEFAULT_MODEL[c.provider];
      const k = `${c.provider}:${model}`;
      if (!priced.has(k) && !unpriced.has(k)) unpriced.set(k, { provider: c.provider, model, calls: 0 });
    }
  }
  const interviewModels: InterviewModel[] = keys
    .filter((c) => c.key && c.area === "interviews" && (c.slot === "primary" || c.slot === "backup"))
    .map((c) => ({ slot: c.slot as InterviewModel["slot"], provider: c.provider, model: c.models?.default?.trim() || AI_PROVIDER_DEFAULT_MODEL[c.provider] }))
    .sort((a, b) => (a.slot === b.slot ? 0 : a.slot === "primary" ? -1 : 1));
  return {
    interviewModels,
    rows: rows.map((r) => ({
      provider: r.provider,
      model: r.model,
      input: r.inputPerMTokPaise / 100,
      cached: r.cachedPerMTokPaise / 100,
      output: r.outputPerMTokPaise / 100,
      source: (["manual", "list", "ai"].includes(r.source) ? r.source : "manual") as AiPriceSource,
      latest:
        r.source === "manual" && r.latestInputPaise != null && r.latestOutputPaise != null && r.latestAt
          ? { input: r.latestInputPaise / 100, cached: (r.latestCachedPaise ?? 0) / 100, output: r.latestOutputPaise / 100, at: r.latestAt.toISOString() }
          : null,
      updatedAt: r.updatedAt.toISOString(),
    })),
    unpriced: [...unpriced.values()],
    sync: {
      usdInr: sync?.usdInr ?? null,
      rateSource: sync?.rateSource ?? null,
      rateAt: sync?.rateAt?.toISOString() ?? null,
      lastRunAt: sync?.lastRunAt?.toISOString() ?? null,
      summary: sync?.lastSummary ?? null,
    },
  };
}
