import "server-only";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { aiModelPrices, aiPriceSync, appAiConfig } from "@/db/schema";
import { adminAiComplete } from "@/lib/ai";
import { clearAiPriceCache } from "@/lib/ai-usage";
import { aiErrorKind } from "@/lib/ai-usage-model";
import { loadAiPrices } from "@/lib/admin/ai-prices-data";
import { parseJsonObject } from "@/lib/mock-interviews/prompts";
import {
  isSaneUsdInr,
  listCandidates,
  parseListPricing,
  usdPerTokenToPaise,
  type AiPriceSyncSummary,
  type ListPrice,
} from "@/lib/ai-price-sync-model";
import type { AiProvider } from "@/lib/types";

// The daily AI model price update (admin Settings → AI model prices; cron route
// /api/cron/ai-prices, also "Update now" on the card). For every model priced,
// used in the last 90 days or set up on our keys:
//   1. OpenRouter's public model list (no key) gives the price in dollars. A
//      price filled in by this update changes with it; one an admin typed is
//      kept, and what the list says is stored beside it to use with one click.
//   2. Models the list doesn't have and that have no price yet are asked of
//      the admin AI key once, saved as "AI estimate" for an admin to confirm.
// Dollars become rupees at today's rate (Frankfurter, falling back to
// open.er-api.com, then to the last rate used). Nothing about users is sent.

const LIST_URL = "https://openrouter.ai/api/v1/models";
const RATE_SOURCES: { name: string; url: string; read: (j: unknown) => unknown }[] = [
  { name: "Frankfurter", url: "https://api.frankfurter.app/latest?from=USD&to=INR", read: (j) => (j as { rates?: { INR?: unknown } })?.rates?.INR },
  { name: "ExchangeRate-API", url: "https://open.er-api.com/v6/latest/USD", read: (j) => (j as { rates?: { INR?: unknown } })?.rates?.INR },
];
const FETCH_TIMEOUT_MS = 20_000;
/** At most this many models go to AI in one run, in one call. */
const AI_MAX_MODELS = 10;

export interface PriceSyncDeps {
  fetchList: () => Promise<Map<string, ListPrice>>;
  fetchRate: () => Promise<{ rate: number; source: string } | null>;
  askAi: (models: { provider: AiProvider; model: string }[]) => Promise<Map<string, ListPrice>>;
}

export interface PriceSyncOptions {
  /** Only these models (the checks use it so a test run touches nothing else). */
  only?: { provider: AiProvider; model: string }[];
  deps?: Partial<PriceSyncDeps>;
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { accept: "application/json" }, cache: "no-store" });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
}

/** OpenRouter's list, by id and by dated slug: id → dollars per token. */
async function fetchOpenRouterList(): Promise<Map<string, ListPrice>> {
  const j = (await getJson(LIST_URL)) as { data?: { id?: unknown; canonical_slug?: unknown; pricing?: unknown }[] };
  if (!Array.isArray(j?.data)) throw new Error("OpenRouter's model list came back in an unexpected shape");
  const out = new Map<string, ListPrice>();
  for (const m of j.data) {
    if (typeof m.id !== "string" || m.id.includes(":")) continue; // skip :batch, :free and other variants
    const price = parseListPricing(m.pricing);
    if (!price) continue;
    out.set(m.id.toLowerCase(), price);
    if (typeof m.canonical_slug === "string" && !out.has(m.canonical_slug.toLowerCase())) out.set(m.canonical_slug.toLowerCase(), price);
  }
  if (out.size === 0) throw new Error("OpenRouter's model list had no prices");
  return out;
}

async function fetchUsdInr(): Promise<{ rate: number; source: string } | null> {
  for (const s of RATE_SOURCES) {
    try {
      const rate = s.read(await getJson(s.url));
      if (isSaneUsdInr(rate)) return { rate, source: s.name };
    } catch (e) {
      console.warn(`[ai-prices] ${s.name} rate failed:`, e instanceof Error ? e.message : e);
    }
  }
  return null;
}

const aiReply = z.object({
  prices: z.array(
    z.object({
      id: z.coerce.number().int(),
      input: z.number().positive().max(500).nullable(),
      cached: z.number().min(0).max(500).nullable().optional(),
      output: z.number().positive().max(2000).nullable(),
    }),
  ),
});

