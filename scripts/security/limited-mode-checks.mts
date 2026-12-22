// Limited mode and deactivated accounts (knowledge base: plans/plan-expiry.md). From
// the repo root, against the local dev server:
//
//   APP_URL=http://localhost:3000 node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/limited-mode-checks.mts
//
// An expired user may only open Upgrade Plan, Settings, Help & support, guides,
// Orders & payments and Mock interviews. Every other dashboard page sends them to
// Upgrade Plan: on a full load, and on a click inside the app, where Next.js
// renders only the page that changed and skips the shared layout's own check.
// A deactivated account reaches no dashboard page at all and no interview, voice,
// archive or package action (pentest round 1, M1). Works on the local test user
// (LOCAL_TEST_EMAIL) and puts their plan date and status back.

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
  const unguarded = sections.filter((s) => open(s)).filter((s) => {
    const f = `${DASHBOARD}/${s}/layout.tsx`;
    return !existsSync(f) || !/lockIfDeactivated\(\)/.test(read(f));
  });
  check("C3", "every section open in limited mode still turns a deactivated account away on each visit", unguarded.length === 0, unguarded.join(", "));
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
const [me] = await q<{ id: string; plan_expires_at: Date | null; status: string }>(`select id, plan_expires_at, status from "user" where email = $1`, [USER.email]);

