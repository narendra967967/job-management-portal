// The daily AI model price update (admin Settings → AI model prices): finding a
// model in OpenRouter's public model list and turning its dollar price into
// rupees. Pure and client-safe, so the checks can test it without the network.

import type { AiProvider } from "@/lib/types";

export type AiPriceSource = "manual" | "list" | "ai";

export const AI_PRICE_SOURCE_LABELS: Record<AiPriceSource, string> = {
  manual: "Set by admin",
  list: "Daily update",
  ai: "AI estimate",
};

/** How the last run went, kept on ai_price_sync and shown on the card. */
export interface AiPriceSyncSummary {
  /** Models whose price the run filled in or changed from the list. */
  updated: number;
  /** Prices set by an admin where the list has a different one. */
  newerForManual: number;
  /** Models the list didn't have that AI estimated. */
  fromAi: number;
  /** Models found nowhere, as provider:model. */
  notFound: string[];
  /** Why the AI step didn't run or failed, if it didn't. */
  aiNote?: string;
  /** Set when the run stopped: no list, or no exchange rate at all. */
  error?: string;
}

/** A model's prices from the OpenRouter list, in US dollars per token. */
export interface ListPrice {
  input: number;
  cached: number;
  output: number;
}

/** The ids a model might have in OpenRouter's list, most likely first. */
export function listCandidates(provider: AiProvider, model: string): string[] {
  const m = model.trim().toLowerCase();
  if (!m) return [];
  const out: string[] = [];
  const add = (id: string) => {
    if (id && !out.includes(id)) out.push(id);
  };
  const variants = (name: string) => {
    add(name);
    // Dated names: gpt-4o-mini-2024-07-18, claude-sonnet-4-5-20250929.
    const undated = name.replace(/-\d{4}-\d{2}-\d{2}$/, "").replace(/-\d{8}$/, "");
    add(undated);
    // Anthropic writes versions with dashes, OpenRouter with a dot: 4-5 → 4.5.
    add(undated.replace(/-(\d+)-(\d+)$/, "-$1.$2"));
  };
  if (provider === "openrouter") {
    if (m.includes("/")) variants(m);
    else {
      variants(`openai/${m}`);
      variants(`anthropic/${m}`);
    }
  } else if (provider === "openai") {
    variants(`openai/${m.replace(/^openai\//, "")}`);
  } else {
    variants(`anthropic/${m.replace(/^anthropic\//, "")}`);
  }
  return out;
}

/** Reads one entry's pricing. Null for models without a fixed price (negative or missing). */
export function parseListPricing(p: unknown): ListPrice | null {
  if (!p || typeof p !== "object") return null;
  const r = p as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "string" || typeof v === "number" ? Number(v) : NaN);
  const input = num(r.prompt);
  const output = num(r.completion);
  const cached = num(r.input_cache_read);
  if (!Number.isFinite(input) || !Number.isFinite(output) || input < 0 || output < 0) return null;
  if (input === 0 && output === 0) return null; // free or unknown; don't treat as a price
  return { input, output, cached: Number.isFinite(cached) && cached > 0 ? cached : 0 };
}

/** Dollars per token → paise per million tokens at a dollar-to-rupee rate. */
export function usdPerTokenToPaise(usdPerToken: number, usdInr: number): number {
  return Math.round(usdPerToken * 1_000_000 * usdInr * 100);
}

/** A believable dollar-to-rupee rate (guards against a broken feed). */
export function isSaneUsdInr(rate: unknown): rate is number {
  return typeof rate === "number" && Number.isFinite(rate) && rate > 40 && rate < 250;
}