/** Asks the admin AI key for list prices it knows, in dollars per million tokens. */
async function askAdminAi(models: { provider: AiProvider; model: string }[]): Promise<Map<string, ListPrice>> {
  const system =
    "You know the public API list prices of AI models. Reply with JSON only. Give the most recent standard list price you know for each model; an admin checks it before relying on it. Use null only for a model you don't recognize.";
  const user = [
    "Give the standard API price in US dollars per 1 million tokens for each model below: input, cached input (null if the provider has no cached price) and output.",
    'Reply as {"prices":[{"id":<the number>,"input":number|null,"cached":number|null,"output":number|null}]}.',
    "",
    ...models.map((m, i) => `${i + 1}. ${m.model} (on ${m.provider})`),
  ].join("\n");
  const text = await adminAiComplete(system, user, 800, { feature: "price_lookup", temperature: 0, timeoutMs: 60_000 });
  const parsed = aiReply.safeParse(parseJsonObject(text));
  if (!parsed.success) throw new Error("The AI reply wasn't in the expected format");
  const out = new Map<string, ListPrice>();
  for (const p of parsed.data.prices) {
    const m = models[p.id - 1];
    if (!m || p.input == null || p.output == null) continue;
    // Dollars per million tokens here; stored per token like the list.
    out.set(`${m.provider}:${m.model}`, { input: p.input / 1e6, cached: (p.cached ?? 0) / 1e6, output: p.output / 1e6 });
  }
  return out;
}

function findInList(list: Map<string, ListPrice>, provider: AiProvider, model: string): ListPrice | null {
  for (const id of listCandidates(provider, model)) {
    const p = list.get(id);
    if (p) return p;
  }
  return null;
}

const toPaise = (p: ListPrice, rate: number) => ({
  input: usdPerTokenToPaise(p.input, rate),
  cached: usdPerTokenToPaise(p.cached, rate),
  output: usdPerTokenToPaise(p.output, rate),
});

