// Central AI checks (docs/central-ai/spec.md, phase 7), run before a deploy.
// Run from the repo root against the local stack, with the dev server up:
//
//   APP_URL=http://localhost:3000 node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/central-ai-checks.mts
//
// No AI provider is ever called: outbound fetch is replaced in this process,
// and the failover checks add a fake backup key for the run. No email leaves:
// nodemailer is stubbed, SES points at a closed port and admins are set
// inactive while alerts can fire. Everything the script changes (the backup
// key row, ai_settings, the test user's plan and limits, the free total, a
// plan's AI tokens, the admins' status, the usage rows it causes) is put back.
// APP_URL adds the HTTP checks (admin-only actions, no key in pages).
// Prints PASS/FAIL per check and exits non-zero on any FAIL.

import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";
import pg from "pg";

if (process.env.NODE_ENV === "production") {
  console.error("Run this against a local stack, not production.");
  process.exit(1);
}
process.env.SES_ENDPOINT = "http://127.0.0.1:9";

const APP = (process.env.APP_URL ?? "").replace(/\/$/, "");
const MANIFEST = process.env.ACTION_MANIFEST ?? ".next/server/server-reference-manifest.json";
const USER = { email: process.env.LOCAL_TEST_EMAIL ?? "", password: process.env.LOCAL_TEST_PASSWORD ?? "" };
const ADMIN = { email: process.env.LOCAL_TEST_ADMIN_EMAIL ?? "", password: process.env.LOCAL_TEST_ADMIN_PASSWORD ?? "" };
const RUN = Math.random().toString(36).slice(2, 8);
const MARK_MODEL = `sec-check-${RUN}`; // model on usage rows this script inserts
const FAKE_BACKUP = `sk-sec-check-backup-${RUN}-not-real`;
const PROVIDER_SECRET = `PROVIDER-DETAIL-${RUN}`; // in every stubbed error body; must never reach a user

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(4)} ${name}${detail ? `  (${detail})` : ""}`);
}
const read = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[];

/* ---------------- stand-ins: AI providers and email ---------------- */

type Behavior = "ok" | "network" | "badjson" | { status: number; body?: string };
const plan: { primary: Behavior; backup: Behavior } = { primary: "ok", backup: "ok" };
const calls: ("primary" | "backup")[] = [];
const stray: string[] = [];
const realFetch = globalThis.fetch;

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  // A data: address is built in, never the network (the PDF library loads its layout engine this way).
  if (url.startsWith("data:")) return realFetch(input, init);
  const host = new URL(url).hostname;
  if (host === "localhost" || host === "127.0.0.1") return realFetch(input, init);
  if (!/api\.openai\.com|openrouter\.ai|api\.anthropic\.com/.test(host)) {
    stray.push(host);
    throw new Error(`blocked outbound call in checks: ${host}`);
  }
  const h = new Headers(init?.headers);
  const auth = h.get("authorization") ?? h.get("x-api-key") ?? "";
  const slot = auth.includes(FAKE_BACKUP) ? "backup" : "primary";
  calls.push(slot);
  const b = plan[slot];
  if (b === "network") throw new TypeError("fetch failed");
  if (b === "badjson") return new Response("<html>not json</html>", { status: 200 });
  if (b !== "ok") return new Response(b.body ?? `{"error":"${PROVIDER_SECRET}"}`, { status: b.status });
  return Response.json({
    choices: [{ message: { content: `reply from ${slot}` } }],
    content: [{ text: `reply from ${slot}` }],
    usage: { prompt_tokens: 300, completion_tokens: 50, input_tokens: 300, output_tokens: 50 },
  });
}) as typeof fetch;

const sentMail: string[] = [];
(nodemailer as unknown as { createTransport: unknown }).createTransport = () => ({
  sendMail: async (m: { to: string }) => {
    sentMail.push(String(m.to));
    return { messageId: `<sec-${RUN}@local>`, accepted: [m.to], rejected: [] };
  },
  verify: async () => true,
  close: () => {},
});

const { encryptSecret, decryptSecret } = await import("../../lib/crypto.ts");
const { aiComplete } = await import("../../lib/ai.ts");
const { clearAiKeyCache } = await import("../../lib/ai-keys.ts");
const { getAiAllowance, addFreeTokens } = await import("../../lib/ai-allowance.ts");
const { getAiPlanLimits } = await import("../../lib/entitlements.ts");
const { planAiLimits } = await import("../../lib/plans.ts");
const { db: appDb } = await import("../../lib/db.ts");
const { withAiActionLimit, aiTriesLeft, getActionLimits, saveActionLimits } = await import("../../lib/ai-action-limits.ts");
const al = await import("../../lib/ai-action-limits-model.ts");
const cm = await import("../../lib/central-ai-model.ts");
const { AI_FEATURES } = await import("../../lib/ai-usage-model.ts");

/* ---------------- S: code and schema ---------------- */

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n.startsWith(".")) continue;
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|mts|md|html)$/.test(n)) out.push(p);
  }
  return out;
}
const SRC = ["app", "components", "lib", "actions", "docs"].flatMap((d) => walk(d));

{
  const appFeatures = Object.entries(AI_FEATURES).filter(([, v]) => v.key === "admin").map(([k]) => k);
  const grouped = cm.AI_MODEL_GROUPS.flatMap((g) => g.features as string[]);
  const dupes = grouped.filter((f, i) => grouped.indexOf(f) !== i);
  const missing = appFeatures.filter((f) => !grouped.includes(f));
  const moduleInGroup = grouped.filter((f) => AI_FEATURES[f as keyof typeof AI_FEATURES]?.key !== "admin");
  check("S1", "every App AI feature is in exactly one model group", !dupes.length && !missing.length && !moduleInGroup.length, [...dupes, ...missing, ...moduleInGroup].join(", "));

  const adminGroup = cm.AI_MODEL_GROUPS.find((g) => g.key === "admin")!.features;
  const wrong = Object.keys(AI_FEATURES).filter(
    (f) => cm.countsTowardPlan(f as never) === (adminGroup.includes(f as never) || cm.OWN_LIMIT.has(f as never)) && grouped.includes(f),
  );
  check("S2", "only the Admin group and features with a plan limit of their own skip the plan allowance", !wrong.length, wrong.join(", "));

  const used = new Set<string>();
  for (const f of SRC.filter((f) => /\.(tsx?)$/.test(f))) for (const m of read(f).matchAll(/feature: "([a-z_]+)"/g)) used.add(m[1]);
  used.delete("all");
  const unknown = [...used].filter((f) => !(f in AI_FEATURES));
  check("S3", "every feature tag used in code is a known AI feature", !unknown.length, unknown.join(", "));

  const leftovers = SRC.filter((f) => {
    const s = read(f);
    return /settings\?tab=ai\b|AI_PROVIDER_KEY_PREFIX|aiProviderSchema|aiKeySchema|hasAiKey\b/.test(s) || /\bAdd your AI key\b/.test(s);
  });
  check("S4", "no user AI key settings, links or schemas left", !leftovers.length, leftovers.join(", "));

  const guides = walk("docs/guides").filter((f) => /AI key|tab=ai\b|own key/i.test(read(f).replace("There's no AI key to set up", "")));
  check("S5", "How-to guides don't tell users to add an AI key", !guides.length, guides.join(", "));

  const cols = await q<{ table_name: string; column_name: string }>(
    `select table_name, column_name from information_schema.columns
      where table_schema = 'public' and table_name in ('user_settings','app_ai_config','mock_interview_config')
        and column_name ~ '(key|ciphertext|provider)' and column_name <> 'voice_provider'`,
  );
  check("S6", "no AI key columns left on user_settings, app_ai_config or mock_interview_config", !cols.length, cols.map((c) => `${c.table_name}.${c.column_name}`).join(", "));

  const loader = read("lib/admin/ai-keys-data.ts");
  check("S7", "the AI settings loader never selects key ciphertext", !/keyCiphertext\s*:|select\(\)\s*\.from\(aiKeys\)/.test(loader));

  const tpl = read("lib/email-templates-model.ts");
  check("S8", "both AI alert emails are registered in Email templates", /key: "ai_backup_used"/.test(tpl) && /key: "ai_keys_failing"/.test(tpl));

  // Every AI call goes through lib/ai.ts, so failover, limits and logging can't be skipped.
  const direct = SRC.filter(
    (f) => !f.startsWith("docs") && f !== path.join("lib", "ai.ts") && /api\.openai\.com|api\.anthropic\.com\/v1\/messages|openrouter\.ai\/api\/v1\/chat/.test(read(f)),
  );
  check("S9", "AI providers are called only from lib/ai.ts", !direct.length, direct.join(", "));
}

/* ---------------- C: prompt comparison ---------------- */

{
  const ctx = await import("../../lib/ai-contexts.ts");
  // The exact strings the features sent before the builders were shared.
  const oldScore = [
    "Role: PM at Acme",
    "Job description:\nShip things",
    "Candidate resume (Main):\nDid things",
    "Candidate's career profile (their stated goals and skills; the resume is the evidence):\nWants PM roles",
  ].join("\n\n");
  const newScore = ctx.fitScoreContext({ title: "PM", company: "Acme", jd: "Ship things", resumeLabel: "Main", resumeText: "Did things", career: "Wants PM roles" });
  const oldDraft = [
    "Message type: Referral ask",
    "Recipient: Asha, Recruiter (Recruiter)",
    "Role: PM at Acme",
    "Job context: Ship things",
    "My resume (Main):\nDid things",
  ].join("\n");
  const newDraft = ctx.draftContext({
    messageType: "Referral ask",
    recipientName: "Asha",
    recipientTitle: "Recruiter",
    connection: "Recruiter",
    title: "PM",
    company: "Acme",
    jobContext: "Ship things",
    resume: { label: "Main", text: "Did things" },
  });
  check("C1", "shared builders send exactly what the features sent before", newScore === oldScore && newDraft === oldDraft);
  const a = ctx.parseFitScore('```json\n{"score": 72.4, "rationale": "Missing SQL."}\n```');
  const b = ctx.parseFitScore("I'd give this a 64 because of gaps.");
  const c = ctx.parseFitScore("No idea.");
  check("C2", "scores are read from JSON, from plain text, or refused", a?.score === 72 && a.rationale === "Missing SQL." && b?.score === 64 && c === null);
  check("C3", "the fit score system prompt keeps the reply format", ctx.fitScoreSystem("Base").startsWith("Base\n\n") && ctx.fitScoreSystem("Base").includes('"score"'));
  const action = read("actions/admin-prompt-compare.ts");
  const body = action.split("export async function comparePromptsAction")[1] ?? "";
  check("C4", "comparison is admin-only and never counts toward a plan", body.includes("await requireAdmin()") && body.indexOf("await requireAdmin()") < body.indexOf("safeParse(") && /feature: "prompt_compare"/.test(action) && !cm.countsTowardPlan("prompt_compare" as never));
  check("C5", "each side uses the real feature's model group", /group: featureGroup\(FEATURE\[kind\]\)/.test(action) && /lead_summary/.test(action) && /fit_score/.test(action) && /outreach_draft/.test(action));

  // Users compare their own prompt with Jobtiva's in Settings → AI prompts.
  const userAi = read("actions/ai.ts");
  const userCmp = (userAi.split("export async function comparePromptAction")[1] ?? "").split("\nexport ")[0];
  check(
    "C6",
    "a user comparison returns outputs only, never Jobtiva's prompt",
    /return \{ ok: true as const, mine, jobtiva \}/.test(userCmp) && (userCmp.match(/\btheirs\b/g) ?? []).length === 2,
  );
  check(
    "C7",
    "one user comparison is one prompt test, both calls on the real feature's model",
    /withAiActionLimit\(userId, "prompt_test", null,/.test(userCmp) && /feature: "prompt_test",\s*group: featureGroup\(FEATURE_FOR\[kind\]\)/.test(userCmp),
  );
  check("C8", "a user comparison saves nothing", !/\.insert\(|\.update\(|\.delete\(|advanceLeadStatus|touchLead/.test(userCmp));
  const scoreSrc = (userAi.split("export async function scoreFitAction")[1] ?? "").split("\nexport ")[0];
  const draftSrc = (userAi.split("export async function draftOutreachAction")[1] ?? "").split("\nexport ")[0];
  check(
    "C9",
    "a user comparison builds the same request as the real buttons",
    /fitScoreMessage\(/.test(userCmp) && /fitScoreMessage\(/.test(scoreSrc) && /draftMessage\(/.test(userCmp) && /draftMessage\(/.test(draftSrc),
  );
  const { promptCompareSchema } = await import("../../lib/schemas.ts");
  const okText = promptCompareSchema.safeParse({ kind: "summary", prompt: "Be brief.", source: { mode: "text", text: "A job." } }).success;
  const noPrompt = promptCompareSchema.safeParse({ kind: "summary", prompt: "  ", source: { mode: "text", text: "A job." } }).success;
  const badLead = promptCompareSchema.safeParse({ kind: "score", prompt: "Be strict.", source: { mode: "lead", leadId: " " } }).success;
  const badKind = promptCompareSchema.safeParse({ kind: "salary", prompt: "x", source: { mode: "text", text: "y" } }).success;
  check("C10", "comparison input is checked (prompt, job id, kind)", okText && !noPrompt && !badLead && !badKind);
}

/* ---------------- M: messages users see ---------------- */

{
  const err = (m: string) => new Error(m);
  check("M1", "each limit has its own message", (["day", "month", "free"] as const).every((k) => cm.aiLimitMessage(err(`${cm.AI_LIMIT_REACHED}:${k}`)) === cm.AI_LIMIT_MESSAGES[k]));
  check("M2", "other errors aren't limit messages", cm.aiLimitMessage(err("AI_LIMIT_REACHED:week")) === null && cm.aiLimitMessage(err("boom")) === null);
  const leak = cm.aiUserMessage(err(`OpenAI error 401: invalid api key ${PROVIDER_SECRET}`));
  check("M3", "a provider error never reaches the user", !leak.includes(PROVIDER_SECRET) && !/OpenAI|401/.test(leak), leak);
  check("M4", "network and timeout errors read as try again", cm.aiUserMessage(new TypeError("fetch failed")) === cm.AI_FAILED_MESSAGE && cm.aiUserMessage(err("The operation was aborted due to timeout")) === cm.AI_FAILED_MESSAGE);
  check("M5", "no key set up reads as AI unavailable", ["AI_NOT_CONFIGURED", "ADMIN_AI_NOT_CONFIGURED", "MODULE_AI_NOT_CONFIGURED"].every((m) => cm.aiUserMessage(err(m)) === cm.AI_UNAVAILABLE_MESSAGE));
  check("M6", "AI actions estimate rounds down", cm.aiActionsEstimate(2_200_000, 4000) === 550 && cm.aiActionsEstimate(2_230_000, 4000) === 550 && cm.aiActionsEstimate(30_000, 4000) === 7 && cm.aiActionsEstimate(0, 4000) === 0);
  check("M7", "used percent caps at 100 and is null when unlimited", cm.aiUsedPercent(50, 100) === 50 && cm.aiUsedPercent(500, 100) === 100 && cm.aiUsedPercent(5, null) === null);
}

/* ---------------- people and saved state ---------------- */

const [admin] = await q<{ id: string }>(`select id from "user" where email = $1 and role = 'admin'`, [ADMIN.email]);
const [tuser] = await q<{ id: string; plan_id: string | null; ai_limits_set: boolean; ai_tokens_daily: string | null; ai_tokens_monthly: string | null }>(
  `select id, plan_id, ai_limits_set, ai_tokens_daily, ai_tokens_monthly from "user" where email = $1 and role = 'user'`,
  [USER.email],
);
if (!admin || !tuser?.plan_id) {
  console.error("Needs the local test admin and a test user with a plan (LOCAL_TEST_ADMIN_EMAIL, LOCAL_TEST_EMAIL).");
  process.exit(1);
}
const [freePlan] = await q<{ id: string }>(`select id from plans where is_free order by is_default desc limit 1`);
const [tPlan] = await q<{ id: string; is_free: boolean; ai_tokens_daily: string | null; ai_tokens_monthly: string | null }>(
  `select id, is_free, ai_tokens_daily, ai_tokens_monthly from plans where id = $1`,
  [tuser.plan_id],
);
const [freeUse] = await q<{ tokens: string }>(`select tokens from ai_free_usage where user_id = $1`, [tuser.id]);
const savedSettings = (await q(`select * from ai_settings where id = 'app'`))[0] ?? null;
const savedBackup = (await q(`select * from ai_keys where area = 'app' and slot = 'backup'`))[0] ?? null;
const [hasPrimary] = await q(`select 1 from ai_keys where area = 'app' and slot = 'primary' and key_ciphertext is not null`);
const activeAdmins = (await q<{ id: string }>(`select id from "user" where role = 'admin' and status = 'active'`)).map((r) => r.id);
const startedAt = (await q<{ now: Date }>(`select now() as now`))[0].now;
const num = (v: string | null) => (v === null ? null : Number(v));

async function setUserLimits(daily: number | null, monthly: number | null, planId = tuser.plan_id) {
  await q(`update "user" set plan_id = $1, ai_limits_set = true, ai_tokens_daily = $2, ai_tokens_monthly = $3 where id = $4`, [planId, daily, monthly, tuser.id]);
}
async function logRow(userId: string, tokens: number, feature = "lead_summary", keyKind = "admin") {
  await q(`insert into ai_usage_log (feature, key_kind, user_id, provider, model, tokens_in, tokens_out, ok) values ($1, $2, $3, 'openai', $4, $5, 0, true)`, [
    feature,
    keyKind,
    userId,
    MARK_MODEL,
    tokens,
  ]);
}

try {
  /* ---------------- H: over HTTP ---------------- */

  if (APP) {
    const signIn = async (kind: "user" | "admin", who: { email: string; password: string }) => {
      if (kind === "admin") {
        const { adminSignIn } = await import("./admin-sign-in.mts");
        return adminSignIn({ app: APP, ...who, query: (s, p) => pool.query(s, p), fetchFn: realFetch, headers: { "x-real-ip": "10.9.1.7" } });
      }
      const res = await realFetch(`${APP}/api/${kind === "admin" ? "admin-auth" : "auth"}/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: APP, "x-real-ip": `10.9.${kind === "admin" ? 1 : 2}.7` },
        body: JSON.stringify(who),
      });
      if (!res.ok) throw new Error(`${kind} sign-in failed: ${res.status}`);
      return res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    };
    const page = async (p: string, cookie = "") => {
      const res = await realFetch(`${APP}${p}`, { redirect: "manual", headers: { cookie } });
      return { status: res.status, location: res.headers.get("location") ?? "", html: await res.text() };
    };
    const adminCookie = await signIn("admin", ADMIN);
    const userCookie = await signIn("user", USER);

    const settings = await page("/jmp-admin/settings?section=ai", adminCookie);
    const keys = await q<{ key_ciphertext: string }>(`select key_ciphertext from ai_keys where key_ciphertext is not null`);
    const leaked = keys.some((k) => settings.html.includes(k.key_ciphertext) || settings.html.includes(decryptSecret(k.key_ciphertext)));
    check("H1", "admin Settings → AI shows no key or key ciphertext", settings.status === 200 && keys.length > 0 && !leaked, `status ${settings.status}`);
    const mod = await page("/jmp-admin/mock-interviews/settings", adminCookie);
    const leakedMod = keys.some((k) => mod.html.includes(k.key_ciphertext) || mod.html.includes(decryptSecret(k.key_ciphertext)));
    check("H2", "Module settings shows no key or key ciphertext", mod.status === 200 && !leakedMod, `status ${mod.status}`);

    const asUser = await page("/jmp-admin/settings?section=ai", userCookie);
    check("H3", "a signed-in user can't open admin Settings → AI", asUser.status !== 200 || !/Primary key/.test(asUser.html), `status ${asUser.status}`);

    // Server Action ids come from the dev build's manifest (the pages above compiled them).
    const m = JSON.parse(readFileSync(MANIFEST, "utf8")) as { node: Record<string, { workers: Record<string, unknown>; exportedName?: string }> };
    const actionId = (name: string) => Object.entries(m.node).find(([, e]) => e.exportedName === name)?.[0];
    const post = async (name: string, args: unknown[], cookie: string) => {
      const id = actionId(name);
      if (!id) return null;
      const res = await realFetch(`${APP}/jmp-admin/settings`, {
        method: "POST",
        redirect: "manual",
        headers: { "next-action": id, accept: "text/x-component", origin: APP, cookie, "content-type": "text/plain;charset=UTF-8" },
        body: JSON.stringify(args),
      });
      return { status: res.status, body: await res.text(), redirect: res.headers.get("x-action-redirect") ?? "" };
    };
    // Refused = sent to the admin login before any work: no "ok" result, no validation message.
    const refused = (r: Awaited<ReturnType<typeof post>>) =>
      !!r && !/"ok":(true|false)/.test(r.body) && (/jmp-admin\/login/.test(r.redirect + r.body) || r.status >= 300);
    for (const [cookie, who, n] of [["", "signed out", "H4"], [userCookie, "a user", "H5"]] as const) {
      const save = await post("saveAiAreaAction", [{ area: "app" }], cookie);
      const test = await post("testAiAreaKeyAction", [{ area: "app", slot: "primary" }], cookie);
      check(n, `${who} can't save or test AI keys`, refused(save) && refused(test), save ? `save ${save.status}, test ${test?.status}` : "actions not in manifest");
    }
    const keysAfter = await q<{ n: string }>(`select count(*)::text as n from ai_keys where updated_at >= $1`, [startedAt]);
    check("H6", "no AI key row changed during the refused calls", keysAfter[0].n === "0");
  } else {
    console.log("SKIP  H    APP_URL not set: HTTP checks skipped");
  }

  /* ---------------- L: plan limits ---------------- */

  const base = await getAiAllowance(tuser.id);
  // Paid-style limits just above what the user has already used, so real usage today doesn't matter.
  const paidPlanId = tPlan.is_free ? ((await q<{ id: string }>(`select id from plans where not is_free limit 1`))[0]?.id ?? tuser.plan_id) : tuser.plan_id;
  const used0 = await (async () => {
    await setUserLimits(null, null, paidPlanId);
    return getAiAllowance(tuser.id);
  })();
  await setUserLimits(used0.today.used + 1000, used0.month.used + 100_000, paidPlanId);
  let a = await getAiAllowance(tuser.id);
  check("L1", "under both limits: not blocked", a.blocked === null && !a.exempt && !a.isFree, JSON.stringify(a.blocked));

  await logRow(tuser.id, 5000, "kb_assistant");
  await logRow(tuser.id, 5000, "lead_summary", "user");
  await logRow(tuser.id, 5000, "interview_turn", "module");
  a = await getAiAllowance(tuser.id);
  check("L2", "admin AI, old own-key rows and mock interviews don't count", a.today.used === used0.today.used && a.blocked === null, `${a.today.used} vs ${used0.today.used}`);

  await logRow(tuser.id, 1500);
  a = await getAiAllowance(tuser.id);
  check("L3", "over today's limit: blocked for the day", a.blocked === "day", String(a.blocked));

  const before = calls.length;
  let thrown = "";
  try {
    await aiComplete(tuser.id, "sys", "user", 50, { feature: "lead_summary" });
  } catch (e) {
    thrown = e instanceof Error ? e.message : String(e);
  }
  check("L4", "a counted AI call is refused before reaching the provider", thrown === `${cm.AI_LIMIT_REACHED}:day` && calls.length === before, thrown);

  await setUserLimits(null, used0.month.used + 1000, paidPlanId);
  a = await getAiAllowance(tuser.id);
  check("L5", "over the monthly limit: blocked for the month", a.blocked === "month", String(a.blocked));

  await setUserLimits(null, null, paidPlanId);
  a = await getAiAllowance(tuser.id);
  check("L6", "unlimited is never blocked", a.blocked === null && a.today.limit === null && a.month.limit === null);

  if (freePlan) {
    const total0 = Number(freeUse?.tokens ?? 0);
    await setUserLimits(null, total0 + 100, freePlan.id);
    a = await getAiAllowance(tuser.id);
    const okUnder = a.isFree && a.blocked === null && a.month.used === total0;
    await addFreeTokens(tuser.id, 200);
    a = await getAiAllowance(tuser.id);
    check("L7", "free plan: the total counts across days and blocks when used up", okUnder && a.blocked === "free" && a.month.used === total0 + 200, `${a.blocked} ${a.month.used}`);
  } else {
    console.log("SKIP  L7   no free plan");
  }

  const adm = await getAiAllowance(admin.id);
  check("L8", "admins aren't limited", adm.exempt && adm.blocked === null);

  // Bought limits (D21): a plan edit after purchase doesn't reach the subscriber.
  await q(`update plans set ai_tokens_daily = 1000, ai_tokens_monthly = 20000 where id = $1`, [tuser.plan_id]);
  const bought = await planAiLimits(tuser.plan_id);
  await q(`update "user" set plan_id = $1, ai_limits_set = $2, ai_tokens_daily = $3, ai_tokens_monthly = $4 where id = $5`, [
    tuser.plan_id,
    bought.aiLimitsSet,
    bought.aiTokensDaily,
    bought.aiTokensMonthly,
    tuser.id,
  ]);
  await q(`update plans set ai_tokens_daily = 5, ai_tokens_monthly = 50 where id = $1`, [tuser.plan_id]);
  const kept = await getAiPlanLimits(tuser.id);
  await q(`update "user" set ai_limits_set = false where id = $1`, [tuser.id]);
  const live = await getAiPlanLimits(tuser.id);
  check("L9", "subscribers keep the limits they bought; rows with no copy follow the plan", kept.daily === 1000 && kept.monthly === 20000 && live.daily === 5 && live.monthly === 50, `${JSON.stringify(kept)} ${JSON.stringify(live)}`);

  // Payment confirmation copies the limits inside its transaction; the same call here, rolled back.
  let inTx: Awaited<ReturnType<typeof planAiLimits>> | null = null;
  await appDb
    .transaction(async (tx) => {
      inTx = await planAiLimits(tuser.plan_id, tx);
      tx.rollback();
    })
    .catch(() => {});
  const got = inTx as Awaited<ReturnType<typeof planAiLimits>> | null;
  check("L10", "the limits copy works inside a payment's transaction", !!got?.aiLimitsSet && got.aiTokensDaily === 5 && got.aiTokensMonthly === 50, JSON.stringify(got));

  void base;

  /* ---------------- B: button limits ---------------- */

  const savedLimits = (await q<{ action_limits: unknown }>(`select action_limits from ai_settings where id = 'app'`))[0]?.action_limits ?? null;
  const jobA = "00000000-0000-4000-8000-00000000000a";
  const jobB = "00000000-0000-4000-8000-00000000000b";
  try {
    await setUserLimits(null, null, paidPlanId);
    const mine = { ...al.DEFAULT_ACTION_LIMITS.paid, fit_score: 2, prompt_test: 1 };
    await saveActionLimits({ free: { ...al.DEFAULT_ACTION_LIMITS.free, fit_score: 1 }, paid: mine });
    await q(`delete from ai_action_uses where user_id = $1`, [tuser.id]);
    const ok = async () => ({ ok: true as const });
    const bad = async () => ({ ok: false as const, error: "provider failed" });

    const d = al.DEFAULT_ACTION_LIMITS.paid;
    check("B1", "defaults are the agreed numbers", d.prompt_test === 5 && d.salary_insight === 7 && d.outreach_draft === 7 && d.fit_score === 7 && d.add_with_ai === 50);

    await withAiActionLimit(tuser.id, "fit_score", jobA, bad);
    const t0 = await aiTriesLeft(tuser.id, "fit_score", jobA);
    check("B2", "a failed try is given back", t0?.left === 2 && t0.limit === 2, JSON.stringify(t0));

    await withAiActionLimit(tuser.id, "fit_score", jobA, ok);
    await withAiActionLimit(tuser.id, "fit_score", jobA, ok);
    let ran = false;
    const third = await withAiActionLimit(tuser.id, "fit_score", jobA, async () => ((ran = true), { ok: true as const }));
    check("B3", "at the limit the work isn't run, with a plain message", !third.ok && !ran && "error" in third && /reset on Monday/.test(String(third.error)), JSON.stringify(third));

    const other = await withAiActionLimit(tuser.id, "fit_score", jobB, ok);
    check("B4", "per-job limits count each job on its own", other.ok);

    await q(`delete from ai_action_uses where user_id = $1`, [tuser.id]);
    const results = await Promise.all(Array.from({ length: 5 }, () => withAiActionLimit(tuser.id, "prompt_test", null, ok)));
    check("B5", "parallel clicks can't get past the limit", results.filter((x) => x.ok).length === 1, String(results.filter((x) => x.ok).length));

    // Yesterday doesn't count toward a daily limit; last week doesn't toward a weekly one.
    await q(`update ai_action_uses set used_at = (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') - interval '1 minute' where user_id = $1`, [tuser.id]);
    const day = await aiTriesLeft(tuser.id, "prompt_test");
    await q(`insert into ai_action_uses (user_id, action, lead_id, used_at) values ($1, 'fit_score', $2, (date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') - interval '1 minute')`, [tuser.id, jobA]);
    const week = await aiTriesLeft(tuser.id, "fit_score", jobA);
    check("B6", "days reset at midnight and weeks on Monday, India time", day?.left === 1 && week?.left === 2, `${JSON.stringify(day)} ${JSON.stringify(week)}`);

    if (freePlan) {
      await setUserLimits(null, null, freePlan.id);
      const f = await aiTriesLeft(tuser.id, "fit_score", jobB);
      check("B7", "a free plan uses the Free column", f?.limit === 1, JSON.stringify(f));
    }
    const adminLeft = await aiTriesLeft(admin.id, "prompt_test");
    check("B8", "admins aren't limited", adminLeft === null);

    await saveActionLimits({ free: al.DEFAULT_ACTION_LIMITS.free, paid: { ...al.DEFAULT_ACTION_LIMITS.paid, prompt_test: null } });
    await setUserLimits(null, null, paidPlanId);
    const blank = await aiTriesLeft(tuser.id, "prompt_test");
    check("B9", "a blank box means no limit", blank === null && (await getActionLimits()).paid.prompt_test === null);

    const src = read("actions/ai.ts") + read("actions/salary.ts");
    const wrapped = al.AI_ACTION_KEYS.filter((k) => !src.includes(`withAiActionLimit(userId, "${k}"`));
    check("B10", "every limited button is wrapped on the server", !wrapped.length, wrapped.join(", "));
    const compareSrc = read("actions/ai.ts").split("export async function comparePromptAction")[1] ?? "";
    check("B11", "prompt Compare needs the custom prompts plan feature", /customPrompts\) return \{ ok: false, error: PREMIUM_REQUIRED \}/.test(compareSrc));
  } finally {
    await q(`delete from ai_action_uses where user_id = $1 and used_at >= $2`, [tuser.id, new Date(new Date(startedAt).getTime() - 8 * 86_400_000)]);
    await q(`update ai_settings set action_limits = $1 where id = 'app'`, [savedLimits === null ? null : JSON.stringify(savedLimits)]);
  }

  /* ---------------- F: failover between keys ---------------- */

  if (!hasPrimary) {
    console.log("SKIP  F    no App AI primary key saved locally");
  } else {
    // No admin email can go out while alerts fire.
    if (activeAdmins.length) await q(`update "user" set status = 'inactive' where id = any($1)`, [activeAdmins]);
    await q(
      `insert into ai_keys (area, slot, provider, key_ciphertext, key_last4, models) values ('app', 'backup', 'openai', $1, 'real', '{}')
       on conflict (area, slot) do update set provider = 'openai', key_ciphertext = excluded.key_ciphertext, key_last4 = excluded.key_last4, models = '{}'`,
      [encryptSecret(FAKE_BACKUP)],
    );
    await q(`update ai_settings set app_skip_primary_until = null, app_alert_at = null, app_alert_kind = null where id = 'app'`);

    const run = async (p: Behavior, b: Behavior = "ok") => {
      await q(`update ai_settings set app_skip_primary_until = null where id = 'app'`);
      clearAiKeyCache();
      plan.primary = p;
      plan.backup = b;
      calls.length = 0;
      let text = "";
      let error = "";
      try {
        text = await aiComplete(admin.id, "sys", "user", 50, { feature: "lead_summary" });
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
      const [s] = await q<{ skip: Date | null }>(`select app_skip_primary_until as skip from ai_settings where id = 'app'`);
      return { text, error, calls: [...calls], skipped: !!s?.skip && s.skip.getTime() > Date.now() };
    };
    const lastRows = (n: number) =>
      q<{ key_slot: string; ok: boolean; error: string | null; fallback_reason: string | null }>(
        `select key_slot, ok, error, fallback_reason from ai_usage_log where user_id = $1 and created_at >= $2 order by created_at desc limit $3`,
        [admin.id, startedAt, n],
      );

    let r = await run("ok");
    check("F1", "a working primary answers alone", r.text === "reply from primary" && r.calls.join() === "primary");

    r = await run({ status: 401 });
    const rows = await lastRows(2);
    check(
      "F2",
      "401: switches to the backup, logs both, skips the primary",
      r.text === "reply from backup" && r.calls.join() === "primary,backup" && r.skipped &&
        rows[0]?.key_slot === "backup" && rows[0].ok && rows[0].fallback_reason === "http_401" && rows[1]?.key_slot === "primary" && !rows[1].ok && rows[1].error === "http_401",
      JSON.stringify({ calls: r.calls, skipped: r.skipped, rows }),
    );

    clearAiKeyCache();
    calls.length = 0;
    plan.primary = "ok";
    const text = await aiComplete(admin.id, "sys", "user", 50, { feature: "lead_summary" });
    const [skipRow] = await lastRows(1);
    check("F3", "while skipped, calls go straight to the backup", text === "reply from backup" && calls.join() === "backup" && skipRow?.fallback_reason === "primary_skipped", calls.join());

    const [alert] = await q<{ app_alert_kind: string | null }>(`select app_alert_kind from ai_settings where id = 'app'`);
    check("F4", "running on the backup raises the admin alert", alert?.app_alert_kind === "backup", String(alert?.app_alert_kind));

    const skipSwitch: number[] = [];
    for (const s of [402, 403]) {
      r = await run({ status: s });
      if (r.text === "reply from backup" && r.skipped) skipSwitch.push(s);
    }
    r = await run({ status: 429, body: `{"error":{"code":"insufficient_quota","message":"${PROVIDER_SECRET}"}}` });
    if (r.text === "reply from backup" && r.skipped) skipSwitch.push(429);
    check("F5", "402, 403 and an out-of-quota 429 switch and skip the primary", skipSwitch.join() === "402,403,429", skipSwitch.join());

    r = await run({ status: 429 });
    check("F6", "a plain 429 retries the primary once, then switches without skipping", r.text === "reply from backup" && r.calls.join() === "primary,primary,backup" && !r.skipped, r.calls.join());

    const plain: number[] = [];
    for (const s of [404, 500, 502, 503, 504, 529]) {
      r = await run({ status: s });
      if (r.text === "reply from backup" && !r.skipped && r.calls.join() === "primary,backup") plain.push(s);
    }
    check("F7", "404 and 5xx switch for this call only", plain.join() === "404,500,502,503,504,529", plain.join());

    r = await run("network");
    check("F8", "a network failure switches", r.text === "reply from backup" && !r.skipped);

    r = await run({ status: 400 });
    check("F9", "a 400 never switches (the backup would fail the same way)", !r.text && r.calls.join() === "primary" && /error 400/.test(r.error), r.calls.join());
    check("F10", "the user never sees the provider's error text", !cm.aiUserMessage(new Error(r.error)).includes(PROVIDER_SECRET));

    r = await run("badjson");
    check("F11", "an unreadable reply doesn't switch", !r.text && r.calls.join() === "primary");

    r = await run({ status: 500 }, { status: 503 });
    // The alert is recorded in the background, after the call has failed.
    let fail: { app_alert_kind: string | null } | undefined;
    for (let i = 0; i < 20 && fail?.app_alert_kind !== "failing"; i++) {
      await new Promise((res) => setTimeout(res, 100));
      [fail] = await q<{ app_alert_kind: string | null }>(`select app_alert_kind from ai_settings where id = 'app'`);
    }
    check("F12", "both keys failing: the call fails and the failing alert is raised", !r.text && r.calls.join() === "primary,backup" && fail?.app_alert_kind === "failing", `${r.calls.join()} ${fail?.app_alert_kind}`);

    check("F13", "no email was sent and no other host was called", sentMail.length === 0 && stray.length === 0, `${sentMail.length} mails, ${stray.join(",")}`);
  }
} finally {
  // Put back everything this script changed.
  await q(`update "user" set plan_id = $1, ai_limits_set = $2, ai_tokens_daily = $3, ai_tokens_monthly = $4 where id = $5`, [
    tuser.plan_id,
    tuser.ai_limits_set,
    num(tuser.ai_tokens_daily),
    num(tuser.ai_tokens_monthly),
    tuser.id,
  ]);
  await q(`update plans set ai_tokens_daily = $1, ai_tokens_monthly = $2 where id = $3`, [num(tPlan.ai_tokens_daily), num(tPlan.ai_tokens_monthly), tPlan.id]);
  if (freeUse) await q(`update ai_free_usage set tokens = $1 where user_id = $2`, [freeUse.tokens, tuser.id]);
  else await q(`delete from ai_free_usage where user_id = $1`, [tuser.id]);
  if (savedBackup) {
    const b = savedBackup as Record<string, unknown>;
    await q(`update ai_keys set provider = $1, key_ciphertext = $2, key_last4 = $3, models = $4, last_test = $5, updated_by = $6, updated_at = $7 where area = 'app' and slot = 'backup'`, [
      b.provider,
      b.key_ciphertext,
      b.key_last4,
      JSON.stringify(b.models),
      b.last_test === null ? null : JSON.stringify(b.last_test),
      b.updated_by,
      b.updated_at,
    ]);
  } else {
    await q(`delete from ai_keys where area = 'app' and slot = 'backup'`);
  }
  if (savedSettings) {
    const s = savedSettings as Record<string, unknown>;
    await q(
      `update ai_settings set app_skip_primary_until = $1, interviews_skip_primary_until = $2, app_alert_at = $3, app_alert_kind = $4,
              interviews_alert_at = $5, interviews_alert_kind = $6, updated_at = $7 where id = 'app'`,
      [s.app_skip_primary_until, s.interviews_skip_primary_until, s.app_alert_at, s.app_alert_kind, s.interviews_alert_at, s.interviews_alert_kind, s.updated_at],
    );
  }
  if (activeAdmins.length) await q(`update "user" set status = 'active' where id = any($1)`, [activeAdmins]);
  await q(`delete from ai_usage_log where model = $1 or (created_at >= $2 and user_id = any($3))`, [MARK_MODEL, startedAt, [admin.id, tuser.id]]);
  clearAiKeyCache();
  await pool.end();
}

console.log(failures ? `\n${failures} check(s) failed.` : "\nAll central AI checks passed.");
process.exit(failures ? 1 : 0);
