// Admin dashboard checks (docs/admin-dashboard/spec.md, phase 7), run before a
// deploy. Run from the repo root against the local stack:
//
//   node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/dashboard-checks.mts
//
// APP_URL (e.g. http://127.0.0.1:3000) adds the signed-out HTTP checks.
// Amazon SES is never contacted: SES_ENDPOINT points at a closed local port.
// The layout and job-run checks write to admin_dashboard_layouts and job_runs
// and then put back exactly the rows that were there before.
// Prints PASS/FAIL per check and exits non-zero on any FAIL.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import pg from "pg";

if (process.env.NODE_ENV === "production") {
  console.error("Run this against a local stack, not production.");
  process.exit(1);
}
process.env.SES_ENDPOINT = "http://127.0.0.1:9";

const APP = process.env.APP_URL ?? "";
let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id} ${name}${detail ? `  (${detail})` : ""}`);
}
// Windows checkouts get CRLF line endings; the patterns below expect \n.
const read = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");

const model = await import("../../lib/admin/dashboard-model.ts");
const { JOBS, isLate } = await import("../../lib/job-runs-model.ts");
const { runJob } = await import("../../lib/job-runs.ts");
const { loadDashboard } = await import("../../lib/admin/dashboard-data.ts");
const { getDashboardLayout, setDashboardLayout, layoutInputSchema } = await import("../../lib/admin/dashboard-layout.ts");

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

/* ---------------- S: the code is wired the way the spec says ---------------- */

const PANEL = "app/jmp-admin/(panel)";
for (const page of ["dashboard", "sent-emails", "ai-usage", "mock-interviews/ai"]) {
  const src = read(`${PANEL}/${page}/page.tsx`);
  check("S1", `${page} page checks the admin session first`, /export default async function[\s\S]*?\{\s*(const \w+ = )?await requireAdmin\(\)/.test(src));
}
{
  const src = read("actions/admin-dashboard.ts");
  const gate = src.indexOf("await requireAdmin()");
  const parse = src.indexOf("parseInput(layoutInputSchema");
  check("S2", "layout action checks the admin, then validates with Zod", gate > 0 && parse > gate);
  check("S2", "layout is saved for the signed-in admin only", /setDashboardLayout\(adminId,/.test(src));
}

const cronDirs = readdirSync("app/api/cron");
const jobKeys = JOBS.map((j) => j.key) as string[];
const jmpCron = read("scripts/cron/jmp-cron.sh");
const cronRun = read("deploy/vps/cron-run.sh");
const crontab = read("deploy/vps/crontab.txt");
for (const dir of cronDirs) {
  const src = read(`app/api/cron/${dir}/route.ts`);
  const key = src.match(/runJob\("([a-z]+)"/)?.[1];
  check("S3", `cron route ${dir} records its runs`, !!key && jobKeys.includes(key), key ?? "no runJob");
  const authAt = src.indexOf('status: 401');
  check("S3", `cron route ${dir} rejects a missing secret before the job`, authAt > 0 && authAt < src.indexOf("runJob("));
  check("S3", `cron route ${dir} is reachable from the crontab helper`, !!key && jmpCron.includes(`${key})`) && jmpCron.includes(`/api/cron/${dir}"`));
}
for (const k of jobKeys) {
  check("S4", `job ${k} is scheduled for prod and preprod`, crontab.includes(`cron-run.sh prod ${k} `) && crontab.includes(`cron-run.sh preprod ${k} `));
  check("S4", `job ${k} is in cron-run.sh's usage`, cronRun.includes(k));
}
check("S4", "every job has its own route", new Set(cronDirs.map((d) => read(`app/api/cron/${d}/route.ts`).match(/runJob\("([a-z]+)"/)?.[1])).size === jobKeys.length);

{
  const docker = read("Dockerfile");
  const runner = docker.slice(docker.indexOf("AS runner"));
  check("S5", "the image carries the deployed commit", /ARG APP_COMMIT/.test(runner) && /ENV APP_COMMIT=\$APP_COMMIT/.test(runner));
  check("S5", "CI passes the git commit into the build", /docker build --build-arg APP_COMMIT="\$SHA"/.test(read("deploy/vps/ci-ship.sh")));
}

// Every page a dashboard number opens exists.
const sample = [
  model.links.users({ plan: "paid" }),
  model.links.tickets({ status: "open" }),
  model.links.orders({ status: "failed" }),
  model.links.renewals({ due: "7" }),
  model.links.broadcasts({}),
  model.links.inbound({}),
  model.links.kbUnanswered(),
  model.links.settings("email"),
  model.links.sentEmails({ status: "failed" }),
  model.links.systemBlock(),
];
for (const href of sample) {
  const path = href.split(/[?#]/)[0].replace("/jmp-admin/", "");
  check("S6", `link target ${path} exists`, existsSync(`${PANEL}/${path}/page.tsx`));
}

// Every filter a link sends is one the target page reads, so a number never
// opens an unfiltered list.
{
  const L = model.links;
  const all: [string, string[]][] = [
    [
      L.users({ joinedFrom: "2026-01-01", joinedTo: "2026-01-02", signedInFrom: "2026-01-01", signedInTo: "2026-01-02", plan: "paid", expiry: "active", step: "paid", status: "inactive", gmail: "failing", inactiveSince: "2026-01-01", who: "x" }),
      ["components/admin/users/users-client.tsx"],
    ],
    [L.tickets({ status: "open", waitingHours: 24, open: "x" }), ["components/admin/tickets/tickets-client.tsx"]],
    [L.orders({ status: "paid", from: "2026-01-01", to: "2026-01-02", plan: "Pro", mode: "live", type: "ai_interview" }), ["components/admin/orders/orders-client.tsx"]],
    [L.renewals({ due: "ended7", kind: "paid", who: "x", tab: "reminders" }), ["components/admin/renewals/renewals-client.tsx"]],
    [L.broadcasts({ status: "sent" }), ["components/admin/broadcasts/broadcasts-list.tsx"]],
    [L.inbound({ status: "rejected", from: "2026-01-01", to: "2026-01-02" }), [`${PANEL}/inbound-log/page.tsx`]],
    [L.aiInterviews({ status: "failed", pay: "included", level: "Easy", from: "2026-01-01", to: "2026-01-02", issue: "report" }), ["components/admin/mock-interviews/ai-interviews-client.tsx"]],
    [L.aiUsage({ key: "module", status: "failed", section: "leads", from: "2026-01-01", to: "2026-01-02" }), ["components/admin/ai-usage/ai-usage-client.tsx", `${PANEL}/ai-usage/page.tsx`]],
    [L.sentEmails({ status: "sent", channel: "x", kind: "test", from: "2026-01-01", to: "2026-01-02" }), ["components/admin/sent-emails/sent-emails-client.tsx"]],
    [L.settings("email"), ["components/admin/settings/settings-client.tsx"]],
  ];
  for (const [href, files] of all) {
    const src = files.map(read).join("\n");
    const params = [...new URL(href, "http://x").searchParams.keys()].filter((k) => k !== "role" || src.includes('sp.get("role")'));
    const ignored = params.filter((k) => !new RegExp(`(sp\\.get\\("${k}"\\)|sp\\.${k}\\b|searchParams\\.get\\("${k}"\\))`).test(src));
    check("S7", `${href.split("?")[0].replace("/jmp-admin/", "")} reads every filter its links send`, !ignored.length, ignored.join(", "));
  }
  const { JOBS: jobList } = await import("../../lib/job-runs-model.ts");
  const missing = jobList.filter((j) => !existsSync(`${PANEL}/${model.links.job(j.key).split(/[?#]/)[0].replace("/jmp-admin/", "")}/page.tsx`));
  check("S7", "every scheduled job has a page to open", !missing.length, missing.map((j) => j.key).join(", "));
}
{
  const settingsSrc = read("components/admin/settings/settings-client.tsx");
  const used = new Set(
    ["components/admin/dashboard/blocks-ops.tsx", "components/admin/dashboard/blocks-growth.tsx", "lib/admin/dashboard-data.ts"]
      .flatMap((f) => [...read(f).matchAll(/links\.settings\("([a-z-]+)"\)/g)].map((m) => m[1])),
  );
  for (const s of used) check("S6", `Settings section "${s}" exists`, new RegExp(`id: "${s}"`).test(settingsSrc));
}

/* ---------------- L: each admin's layout ---------------- */

const adminEmail = process.env.LOCAL_TEST_ADMIN_EMAIL ?? "";
const admin = adminEmail
  ? (await pool.query<{ id: string }>(`select id from "user" where lower(email) = lower($1) and role = 'admin'`, [adminEmail])).rows[0]
  : undefined;
if (!admin) {
  console.log("SKIP  L  no local admin account (LOCAL_TEST_ADMIN_EMAIL)");
} else {
  const before = (await pool.query("select * from admin_dashboard_layouts where user_id = $1", [admin.id])).rows[0];
  try {
    const all = model.BLOCKS.map((b) => b.id) as string[];
    await pool.query("delete from admin_dashboard_layouts where user_id = $1", [admin.id]);
    const d = await getDashboardLayout(admin.id);
    check("L1", "no saved layout means the default", d.order.join() === all.join() && d.hidden.length === 0);

    const saved = await setDashboardLayout(admin.id, {
      order: ["system", "support", "support", "not-a-block", "tile-users"],
      hidden: ["revenue", "made-up"],
    });
    check("L2", "unknown blocks are dropped and duplicates removed", !saved.order.includes("not-a-block" as never) && saved.order.filter((x) => x === "support").length === 1 && !saved.hidden.includes("made-up" as never));
    check("L2", "blocks missing from a saved layout come back", saved.order.length === all.length && all.every((id) => saved.order.includes(id as never)));
    check("L2", "the saved order is kept", saved.order[0] === "system" && saved.order[1] === "support");
    const back = await getDashboardLayout(admin.id);
    check("L3", "a saved layout reads back the same", back.order.join() === saved.order.join() && back.hidden.join() === "revenue");
    const rows = (await pool.query("select block_order, hidden from admin_dashboard_layouts where user_id = $1", [admin.id])).rows;
    check("L3", "one row per admin, holding only real block ids", rows.length === 1 && (rows[0].block_order as string[]).every((id) => all.includes(id)));

    // A block id saved before it was removed from the dashboard is ignored on read.
    await pool.query(`update admin_dashboard_layouts set block_order = block_order || '["retired-block"]'::jsonb where user_id = $1`, [admin.id]);
    check("L3", "a retired block in a saved row is ignored", !(await getDashboardLayout(admin.id)).order.includes("retired-block" as never));

    await setDashboardLayout(admin.id, model.defaultLayout());
    check("L4", "Reset to default removes the row", (await pool.query("select 1 from admin_dashboard_layouts where user_id = $1", [admin.id])).rowCount === 0);

    const big = Array.from({ length: 41 }, (_, i) => `b${i}`);
    check("L5", "too many blocks is refused", !layoutInputSchema.safeParse({ order: big, hidden: [] }).success);
    check("L5", "a non-text block id is refused", !layoutInputSchema.safeParse({ order: [1], hidden: [] }).success);
    check("L5", "an overlong block id is refused", !layoutInputSchema.safeParse({ order: ["x".repeat(41)], hidden: [] }).success);
    check("L5", "a normal layout is accepted", layoutInputSchema.safeParse({ order: all, hidden: ["system"] }).success);
  } finally {
    await pool.query("delete from admin_dashboard_layouts where user_id = $1", [admin.id]);
    if (before) {
      await pool.query("insert into admin_dashboard_layouts (user_id, block_order, hidden, updated_at) values ($1, $2, $3, $4)", [
        admin.id, JSON.stringify(before.block_order), JSON.stringify(before.hidden), before.updated_at,
      ]);
    }
  }
}
{
  const fk = (await pool.query(`
    select tc.table_name, rc.delete_rule from information_schema.table_constraints tc
    join information_schema.referential_constraints rc on rc.constraint_name = tc.constraint_name
    where tc.table_name in ('admin_dashboard_layouts', 'sent_email_log') and tc.constraint_type = 'FOREIGN KEY'`)).rows;
  check("L6", "a deleted admin's layout goes with the account", fk.some((r) => r.table_name === "admin_dashboard_layouts" && r.delete_rule === "CASCADE"));
}

/* ---------------- J: scheduled job runs ---------------- */

const jobsBefore = (await pool.query("select * from job_runs")).rows;
const jobRow = async (k: string) => (await pool.query("select * from job_runs where job = $1", [k])).rows[0];
try {
  await pool.query("delete from job_runs where job = 'ai'");
  const v = await runJob("ai", async () => ({ n: 7 }));
  let r = await jobRow("ai");
  check("J1", "a run returns the job's own result", v.n === 7);
  check("J1", "a good run is recorded", r?.last_ok === true && r.last_error === null && r.failures_in_a_row === 0 && r.last_ok_at !== null);
  const okAt = r.last_ok_at.toISOString();

  const key = ["AK", "IA", "TESTONLYNOTAKEY0"].join("");
  const boom = new Error(`refused for ${key}\n  at somewhere\n${"x".repeat(800)}`);
  let caught: unknown;
  try {
    await runJob("ai", async () => {
      throw boom;
    });
  } catch (e) {
    caught = e;
  }
  r = await jobRow("ai");
  check("J2", "a failed run throws the job's own error", caught === boom);
  check("J2", "a failed run is recorded", r.last_ok === false && r.failures_in_a_row === 1);
  check("J2", "the error is one short line with keys masked", !r.last_error.includes(key) && r.last_error.includes("[access key]") && !r.last_error.includes("\n") && r.last_error.length <= 500);
  check("J2", "the last good run is kept after a failure", r.last_ok_at.toISOString() === okAt);
  try {
    await runJob("ai", async () => {
      throw "plain text";
    });
  } catch {}
  check("J2", "failures are counted in a row", (await jobRow("ai")).failures_in_a_row === 2);
  await runJob("ai", async () => 1);
  r = await jobRow("ai");
  check("J3", "a good run resets the count and clears the error", r.failures_in_a_row === 0 && r.last_error === null);
  check("J3", "one row per job", (await pool.query("select count(*)::int n from job_runs where job = 'ai'")).rows[0].n === 1);

  // Recording must never change the job's outcome.
  console.log("      (J4 hides job_runs for a moment: two \"[job-runs] couldn't record\" server-log lines are expected)");
  await pool.query("alter table job_runs rename to job_runs_hidden_by_checks");
  let got: unknown;
  let err: unknown;
  const realErr = new Error("real failure");
  try {
    got = await runJob("purge", async () => "done");
    await runJob("purge", async () => {
      throw realErr;
    });
  } catch (e) {
    err = e;
  }
  await pool.query("alter table job_runs_hidden_by_checks rename to job_runs");
  check("J4", "a run that can't be recorded still returns its result", got === "done");
  check("J4", "a failure that can't be recorded still throws the job's error", err === realErr);

  const now = Date.parse("2026-11-15T12:00:00Z");
  check("J5", "not late before its window", !isLate(new Date(now - 29 * 60_000), 30, now));
  check("J5", "late after its window", isLate(new Date(now - 31 * 60_000), 30, now));
  check("J5", "never run is not late", !isLate(null, 30, now));
} finally {
  await pool.query("alter table if exists job_runs_hidden_by_checks rename to job_runs").catch(() => {});
  await pool.query("delete from job_runs");
  for (const s of jobsBefore) {
    await pool.query(
      "insert into job_runs (job, last_started_at, last_finished_at, last_ok, last_error, last_duration_ms, last_ok_at, failures_in_a_row) values ($1,$2,$3,$4,$5,$6,$7,$8)",
      [s.job, s.last_started_at, s.last_finished_at, s.last_ok, s.last_error, s.last_duration_ms, s.last_ok_at, s.failures_in_a_row],
    );
  }
  check("J6", "job runs put back as they were", (await pool.query("select count(*)::int n from job_runs")).rows[0].n === jobsBefore.length, `${jobsBefore.length} rows`);
}

/* ---------------- D: the numbers load, for every period ---------------- */

const tz = "Asia/Kolkata";
const today = model.todayIn(tz);
const sels: { id: string; from?: string; to?: string }[] = [
  ...model.PERIODS.filter((p) => p.id !== "custom").map((p) => ({ id: p.id as string })),
  { id: "custom", from: model.addDays(today, -13), to: today },
];
let first: Awaited<ReturnType<typeof loadDashboard>> | null = null;
for (const sel of sels) {
  try {
    const parsed = model.parsePeriod({ period: sel.id, from: sel.from, to: sel.to });
    check("D1", `period ${sel.id} is recognized`, parsed.id === sel.id);
    const range = model.periodRange(parsed, today);
    const d = await loadDashboard(range, tz, today);
    first ??= d;
    const counts = [d.users.total, d.users.joined, d.signedIn.count, d.paid.count, d.revenue.total, d.emailDelivery.log.sent, d.emailDelivery.log.failed];
    check("D1", `${sel.id} loads with sane counts`, counts.every((n) => Number.isFinite(n) && n >= 0), `${range.from} to ${range.to}`);
  } catch (e) {
    check("D1", `${sel.id} loads`, false, e instanceof Error ? e.message : String(e));
  }
}
if (first) {
  const customers = (await pool.query(`select count(*)::int n from "user" where role = 'user'`)).rows[0].n;
  check("D2", "Total users counts customers only", first.users.total === customers, `${first.users.total} vs ${customers}`);
  check("D3", "System lists every scheduled job, in order", first.system.jobs.map((j) => j.key).join() === jobKeys.join());
  check("D3", "the funnel has every step", first.funnel.length === model.FUNNEL_STEPS.length);
  check("D3", "Needs attention links all open admin pages", first.attention.every((a) => !a.href || a.href.startsWith("/jmp-admin/")));
  check("D3", "the System block can be linked to", read("components/admin/dashboard/dashboard-view.tsx").includes("id={`block-${id}`}") && model.links.systemBlock().endsWith("#block-system"));
}

// Failed and late scheduled jobs reach Needs attention.
{
  const before = (await pool.query("select * from job_runs")).rows;
  const range = model.periodRange(model.parsePeriod({}), today);
  const keys = async () => (await loadDashboard(range, tz, today)).attention;
  try {
    await pool.query("delete from job_runs");
    // Jobs that have never run (a fresh environment) aren't flagged.
    let att = await keys();
    check("D4", "jobs that never ran aren't flagged", !att.some((a) => a.key.startsWith("jobs-")));
    await pool.query(`insert into job_runs values
      ('ai', now(), now(), true, null, 5, now(), 0),
      ('broadcasts', now(), now(), false, 'boom', 5, null, 2),
      ('reminders', now() - interval '3 days', now() - interval '3 days', true, null, 5, now() - interval '3 days', 0),
      ('purge', now() - interval '3 days', now() - interval '3 days', false, 'boom', 5, null, 1)`);
    att = await keys();
    const failed = att.filter((a) => a.key.startsWith("jobs-failed"));
    const late = att.filter((a) => a.key.startsWith("jobs-late"));
    check("D4", "each failed job has its own urgent line", failed.length === 2 && failed.every((a) => a.severity === "critical" && a.count === 1) && failed.some((a) => a.text.includes("Broadcast sender")) && failed.some((a) => a.text.includes("Daily cleanup")), failed.map((a) => a.text).join(" | "));
    check("D4", "a job that failed isn't also reported late", late.length === 1 && late[0].text.includes("Renewal reminders"), late.map((a) => a.text).join(" | "));
    check("D4", "each line opens that job's own page", failed.find((a) => a.key.endsWith("broadcasts"))?.href === model.links.broadcasts() && late[0]?.href === model.links.renewals({ tab: "reminders" }));
    check("D4", "a healthy job isn't flagged", !att.some((a) => a.text.includes("AI alert reader")));
    await pool.query("delete from job_runs");
    await pool.query(`insert into job_runs values ('prices', now() - interval '3 days', now() - interval '3 days', true, null, 5, now() - interval '3 days', 0)`);
    att = await keys();
    check("D4", "a late prices job opens AI model prices (Update now)", att.find((a) => a.key === "jobs-late-prices")?.href === model.links.settings("ai-prices"));
    await pool.query("delete from job_runs");
    await pool.query(`insert into job_runs values ('broadcasts', now(), now(), false, 'boom', 5, null, 2)`);
    att = await keys();
    check("D4", "one failed job reads as a sentence", att.find((a) => a.key === "jobs-failed-broadcasts")?.text === "The Broadcast sender job failed on its last run");
    await pool.query("delete from job_runs");
    await pool.query(`insert into job_runs select j, now() - interval '3 days', now() - interval '3 days', true, null, 5, now() - interval '3 days', 0 from unnest(array['ai','broadcasts','reminders','prices']) j`);
    att = (await keys()).filter((a) => a.key.startsWith("jobs-"));
    check("D4", "more than three late jobs share one line to the System block", att.length === 1 && att[0].count === 4 && att[0].href === model.links.systemBlock(), att[0]?.text);
  } finally {
    await pool.query("delete from job_runs");
    for (const s of before) {
      await pool.query(
        "insert into job_runs (job, last_started_at, last_finished_at, last_ok, last_error, last_duration_ms, last_ok_at, failures_in_a_row) values ($1,$2,$3,$4,$5,$6,$7,$8)",
        [s.job, s.last_started_at, s.last_finished_at, s.last_ok, s.last_error, s.last_duration_ms, s.last_ok_at, s.failures_in_a_row],
      );
    }
    check("D4", "job runs put back as they were", (await pool.query("select count(*)::int n from job_runs")).rows[0].n === before.length, `${before.length} rows`);
  }
}

/* ---------------- U: AI usage and the interview blocks (docs/ai-usage/spec.md) ---------------- */

{
  // Every AI model price action checks the admin before it reads anything.
  const src = read("actions/admin-ai-prices.ts");
  const actions = [...src.matchAll(/export async function (\w+)\([^)]*\)[^{]*\{([\s\S]*?)\n\}/g)];
  const bad = actions.filter(([, , body]) => !/^\s*(const \w+ = )?await requireAdmin\(\)/.test(body)).map(([, name]) => name);
  check("U1", "every AI model price action checks the admin first", actions.length === 4 && bad.length === 0, bad.join(", ") || `${actions.length} actions`);
}
{
  const { aiCostPaise, aiErrorKind } = await import("../../lib/ai-usage-model.ts");
  const t = { tokensIn: 1_000_000, tokensCached: 400_000, tokensOut: 500_000 };
  check(
    "U2",
    "cost: cached input at its own price, or as input when it has none",
    aiCostPaise(t, { inputPerMTok: 100, cachedPerMTok: 25, outputPerMTok: 400 }) === 600_000 * 100 / 1e6 + 400_000 * 25 / 1e6 + 500_000 * 400 / 1e6 &&
      aiCostPaise(t, { inputPerMTok: 100, cachedPerMTok: 0, outputPerMTok: 400 }) === 100 + 200,
  );
  check(
    "U2",
    "a failed call gets a short reason, never the provider's message",
    aiErrorKind(new Error("OpenAI error 429: rate limit for key sk-abc")) === "http_429" &&
      aiErrorKind(Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" })) === "timeout" &&
      aiErrorKind(new Error("boom")) === "failed",
  );
}
{
  // A saved price costs a logged call; the cache is cleared after a change.
  const { estimateCostPaise, clearAiPriceCache } = await import("../../lib/ai-usage.ts");
  const model = `check-model-${Date.now()}`;
  await pool.query("insert into ai_model_prices (provider, model, input_per_mtok_paise, cached_per_mtok_paise, output_per_mtok_paise) values ('openai', $1, 1000, 0, 4000)", [model]);
  clearAiPriceCache();
  const priced = await estimateCostPaise({ keyKind: "user", provider: "openai", model, tokensIn: 2000, tokensCached: 0, tokensOut: 500 });
  const unpriced = await estimateCostPaise({ keyKind: "user", provider: "openai", model: `${model}-none`, tokensIn: 2000, tokensCached: 0, tokensOut: 500 });
  await pool.query("delete from ai_model_prices where model = $1", [model]);
  clearAiPriceCache();
  check("U3", "a model with a price gets an estimated cost; one without gets none", priced === 2 + 2 && unpriced === null, `${priced} / ${unpriced}`);
}
{
  // Interviews are costed from the same price list as AI usage (one source of prices).
  const usage = read("lib/ai-usage.ts");
  const engine = read("lib/mock-interviews/engine.ts");
  const addUsage = engine.split("async function addUsage")[1]?.split("\n}\n")[0] ?? "";
  check(
    "U5",
    "an interview's AI cost and AI usage use the same model price, from Settings → AI model prices",
    /await estimateCostPaise\(r\)/.test(addUsage) && !/CostPerMTok/.test(addUsage) && !/mockInterviewConfig|modulePrice/.test(usage),
  );
  check(
    "U6",
    "Module settings no longer saves its own token prices",
    !/section: z\.literal\("ai"\)/.test(read("actions/admin-mock-interviews.ts")) && !/CostPerMTok/.test(read("lib/mock-interviews/config.ts")),
  );
  const { loadAiPrices } = await import("../../lib/admin/ai-prices-data.ts");
  const data = await loadAiPrices();
  const keys = (await pool.query("select slot, provider, models from ai_keys where area = 'interviews' and key_ciphertext is not null")).rows as {
    slot: string;
    provider: string;
    models: Record<string, string> | null;
  }[];
  const match =
    data.interviewModels.length === keys.length &&
    data.interviewModels.every((m) => keys.some((k) => k.slot === m.slot && k.provider === m.provider && (k.models?.default?.trim() || m.model) === m.model));
  check("U7", "Module settings lists exactly the Mock interviews keys' models", match, data.interviewModels.map((m) => `${m.slot}:${m.provider}:${m.model}`).join(", ") || "no keys");
}
{
  // The interview blocks match a direct count.
  const { loadInterviewsDashboard } = await import("../../lib/admin/dashboard-interviews.ts");
  const to = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 89 * 86_400_000).toISOString().slice(0, 10);
  const d = await loadInterviewsDashboard({ from, to }, "UTC");
  const [direct] = (
    await pool.query(
      `select count(*)::int booked, count(*) filter (where coverage = 'paid')::int paid,
         (select count(*)::int from ai_interviews where status = 'interrupted') paused
       from ai_interviews where status <> 'pending_payment' and created_at >= $1::date and created_at < ($2::date + 1)`,
      [from, to],
    )
  ).rows;
  const cov = d.activity.byCoverage;
  check(
    "U4",
    "interview activity matches a direct count, and its kinds add up",
    d.activity.booked === direct.booked && cov.paid === direct.paid && Object.values(cov).reduce((a, n) => a + n, 0) === d.activity.booked && d.activity.pausedNow === direct.paused &&
      d.setups.levels.reduce((a, p) => a + p.value, 0) === d.activity.booked,
    `${d.activity.booked} booked`,
  );
}

/* ---------------- P: the daily AI model price update ---------------- */

{
  const { listCandidates, parseListPricing, usdPerTokenToPaise, isSaneUsdInr } = await import("../../lib/ai-price-sync-model.ts");
  check(
    "P1",
    "a model is found in OpenRouter's list under its usual names",
    listCandidates("anthropic", "claude-sonnet-4-5-20250929").includes("anthropic/claude-sonnet-4.5") &&
      listCandidates("openai", "gpt-4o-mini-2024-07-18").includes("openai/gpt-4o-mini") &&
      listCandidates("openrouter", "gpt-6-luna")[0] === "openai/gpt-6-luna" &&
      listCandidates("openrouter", "anthropic/claude-haiku-5.5")[0] === "anthropic/claude-haiku-5.5",
  );
  check(
    "P1",
    "dollar prices become paise per million tokens; variable or broken prices are skipped",
    usdPerTokenToPaise(0.0000001, 92.24) === 922 &&
      parseListPricing({ prompt: "-1", completion: "-1" }) === null &&
      parseListPricing({ prompt: "0", completion: "0" }) === null &&
      parseListPricing({ prompt: "0.000002", completion: "0.00001" })?.cached === 0 &&
      isSaneUsdInr(92.2) && !isSaneUsdInr(0.012) && !isSaneUsdInr("92"),
  );
}
{
  // A run on test models only, with a fake list and a fake AI: a price typed by
  // admin is kept with the newer one beside it, a list price follows the list,
  // AI fills a gap as an estimate, and the real run's status is left alone.
  const { runAiPriceSync, applyLatestAiPrice } = await import("../../lib/ai-price-sync.ts");
  const tag = `check-price-${Date.now()}`;
  const [a, b, c, d] = ["mine", "listed", "ai", "nowhere"].map((x) => `${tag}-${x}`);
  const before = (await pool.query("select last_run_at from ai_price_sync where id = 'app'")).rows[0]?.last_run_at?.toISOString() ?? null;
  await pool.query(
    `insert into ai_model_prices (provider, model, source, input_per_mtok_paise, cached_per_mtok_paise, output_per_mtok_paise)
     values ('openai', $1, 'manual', 100, 0, 400), ('openai', $2, 'list', 1, 0, 1)`,
    [a, b],
  );
  let askedAi: string[] = [];
  try {
    const summary = await runAiPriceSync({
      only: [a, b, c, d].map((model) => ({ provider: "openai" as const, model })),
      deps: {
        fetchRate: async () => ({ rate: 100, source: "test" }),
        fetchList: async () =>
          new Map([
            [`openai/${a}`, { input: 0.000002, cached: 0, output: 0.00001 }],
            [`openai/${b}`, { input: 0.000001, cached: 0.0000001, output: 0.000004 }],
          ]),
        askAi: async (models) => {
          askedAi = models.map((m) => m.model);
          return new Map([[`openai:${c}`, { input: 0.0000005, cached: 0, output: 0.000002 }]]);
        },
      },
    });
    const rows = Object.fromEntries(
      (await pool.query("select * from ai_model_prices where model like $1", [`${tag}%`])).rows.map((r) => [r.model, r]),
    );
    check(
      "P2",
      "a price typed by admin is kept, with the list's newer one beside it",
      rows[a]?.source === "manual" && rows[a].input_per_mtok_paise === 100 && rows[a].latest_input_paise === 20_000 && rows[a].latest_output_paise === 100_000,
    );
    check("P2", "a price from the list follows the list", rows[b]?.source === "list" && rows[b].input_per_mtok_paise === 10_000 && rows[b].cached_per_mtok_paise === 1000);
    check(
      "P2",
      "only unpriced models missing from the list go to AI, saved as an estimate",
      askedAi.join() === [c, d].join() && rows[c]?.source === "ai" && rows[c].input_per_mtok_paise === 5000 && !rows[d] && summary.notFound.includes(`openai:${d}`),
      askedAi.join(),
    );
    check("P2", "the summary counts what changed", summary.updated === 1 && summary.newerForManual === 1 && summary.fromAi === 1, JSON.stringify(summary));
    const after = (await pool.query("select last_run_at from ai_price_sync where id = 'app'")).rows[0]?.last_run_at?.toISOString() ?? null;
    check("P2", "a test run doesn't replace the real run's status", after === before);
    await applyLatestAiPrice("openai", a);
    const [used] = (await pool.query("select * from ai_model_prices where model = $1", [a])).rows;
    check("P3", "using the latest price puts it in place and lets it update daily", used.source === "list" && used.input_per_mtok_paise === 20_000 && used.latest_input_paise === null);
  } finally {
    await pool.query("delete from ai_model_prices where model like $1", [`${tag}%`]);
  }
}

/* ---------------- H: signed out (APP_URL only) ---------------- */

if (!APP) {
  console.log("SKIP  H  signed-out HTTP checks (set APP_URL to run them)");
} else {
  for (const path of ["/jmp-admin/dashboard", "/jmp-admin/sent-emails", "/jmp-admin/ai-usage"]) {
    const res = await fetch(`${APP}${path}`, { redirect: "manual" });
    const to = res.headers.get("location") ?? "";
    check("H1", `${path} sends a signed-out visitor away`, res.status >= 300 && res.status < 400 && !to.includes(path), `${res.status} → ${to}`);
  }
  const runsBefore = (await pool.query("select count(*)::int n from job_runs")).rows[0].n;
  for (const dir of cronDirs) {
    const res = await fetch(`${APP}/api/cron/${dir}`, { method: "POST", headers: { authorization: "Bearer wrong" } });
    check("H2", `cron ${dir} refuses a wrong secret`, res.status === 401);
  }
  check("H2", "refused cron calls record nothing", (await pool.query("select count(*)::int n from job_runs")).rows[0].n === runsBefore);
}

await pool.end();
console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed.");
process.exit(failures ? 1 : 0);