/** Runs the update. Throws only when it can't run at all (no list, or no rate ever). */
export async function runAiPriceSync(opts: PriceSyncOptions = {}): Promise<AiPriceSyncSummary> {
  const deps: PriceSyncDeps = { fetchList: fetchOpenRouterList, fetchRate: fetchUsdInr, askAi: askAdminAi, ...opts.deps };
  const now = new Date();
  const [saved] = await db.select().from(aiPriceSync).where(eq(aiPriceSync.id, "app"));

  const summary: AiPriceSyncSummary = { updated: 0, newerForManual: 0, fromAi: 0, notFound: [] };
  const finish = async (rate?: { rate: number; source: string; at: Date }) => {
    // A test run on a few models doesn't replace the real run's status.
    if (opts.only) return;
    const values = {
      lastRunAt: now,
      lastSummary: summary,
      ...(rate ? { usdInr: rate.rate, rateSource: rate.source, rateAt: rate.at } : {}),
    };
    await db.insert(aiPriceSync).values({ id: "app", ...values }).onConflictDoUpdate({ target: aiPriceSync.id, set: values });
  };

  // Today's rate, or the last one used.
  const fresh = await deps.fetchRate();
  const rate = fresh ? { ...fresh, at: now } : saved?.usdInr && saved.rateSource && saved.rateAt ? { rate: saved.usdInr, source: saved.rateSource, at: saved.rateAt } : null;
  if (!rate) {
    summary.error = "Couldn't get the dollar-to-rupee rate, and there's no earlier one to use.";
    await finish();
    throw new Error(summary.error);
  }

  let list: Map<string, ListPrice>;
  try {
    list = await deps.fetchList();
  } catch (e) {
    summary.error = `Couldn't read OpenRouter's model list: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
    await finish(fresh ? rate : undefined);
    throw new Error(summary.error);
  }

  // Every model to price: priced already, used lately, or set up on our keys.
  const { rows: priced, unpriced } = await loadAiPrices();
  const same = (a: { provider: string; model: string }) => (b: { provider: string; model: string }) => a.provider === b.provider && a.model === b.model;
  const inScope = (m: { provider: string; model: string }) => !opts.only || opts.only.some(same(m));
  const rows = await db.select().from(aiModelPrices);
  const byKey = new Map(rows.map((r) => [`${r.provider}:${r.model}`, r]));
  const models = [...priced.map((r) => ({ provider: r.provider, model: r.model })), ...unpriced.map((u) => ({ provider: u.provider, model: u.model }))].filter(inScope);
  if (opts.only) for (const m of opts.only) if (!models.some(same(m))) models.push(m);

  const missing: { provider: AiProvider; model: string }[] = [];
  for (const m of models) {
    const found = findInList(list, m.provider, m.model);
    const row = byKey.get(`${m.provider}:${m.model}`);
    if (!found) {
      // A model with a price keeps it; one without goes to AI below.
      if (!row) missing.push(m);
      else summary.notFound.push(`${m.provider}:${m.model}`);
      continue;
    }
    const p = toPaise(found, rate.rate);
    if (!row) {
      await db.insert(aiModelPrices).values({ provider: m.provider, model: m.model, source: "list", inputPerMTokPaise: p.input, cachedPerMTokPaise: p.cached, outputPerMTokPaise: p.output });
      summary.updated++;
    } else if (row.source === "manual") {
      const differs = p.input !== row.inputPerMTokPaise || p.cached !== row.cachedPerMTokPaise || p.output !== row.outputPerMTokPaise;
      await db
        .update(aiModelPrices)
        .set(
          differs
            ? { latestInputPaise: p.input, latestCachedPaise: p.cached, latestOutputPaise: p.output, latestSource: "list", latestAt: now, updatedAt: row.updatedAt }
            : { latestInputPaise: null, latestCachedPaise: null, latestOutputPaise: null, latestSource: null, latestAt: null, updatedAt: row.updatedAt },
        )
        .where(and(eq(aiModelPrices.provider, m.provider), eq(aiModelPrices.model, m.model)));
      if (differs) summary.newerForManual++;
    } else {
      const changed = row.source !== "list" || p.input !== row.inputPerMTokPaise || p.cached !== row.cachedPerMTokPaise || p.output !== row.outputPerMTokPaise;
      if (changed) {
        await db
          .update(aiModelPrices)
          .set({ source: "list", inputPerMTokPaise: p.input, cachedPerMTokPaise: p.cached, outputPerMTokPaise: p.output, updatedBy: null })
          .where(and(eq(aiModelPrices.provider, m.provider), eq(aiModelPrices.model, m.model)));
        summary.updated++;
      }
    }
  }

  // Models the list doesn't have and nobody has priced: ask AI once.
  if (missing.length) {
    const [cfg] = await db.select({ key: appAiConfig.adminKeyCiphertext }).from(appAiConfig).limit(1);
    if (!cfg?.key && !opts.deps?.askAi) {
      summary.aiNote = "No admin AI key, so models missing from the list weren't estimated.";
      summary.notFound.push(...missing.map((m) => `${m.provider}:${m.model}`));
    } else {
      const ask = missing.slice(0, AI_MAX_MODELS);
      try {
        const got = await deps.askAi(ask);
        for (const m of missing) {
          const price = got.get(`${m.provider}:${m.model}`);
          if (!price) {
            summary.notFound.push(`${m.provider}:${m.model}`);
            continue;
          }
          const p = toPaise(price, rate.rate);
          await db
            .insert(aiModelPrices)
            .values({ provider: m.provider, model: m.model, source: "ai", inputPerMTokPaise: p.input, cachedPerMTokPaise: p.cached, outputPerMTokPaise: p.output })
            .onConflictDoNothing();
          summary.fromAi++;
        }
      } catch (e) {
        // A short reason only: a provider's message can quote more than we want to keep.
        const kind = e instanceof Error && e.message === "The AI reply wasn't in the expected format" ? "an unreadable reply" : aiErrorKind(e).replace("_", " ");
        summary.aiNote = `AI couldn't estimate the missing models (${kind}).${kind === "http 401" ? " Check the admin AI key in Settings → AI." : ""}`;
        summary.notFound.push(...missing.map((m) => `${m.provider}:${m.model}`));
      }
    }
  }

  summary.notFound = [...new Set(summary.notFound)].slice(0, 20);
  clearAiPriceCache();
  await finish(fresh ? rate : undefined);
  return summary;
}

/** Puts the price the daily update found in place of an admin's own. */
export async function applyLatestAiPrice(provider: AiProvider, model: string): Promise<boolean> {
  const [row] = await db
    .select()
    .from(aiModelPrices)
    .where(and(eq(aiModelPrices.provider, provider), eq(aiModelPrices.model, model)));
  if (!row || row.latestInputPaise == null || row.latestOutputPaise == null || !row.latestSource) return false;
  await db
    .update(aiModelPrices)
    .set({
      source: row.latestSource,
      inputPerMTokPaise: row.latestInputPaise,
      cachedPerMTokPaise: row.latestCachedPaise ?? 0,
      outputPerMTokPaise: row.latestOutputPaise,
      latestInputPaise: null,
      latestCachedPaise: null,
      latestOutputPaise: null,
      latestSource: null,
      latestAt: null,
    })
    .where(and(eq(aiModelPrices.provider, provider), eq(aiModelPrices.model, model)));
  clearAiPriceCache();
  return true;
}
