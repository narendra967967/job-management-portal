import "server-only";

import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

// Admin → Monitoring → AI usage (docs/ai-usage/spec.md). Totals are counted in
// the database over the whole date range, so they're never cut short; the call
// list holds the newest calls in the range. Days are in the admin's time zone.

const MAX_ROWS = 2000;

export interface AiUsageTotal {
  feature: string;
  keyKind: string;
  calls: number;
  failed: number;
  tokensIn: number;
  tokensOut: number;
  /** Characters a voice service was asked for; voices have no tokens. */
  chars: number;
  /** Estimated cost in paise of the calls that had a price. */
  costPaise: number;
  /** Calls with no price for their model (not in costPaise). */
  unpriced: number;
  avgMs: number;
  users: number;
}

export interface AiUsageDay {
  day: string; // YYYY-MM-DD
  calls: number;
  costPaise: number;
}

export interface AiUsageCall {
  id: string;
  at: string;
  feature: string;
  keyKind: string;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  provider: string;
  model: string;
  tokensIn: number;
  tokensCached: number;
  tokensOut: number;
  chars: number;
  ok: boolean;
  error: string | null;
  durationMs: number;
  costPaise: number | null;
}

export interface AiUsageData {
  totals: AiUsageTotal[];
  days: AiUsageDay[];
  calls: AiUsageCall[];
  capped: boolean;
}

const startOf = (day: string, tz: string) => sql`((${day}::date)::timestamp at time zone ${tz})`;
const endOf = (day: string, tz: string) => sql`(((${day}::date) + 1)::timestamp at time zone ${tz})`;

export async function loadAiUsage(range: { from: string; to: string }, tz: string): Promise<AiUsageData> {
  const within = sql`l.created_at >= ${startOf(range.from, tz)} and l.created_at < ${endOf(range.to, tz)}`;
  const [totals, days, calls] = await Promise.all([
    db.execute(sql`
      select l.feature, l.key_kind,
        count(*)::int as calls,
        count(*) filter (where not l.ok)::int as failed,
        coalesce(sum(l.tokens_in), 0)::bigint as tokens_in,
        coalesce(sum(l.tokens_out), 0)::bigint as tokens_out,
        coalesce(sum(l.chars), 0)::int as chars,
        coalesce(sum(l.cost_paise), 0)::float8 as cost,
        count(*) filter (where l.cost_paise is null and l.ok)::int as unpriced,
        coalesce(avg(l.duration_ms), 0)::int as avg_ms,
        count(distinct l.user_id)::int as users
      from ai_usage_log l
      where ${within}
      group by l.feature, l.key_kind
      order by calls desc`),
    db.execute(sql`
      select to_char(l.created_at at time zone ${tz}, 'YYYY-MM-DD') as day,
        count(*)::int as calls,
        coalesce(sum(l.cost_paise), 0)::float8 as cost
      from ai_usage_log l
      where ${within}
      group by 1 order by 1`),
    db.execute(sql`
      select l.id, l.created_at, l.feature, l.key_kind, l.user_id, u.name as user_name, u.email as user_email,
        l.provider, l.model, l.tokens_in, l.tokens_cached, l.tokens_out, l.chars, l.ok, l.error, l.duration_ms, l.cost_paise
      from ai_usage_log l
      left join "user" u on u.id = l.user_id
      where ${within}
      order by l.created_at desc
      limit ${MAX_ROWS + 1}`),
  ]);

  type T = { feature: string; key_kind: string; calls: number; failed: number; tokens_in: string; tokens_out: string; chars: number; cost: number; unpriced: number; avg_ms: number; users: number };
  type D = { day: string; calls: number; cost: number };
  type C = {
    id: string; created_at: string | Date; feature: string; key_kind: string; user_id: string | null; user_name: string | null; user_email: string | null;
    provider: string; model: string; tokens_in: number; tokens_cached: number; tokens_out: number; chars: number; ok: boolean; error: string | null; duration_ms: number; cost_paise: number | null;
  };
  const callRows = calls.rows as C[];
  return {
    totals: (totals.rows as T[]).map((r) => ({
      feature: r.feature,
      keyKind: r.key_kind,
      calls: r.calls,
      failed: r.failed,
      tokensIn: Number(r.tokens_in),
      tokensOut: Number(r.tokens_out),
      chars: r.chars,
      costPaise: Number(r.cost),
      unpriced: r.unpriced,
      avgMs: r.avg_ms,
      users: r.users,
    })),
    days: (days.rows as D[]).map((r) => ({ day: r.day, calls: r.calls, costPaise: Number(r.cost) })),
    capped: callRows.length > MAX_ROWS,
    calls: callRows.slice(0, MAX_ROWS).map((r) => ({
      id: r.id,
      at: new Date(r.created_at).toISOString(),
      feature: r.feature,
      keyKind: r.key_kind,
      userId: r.user_id,
      userName: r.user_name,
      userEmail: r.user_email,
      provider: r.provider,
      model: r.model,
      tokensIn: r.tokens_in,
      tokensCached: r.tokens_cached,
      tokensOut: r.tokens_out,
      chars: r.chars,
      ok: r.ok,
      error: r.error,
      durationMs: r.duration_ms,
      costPaise: r.cost_paise === null ? null : Number(r.cost_paise),
    })),
  };
}
