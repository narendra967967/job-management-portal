// Support form checks (security pentest round 2, R2-M2), run before a deploy.
// From the repo root, against the local database:
//
//   node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/support-checks.mts
//
// The limits (5 new requests an hour, 8 open) must hold when many requests are
// sent at the same moment: each one sends emails, so a burst could flood the
// support inbox. Works on the local test user (LOCAL_TEST_EMAIL); every ticket it
// makes is removed at the end.

import { readFileSync } from "node:fs";
import pg from "pg";

if (process.env.NODE_ENV === "production") {
  console.error("Run this against a local stack, not production.");
  process.exit(1);
}

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(3)} ${name}${detail ? `  (${detail})` : ""}`);
}
const read = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as T[];
const { fileUserTicket, MAX_PER_HOUR, MAX_OPEN_PER_USER } = await import("../../lib/tickets.ts");

const email = process.env.LOCAL_TEST_EMAIL ?? "";
const [me] = await q<{ id: string; name: string }>(`select id, name from "user" where lower(email) = lower($1)`, [email]);
if (!me) {
  console.error("No local test user (LOCAL_TEST_EMAIL).");
  process.exit(1);
}
const started = new Date(Date.now() - 1000);
const MARK = `SEC support check ${Math.random().toString(36).slice(2, 8)}`;

try {
  const [{ open, recent }] = await q<{ open: number; recent: number }>(
    `select count(*) filter (where status = 'open')::int open, count(*) filter (where created_at > now() - interval '1 hour')::int recent from support_tickets where user_id = $1`,
    [me.id],
  );
  const room = Math.max(0, Math.min(MAX_PER_HOUR - recent, MAX_OPEN_PER_USER - open));
  const ticket = (n: number) => fileUserTicket({ userId: me.id, name: me.name, email, subject: `${MARK} ${n}`, message: "<p>Burst check, please ignore.</p>", category: "other", source: "checks" });
  const burst = await Promise.all(Array.from({ length: 20 }, (_, n) => ticket(n)));
  const filed = burst.filter((r) => r.ok).length;
  const [{ n: rows }] = await q<{ n: number }>(`select count(*)::int n from support_tickets where user_id = $1 and subject like $2`, [me.id, `${MARK}%`]);
  check("T1", "20 requests sent at the same moment: no more than the limits allow are filed", filed === room && rows === room, `${filed} filed, ${rows} saved, room for ${room}`);
  const after = await ticket(99);
  check("T2", "once the limit is reached, the next one is refused with a reason", !after.ok && /several requests/.test(after.error));

  const action = read("actions/support.ts");
  check(
    "T3",
    "the form files through the locked step, and emails only once the ticket is saved",
    /const filed = await fileUserTicket\(/.test(action) && /if \(!filed\.ok\) return filed;[\s\S]*sendTemplateEmail\("ticket_received"/.test(action) && !/createSupportTicket\(/.test(action),
  );
} finally {
  await q(`delete from support_tickets where user_id = $1 and created_at >= $2 and subject like $3`, [me.id, started, `${MARK}%`]);
  const [{ n }] = await q<{ n: number }>(`select count(*)::int n from support_tickets where subject like $1`, [`${MARK}%`]);
  check("Z1", "every test ticket is removed", n === 0);
  await db.end();
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll support checks passed");
process.exit(failures ? 1 : 0);
