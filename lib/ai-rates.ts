import "server-only";

import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { AI_MODEL_GROUPS, DEFAULT_COST_PER_MTOK, DEFAULT_TOKENS_PER_ACTION } from "@/lib/central-ai-model";

// What users' AI actually costs, from the last 30 days of AI usage
// (docs/central-ai/spec.md D13, D20): the rupees per million tokens, for the
// plan editor's cost at full use, and the tokens of an average action, for
// "About N AI actions a month" on the pricing pages. Until there are enough
// calls, estimates stand in. Read at most every 10 minutes per server.

export interface AiRates {
  /** Rupees per million tokens (input and output together). */
  costPerMTok: number;
  tokensPerAction: number;
  /** Calls the figures come from; 0 = the estimates. */
  calls: number;
}

/** Below this many calls the averages are too noisy to show buyers. */
const MIN_CALLS = 50;
const TTL_MS = 10 * 60_000;
let cache: { at: number; rates: AiRates } | null = null;

const COUNTED = AI_MODEL_GROUPS.filter((g) => g.key !== "admin").flatMap((g) => g.features);

export async function getAiRates(): Promise<AiRates> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.rates;
  let rates: AiRates = { costPerMTok: DEFAULT_COST_PER_MTOK, tokensPerAction: DEFAULT_TOKENS_PER_ACTION, calls: 0 };
  try {
    const r = await db.execute(sql`
      select count(*)::int as calls,
        coalesce(sum(tokens_in + tokens_out), 0)::float8 as tokens,
        coalesce(sum(cost_paise) filter (where cost_paise is not null), 0)::float8 as paise,
        coalesce(sum(tokens_in + tokens_out) filter (where cost_paise is not null), 0)::float8 as priced_tokens
      from ai_usage_log
      where ok and key_kind = 'admin' and created_at >= now() - interval '30 days'
        and feature = any(${sql.raw(`array[${COUNTED.map((f) => `'${f}'`).join(",")}]`)})`);
    const row = (r as unknown as { rows: { calls: number; tokens: number; paise: number; priced_tokens: number }[] }).rows[0];
    if (row && row.calls >= MIN_CALLS) {
      rates = {
        tokensPerAction: Math.max(1, Math.round(row.tokens / row.calls)),
        costPerMTok: row.priced_tokens > 0 ? row.paise / 100 / (row.priced_tokens / 1_000_000) : DEFAULT_COST_PER_MTOK,
        calls: row.calls,
      };
    }
  } catch (e) {
    console.error("[ai-rates] couldn't read AI usage:", e instanceof Error ? e.message : e);
  }
  cache = { at: Date.now(), rates };
  return rates;
}
