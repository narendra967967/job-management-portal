// Limited mode checks (expired plan, knowledge base: plans/plan-expiry.md). From
// the repo root, against the local dev server:
//
//   APP_URL=http://localhost:3000 node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/limited-mode-checks.mts
//
// An expired user may only open Upgrade Plan, Settings, Help & support, guides,
// Orders & payments and Mock interviews. Every other dashboard page sends them to
// Upgrade Plan: on a full load, and on a click inside the app, where Next.js
// renders only the page that changed and skips the shared layout's own check.
// Works on the local test user (LOCAL_TEST_EMAIL) and puts their plan date back.

import { readdirSync, readFileSync, existsSync } from "node:fs";
import pg from "pg";

if (process.env.NODE_ENV === "production") {
  console.error("Run this against a local stack, not production.");
  process.exit(1);
}
const APP = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const USER = { email: process.env.LOCAL_TEST_EMAIL ?? "", password: process.env.LOCAL_TEST_PASSWORD ?? "" };

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(3)} ${name}${detail ? `  (${detail})` : ""}`);
}
const read = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");

// Read from the source: the module itself needs the whole server to load.
const LIMITED_MODE_PATHS = JSON.parse(/LIMITED_MODE_PATHS = (\[[^\]]*\])/.exec(read("lib/current-user.ts"))![1]) as string[];
const DASHBOARD = "app/(dashboard)";
const sections = readdirSync(DASHBOARD, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith("(") && !d.name.startsWith("_"))
  .map((d) => d.name);
const open = (s: string) => LIMITED_MODE_PATHS.includes(`/${s}`);
const locked = sections.filter((s) => !open(s));

/* ---- the code: every section is open or checks the plan itself ---- */
{
  const missing = locked.filter((s) => {
    const f = `${DASHBOARD}/${s}/layout.tsx`;
    return !existsSync(f) || !/lockInLimitedMode\(\)/.test(read(f));
  });
  check("C1", "every dashboard section is open in limited mode or checks the plan on each visit", missing.length === 0, missing.join(", ") || `${locked.length} locked`);
  const mw = read("middleware.ts");
  const unseen = sections.filter((s) => !mw.includes(`"/${s}/:path*"`) && !mw.includes(`"/${s}"`));
  check("C2", "the middleware sees every dashboard section, so signed-out visitors go to log in", unseen.length === 0, unseen.join(", "));
}

/* ---- the app: an expired user, signed in ---- */
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as T[];

const res0 = await fetch(`${APP}/api/auth/sign-in/email`, { method: "POST", headers: { "content-type": "application/json", origin: APP, "x-real-ip": "10.9.7.1" }, body: JSON.stringify(USER) });
if (!res0.ok) {
  console.error(`Sign-in as the local test user failed (${res0.status}).`);
  process.exit(1);
}
const cookie = res0.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const [me] = await q<{ id: string; plan_expires_at: Date | null }>(`select id, plan_expires_at from "user" where email = $1`, [USER.email]);

/** One page after another: the dev server answers many at once with errors of its own. */
const each = async (list: string[], bad: (p: string) => Promise<string | null>) => {
  const out: string[] = [];
  for (const p of list) {
    const b = await bad(p);
    if (b) out.push(b);
  }
  return out;
};

/** What Next.js asks for when someone clicks a link while on `from`: only the page part, the shared layout kept. */
const tree = (from: string) =>
  encodeURIComponent(JSON.stringify(["", { children: ["(dashboard)", { children: [from, { children: ["__PAGE__", {}] }] }] }, null, null, true]));
const goesToUpgrade = async (path: string, from?: string) => {
  const r = await fetch(`${APP}${path}`, { headers: { cookie, ...(from && { rsc: "1", "next-router-state-tree": tree(from) }) }, redirect: "manual" });
  const where = r.headers.get("location") ?? "";
  if (r.status >= 300 && r.status < 400) return where.includes("/upgrade");
  // A click inside the app gets the redirect in the page data instead.
  const body = await r.text();
  return !!from && /NEXT_REDIRECT[^"\n]*\/upgrade/.test(body);
};

try {
  await q(`update "user" set plan_expires_at = now() - interval '1 day' where id = $1`, [me.id]);
  const pages = locked.map((s) => `/${s}`);

  const full = await each(pages, async (p) => ((await goesToUpgrade(p)) ? null : p));
  check("L1", "every locked page sends an expired user to Upgrade Plan on a full load", full.length === 0, full.join(", ") || `${pages.length} pages`);

  const clicks: string[] = [];
  for (const from of ["upgrade", "mock-interviews", "settings"])
    for (const p of pages) if (!(await goesToUpgrade(p, from))) clicks.push(`${from} → ${p}`);
  check("L2", "a click inside the app to a locked page goes to Upgrade Plan too", clicks.length === 0, clicks.slice(0, 6).join(", ") || `${pages.length * 3} clicks`);

  const deep = ["/ats-reports/00000000-0000-4000-8000-000000000000", "/leads?view=board"];
  const deeper = await each(deep, async (p) => ((await goesToUpgrade(p)) && (await goesToUpgrade(p, "upgrade")) ? null : p));
  check("L3", "pages inside a locked section and addresses with a query are locked as well", deeper.length === 0, deeper.join(", "));

  const shut: string[] = [];
  for (const p of ["/upgrade", "/settings", "/guides", "/orders", "/mock-interviews/ai"]) {
    const r = await fetch(`${APP}${p}`, { headers: { cookie }, redirect: "manual" });
    if (r.status !== 200) shut.push(`${p}:${r.status}`);
  }
  check("L4", "Upgrade Plan, Settings, guides, Orders and Mock interviews stay open", shut.length === 0, shut.join(", "));

  // The same pages for someone whose plan is running.
  await q(`update "user" set plan_expires_at = now() + interval '30 days' where id = $1`, [me.id]);
  const blocked = await each(pages, async (p) => {
    const r = await fetch(`${APP}${p}`, { headers: { cookie }, redirect: "manual" });
    return r.status === 200 ? null : `${p}:${r.status}`;
  });
  check("L5", "with a plan running, none of them is locked", blocked.length === 0, blocked.join(", "));

  const signedOut = await each(pages, async (p) => {
    const r = await fetch(`${APP}${p}`, { redirect: "manual" });
    return r.status >= 300 && r.status < 400 && (r.headers.get("location") ?? "").includes("/login") ? null : p;
  });
  check("L6", "signed out, every locked page goes to log in", signedOut.length === 0, signedOut.join(", "));
} finally {
  await q(`update "user" set plan_expires_at = $2 where id = $1`, [me.id, me.plan_expires_at]);
  const [now] = await q<{ plan_expires_at: Date | null }>(`select plan_expires_at from "user" where id = $1`, [me.id]);
  check("Z1", "the test user's plan date is exactly as it was", String(now.plan_expires_at) === String(me.plan_expires_at));
  await db.end();
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
