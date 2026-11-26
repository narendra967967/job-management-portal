import "server-only";

import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import type { AiArea } from "@/lib/central-ai-model";

// Central AI health for the dashboard's Needs attention (docs/central-ai/spec.md
// D8): an area with no key, running on its backup key, or with every key
// failing. Read from the keys, ai_settings and the latest calls in AI usage,
// so it clears on its own once a call on the primary works again.

export interface AiAreaHealth {
  /** No key at all. For Mock interviews AI this only counts while interviews are open. */
  noKey: boolean;
  /** The last working call came from the backup key, or the primary is being skipped. */
  onBackup: boolean;
  /** Every key failed and nothing has worked since. */
  failing: boolean;
}

const RECENT_MS = 6 * 60 * 60 * 1000;

type Row = Record<string, unknown>;
const rows = (r: unknown) => (r as { rows: Row[] }).rows;
const time = (v: unknown) => (v ? new Date(v as string).getTime() : null);

export async function loadAiHealth(): Promise<Record<AiArea, AiAreaHealth>> {
  const [keys, state, last, open] = await Promise.all([
    db.execute(sql`select area, bool_or(key_ciphertext is not null) as has_key from ai_keys group by area`),
    db.execute(sql`select * from ai_settings where id = 'app'`),
    // The newest working call on each area's keys since central AI (key_slot set).
    db.execute(sql`
      select distinct on (key_kind) key_kind, key_slot, created_at
      from ai_usage_log
      where ok and key_slot is not null and key_kind in ('admin', 'module')
      order by key_kind, created_at desc`),
    db.execute(sql`select ai_state from mock_interview_config where id = 'app'`),
  ]);
  const has = new Map(rows(keys).map((r) => [r.area as string, !!r.has_key]));
  const s = rows(state)[0] ?? {};
  const lastOk = new Map(rows(last).map((r) => [r.key_kind as string, { slot: r.key_slot as string, at: time(r.created_at)! }]));
  const now = Date.now();

  const area = (a: AiArea): AiAreaHealth => {
    const ok = lastOk.get(a === "app" ? "admin" : "module");
    const skipUntil = time(s[a === "app" ? "app_skip_primary_until" : "interviews_skip_primary_until"]);
    const alertAt = time(s[a === "app" ? "app_alert_at" : "interviews_alert_at"]);
    const alertKind = s[a === "app" ? "app_alert_kind" : "interviews_alert_kind"];
    const noKey = !has.get(a) && (a === "app" || rows(open)[0]?.ai_state === "open");
    const failing = !noKey && alertKind === "failing" && !!alertAt && now - alertAt < RECENT_MS && (!ok || ok.at < alertAt);
    const onBackup = !noKey && !failing && ((!!skipUntil && skipUntil > now) || (!!ok && ok.slot === "backup" && now - ok.at < RECENT_MS));
    return { noKey, onBackup, failing };
  };
  return { app: area("app"), interviews: area("interviews") };
}