/* Server Actions by name, from the dev server's manifest. */
const MANIFEST = process.env.ACTION_MANIFEST ?? ".next/server/server-reference-manifest.json";
// The dev server adds a page's actions when it first builds the page, so it's read again each time.
function actionIds() {
  const out = new Map<string, { id: string; page: string }>();
  for (const [id, e] of Object.entries((JSON.parse(read(MANIFEST)) as { node: Record<string, { workers: Record<string, unknown>; exportedName?: string }> }).node)) {
    const all = Object.keys(e.workers).filter((w) => w.startsWith("app/"));
    // A page with an id in its address gets this run's interview.
    const worker = all.find((w) => !w.includes("[")) ?? all[0] ?? "";
    const page = ("/" + worker.replace(/^app\//, "").replace(/\/page$/, "").split("/").filter((s) => !/^\(.*\)$/.test(s)).join("/")).replace(/\/$/, "") || "/";
    if (e.exportedName && !out.has(e.exportedName)) out.set(e.exportedName, { id, page: page.replace(/\[[^\]]+\]/g, liveId ?? "00000000-0000-4000-8000-000000000000") });
  }
  return out;
}
/** Calls an action and returns what it answered (null when it threw or answered nothing). */
async function action(name: string, args: unknown[]): Promise<{ status: number; value: unknown; text: string }> {
  const a = actionIds().get(name);
  if (!a) throw new Error(`action ${name} not in the manifest`);
  const r = await fetch(`${APP}${a.page}`, { method: "POST", redirect: "manual", headers: { "next-action": a.id, accept: "text/x-component", origin: APP, cookie, "content-type": "text/plain;charset=UTF-8" }, body: JSON.stringify(args) });
  const text = await r.text();
  const row = text.split("\n").find((l) => /^1:/.test(l));
  let value: unknown = null;
  try {
    value = row ? JSON.parse(row.slice(2)) : null;
  } catch {
    value = row?.slice(2) ?? null;
  }
  return { status: r.status, value, text };
}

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
const goesTo = async (target: string, path: string, from?: string) => {
  const r = await fetch(`${APP}${path}`, { headers: { cookie, ...(from && { rsc: "1", "next-router-state-tree": tree(from) }) }, redirect: "manual" });
  const where = r.headers.get("location") ?? "";
  if (r.status >= 300 && r.status < 400) return where.includes(target);
  // A click inside the app gets the redirect in the page data instead.
  const body = await r.text();
  return !!from && new RegExp(`NEXT_REDIRECT[^"\\n]*${target}`).test(body);
};
const goesToUpgrade = (path: string, from?: string) => goesTo("/upgrade", path, from);

let liveId: string | null = null;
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

  /* ---- the default résumé must be one of your own (pentest R2-L4) ---- */
  await q(`update "user" set plan_expires_at = now() + interval '30 days' where id = $1`, [me.id]);
  const [theirs] = await q<{ id: string }>("select id from resumes where user_id <> $1 limit 1", [me.id]);
  const mineBefore = await q<{ id: string; is_default: boolean }>("select id, is_default from resumes where user_id = $1 order by id", [me.id]);
  const [setBefore] = await q<{ default_resume_id: string | null }>("select default_resume_id from user_settings where user_id = $1", [me.id]);
  try {
    if (!theirs) check("R1", "another user's résumé can't be made your default", false, "no other user's résumé to try");
    else {
      for (const p of ["/settings"]) await fetch(`${APP}${p}`, { headers: { cookie } });
      const r = await action("setDefaultResumeAction", [theirs.id]);
      const [setAfter] = await q<{ default_resume_id: string | null }>("select default_resume_id from user_settings where user_id = $1", [me.id]);
      const mineAfter = await q<{ id: string; is_default: boolean }>("select id, is_default from resumes where user_id = $1 order by id", [me.id]);
      check(
        "R1",
        "another user's résumé can't be made your default, and your own default stays",
        setAfter?.default_resume_id !== theirs.id && setAfter?.default_resume_id === setBefore?.default_resume_id && JSON.stringify(mineAfter) === JSON.stringify(mineBefore) && /isn't there anymore/.test(r.text),
        `saved ${setAfter?.default_resume_id === theirs.id ? "theirs" : "unchanged"}`,
      );
    }
  } finally {
    for (const m of mineBefore) await q("update resumes set is_default = $2 where id = $1", [m.id, m.is_default]);
    if (setBefore) await q("update user_settings set default_resume_id = $2 where user_id = $1", [me.id, setBefore.default_resume_id]);
  }

  /* ---- a deactivated account (pentest M1) ---- */
  // An interview under way, copied from one with a question plan, for the clock check.
  const [live] = await q<{ id: string; active_seconds: number }>(
    `insert into ai_interviews select (jsonb_populate_record(null::ai_interviews, to_jsonb(i) || jsonb_build_object(
       'id', gen_random_uuid(), 'user_id', $1::text, 'status', 'in_progress', 'started_at', now(), 'last_active_at', now() - interval '10 seconds',
       'ended_at', null, 'archive_id', null, 'credited_from_id', null, 'credit_id', null, 'voice_id', null, 'end_reason', null, 'coverage', 'free', 'price_full_paise', 0, 'price_paise', 0, 'discount_percent', 0))).*
     from ai_interviews i where i.question_plan is not null order by i.created_at desc limit 1 returning id, active_seconds`,
    [me.id],
  );
  liveId = live?.id ?? null;
  // Pages whose actions are called below, so the dev server has built them.
  for (const p of ["/mock-interviews/packages", "/mock-interviews/ai", "/mock-interviews/history", `/mock-interviews/ai/session/${liveId}`]) await fetch(`${APP}${p}`, { headers: { cookie } });
  await q(`update "user" set status = 'inactive' where id = $1`, [me.id]);
  // Sections with a page of their own (Help & support only has pages for each ticket).
  const everywhere = sections.filter((s) => existsSync(`${DASHBOARD}/${s}/page.tsx`)).map((s) => `/${s}`);
  const offFull = await each(everywhere, async (p) => ((await goesTo("/deactivated", p)) ? null : p));
  const offClick: string[] = [];
  for (const from of ["mock-interviews", "settings"]) for (const p of everywhere) if (p !== `/${from}` && !(await goesTo("/deactivated", p, from))) offClick.push(`${from} → ${p}`);
  // Inside one section, where the section's own layout is kept too.
  const inside = (["history", "performance", "packages", "ai/new"] as const).map((s) => `/mock-interviews/${s}`);
  const tree2 = encodeURIComponent(JSON.stringify(["", { children: ["(dashboard)", { children: ["mock-interviews", { children: ["ai", { children: ["__PAGE__", {}] }] }] }] }, null, null, true]));
  for (const p of inside) {
    const r = await fetch(`${APP}${p}`, { headers: { cookie, rsc: "1", "next-router-state-tree": tree2 }, redirect: "manual" });
    if (!/NEXT_REDIRECT[^"\n]*\/deactivated/.test(await r.text()) && !(r.headers.get("location") ?? "").includes("/deactivated")) offClick.push(`ai → ${p}`);
  }
  check("D1", "a deactivated account is sent to /deactivated from every dashboard page, on a full load and on a click, inside a section too", offFull.length === 0 && offClick.length === 0, [...offFull, ...offClick].slice(0, 6).join(", ") || `${everywhere.length * 3 + inside.length} tries`);

  const beat = live ? await action("interviewHeartbeatAction", [live.id]) : null;
  const [after] = live ? await q<{ active_seconds: number }>("select active_seconds from ai_interviews where id = $1", [live.id]) : [];
  check("D2", "a deactivated account's interview gets no heartbeat, and its clock doesn't move", !!live && beat!.value === null && after.active_seconds === live.active_seconds, live ? `${JSON.stringify(beat!.value).slice(0, 40)}, clock ${live.active_seconds} → ${after.active_seconds}` : "no interview with a plan to copy");
  const said = [
    await action("startInterviewAction", [live?.id ?? "00000000-0000-4000-8000-000000000000", true]),
    await action("answerInterviewAction", [live?.id ?? "00000000-0000-4000-8000-000000000000", "An answer"]),
    await action("endInterviewAction", [live?.id ?? "00000000-0000-4000-8000-000000000000"]),
    await action("startPackageCheckoutAction", ["00000000-0000-4000-8000-000000000000"]),
    await action("getInterviewArchivesAction", []),
    await action("suggestTopicsAction", ["00000000-0000-4000-8000-000000000000", "HR interview"]),
  ];
  const told = said.filter((r) => /deactivated/i.test(JSON.stringify(r.value) + r.text)).length;
  check("D3", "interview, package, archive and topic actions refuse a deactivated account", told === said.length, `${told} of ${said.length} say so`);
  const voice = await fetch(`${APP}/api/mock-interviews/voice`, { method: "POST", headers: { cookie, origin: APP, "content-type": "application/json" }, body: JSON.stringify({ interview: live?.id ?? "00000000-0000-4000-8000-000000000000", sample: "hello" }) });
  const leave = await fetch(`${APP}/api/mock-interviews/${live?.id ?? "00000000-0000-4000-8000-000000000000"}/leave`, { method: "POST", headers: { cookie, origin: APP } });
  check("D4", "the interviewer's voice and the leave signal refuse a deactivated account", voice.status === 403 && leave.status === 403, `voice ${voice.status}, leave ${leave.status}`);
  // A status that isn't one of the two can't be stored, because it would count as active (pentest I1).
  const odd = await q(`update "user" set status = 'deactivated' where id = $1`, [me.id]).then(() => "stored", (e: Error) => e.message);
  check("D5", "a user's status can only be active or inactive", /user_status_ck/.test(odd), odd.slice(0, 80));
} finally {
  await q(`update "user" set plan_expires_at = $2, status = $3 where id = $1`, [me.id, me.plan_expires_at, me.status]);
  if (liveId) await q("delete from ai_interviews where id = $1", [liveId]);
  const [now] = await q<{ plan_expires_at: Date | null }>(`select plan_expires_at from "user" where id = $1`, [me.id]);
  const [st] = await q<{ status: string }>(`select status from "user" where id = $1`, [me.id]);
  check("Z1", "the test user's plan date and status are exactly as they were, and the copied interview is gone", String(now.plan_expires_at) === String(me.plan_expires_at) && st.status === me.status && (!liveId || !(await q("select 1 from ai_interviews where id = $1", [liveId])).length));
  await db.end();
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
