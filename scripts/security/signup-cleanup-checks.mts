// Abandoned self sign-ups (owner, December 5, 2026): only accounts made on the
// sign-up page that never confirmed their email and never signed in, older
// than the Data retention setting, are deleted. This makes one test account
// per case and checks that ONLY the abandoned one goes. LOCAL DATABASES ONLY.
//
//   node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs \
//     --import tsx scripts/security/signup-cleanup-checks.mts
//
// Every test account is removed at the end and the retention setting is put back.

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[];

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(4)} ${name}${detail ? `  (${detail})` : ""}`);
}

const RUN = Date.now().toString(36);
const daysAgo = (d: number) => new Date(Date.now() - d * 24 * 60 * 60_000);

interface Case {
  key: string;
  label: string;
  expectDeleted: boolean;
  createdVia: string | null;
  role?: string;
  verified?: boolean;
  lastLoginDaysAgo?: number | null;
  createdDaysAgo: number;
  session?: boolean;
  lead?: boolean;
}

const CASES: Case[] = [
  { key: "abandoned", label: "sign-up page, never confirmed, never signed in, 40 days old", expectDeleted: true, createdVia: "self", createdDaysAgo: 40 },
  { key: "away", label: "confirmed and used, then away 60 days", expectDeleted: false, createdVia: "self", verified: true, lastLoginDaysAgo: 60, createdDaysAgo: 90 },
  { key: "signedin", label: "never confirmed but signed in once", expectDeleted: false, createdVia: "self", lastLoginDaysAgo: 50, createdDaysAgo: 60 },
  { key: "admin", label: "an admin account", expectDeleted: false, createdVia: "self", role: "admin", createdDaysAgo: 60 },
  { key: "byadmin", label: "made by an admin, never used", expectDeleted: false, createdVia: "admin", createdDaysAgo: 60 },
  { key: "recent", label: "abandoned but only 29 days old", expectDeleted: false, createdVia: "self", createdDaysAgo: 29 },
  { key: "lead", label: "abandoned-looking but owns a lead", expectDeleted: false, createdVia: "self", createdDaysAgo: 60, lead: true },
  { key: "session", label: "no last-login time but a session on record", expectDeleted: false, createdVia: "self", createdDaysAgo: 60, session: true },
  { key: "old", label: "existed before this feature (no marker)", expectDeleted: false, createdVia: null, createdDaysAgo: 60 },
];

async function main() {
  const [orig] = await q<{ d: number }>(`select unconfirmed_signup_days as d from retention_config where id = 'app'`);
  const ids = new Map<string, string>();
  try {
    for (const c of CASES) {
      const id = `zz-cleanup-${c.key}-${RUN}`;
      ids.set(c.key, id);
      const created = daysAgo(c.createdDaysAgo);
      await q(
        `insert into "user" (id, name, email, email_verified, role, status, created_via, last_login_at, created_at, updated_at)
         values ($1, $2, $3, $4, $5, 'active', $6, $7, $8, $8)`,
        [id, `Cleanup ${c.key}`, `${id}@jobtiva.test`, c.verified ?? false, c.role ?? "user", c.createdVia, c.lastLoginDaysAgo == null ? null : daysAgo(c.lastLoginDaysAgo), created],
      );
      if (c.session) {
        await q(`insert into "session" (id, expires_at, token, updated_at, user_id) values ($1, now() + interval '1 day', $2, now(), $3)`, [randomUUID(), randomUUID(), id]);
      }
      if (c.lead) {
        await q(
          `insert into job_leads (user_id, linkedin_job_id, title, company, location, posted_relative, canonical_job_url)
           values ($1, $2, 'Test role', 'Test co', 'Remote', 'today', 'https://example.test/job')`,
          [id, `zz-${RUN}`],
        );
      }
    }

    const { deleteAbandonedSignups } = await import("../../lib/abandoned-signups.ts");
    const exists = async (key: string) => (await q(`select 1 from "user" where id = $1`, [ids.get(key)])).length === 1;

    // Off (0) must delete nothing.
    const offCount = await deleteAbandonedSignups(0);
    check("C1", "with the setting at 0 (off), nothing is deleted", offCount === 0 && (await exists("abandoned")));

    const n = await deleteAbandonedSignups(30);
    const results = await Promise.all(CASES.map(async (c) => ({ c, gone: !(await exists(c.key)) })));
    for (const [i, { c, gone }] of results.entries()) {
      check(`C${i + 2}`, `${c.expectDeleted ? "deleted" : "kept"}: ${c.label}`, gone === c.expectDeleted, gone ? "deleted" : "kept");
    }
    check("C11", "only our one abandoned test account was deleted in this run", n === 1, `${n} deleted`);

    // The setting: 0 allowed only here, and the job wired in.
    const model = await import("../../lib/retention-model.ts");
    const t = model.RETENTION_TYPES.find((x: { key: string }) => x.key === "unconfirmedSignupDays");
    const other = model.RETENTION_TYPES.find((x: { key: string }) => x.key === "sentEmailLogDays");
    check(
      "C12",
      "the setting allows 7 to 365 days or 0 (off); other log settings can't be 0",
      !!t && t.default === 30 && model.retentionValueOk(t, 0) && model.retentionValueOk(t, 30) && !model.retentionValueOk(t, 3) && !!other && !model.retentionValueOk(other, 0),
    );
    const retention = readFileSync("lib/retention.ts", "utf8");
    const signup = readFileSync("actions/signup.ts", "utf8");
    const adminUsers = readFileSync("actions/admin-users.ts", "utf8");
    const reminders = readFileSync("lib/plan-reminders.ts", "utf8");
    check(
      "C13",
      "the daily cleanup runs it; sign-up marks self, admin Users marks admin",
      /deleteAbandonedSignups\(c\.unconfirmedSignupDays\)/.test(retention) && /createdVia: "self"/.test(signup) && /createdVia: "admin"/.test(adminUsers),
    );
    check("C14", "plan reminder emails skip unconfirmed addresses", /eq\(user\.emailVerified, true\)/.test(reminders));
  } finally {
    await q(`delete from "user" where id like $1`, [`zz-cleanup-%-${RUN}`]);
    if (orig) await q(`update retention_config set unconfirmed_signup_days = $1 where id = 'app'`, [orig.d]);
    const [{ left }] = await q<{ left: number }>(`select count(*)::int as left from "user" where id like 'zz-cleanup-%'`);
    check("Z1", "test accounts removed and the setting put back", left === 0, `${left} left`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    failures++;
  })
  .finally(async () => {
    await pool.end();
    console.log(failures ? `\n${failures} check(s) failed` : "\nAll sign-up clean-up checks passed");
    process.exit(failures ? 1 : 0);
  });
