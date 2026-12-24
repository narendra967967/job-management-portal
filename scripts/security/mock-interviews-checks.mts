// Mock interviews safety checks (roadmap R1.7). Runs on the local database,
// with the HTTP checks against a running app (the dev server is fine):
//
//   APP_URL=http://localhost:3000 \
//     node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs \
//       --import tsx scripts/security/mock-interviews-checks.mts
//
// ACTION_MANIFEST defaults to the dev server's .next/server/server-reference-manifest.json;
// point it at a production build's copy to run against that instead. Needs the
// LOCAL_TEST_* accounts (ui-test, ui-admin).
//
// It never reaches OpenAI or Razorpay. If LOCAL_TEST_EMAIL is a real address it
// gets one receipt and the interview emails (owner's choice, December 12, 2026);
// a .test address is never mailed. In this process, outbound
// fetch is replaced by a stand-in (AI replies, Razorpay orders) and SMTP by a
// recorder, so the module key is only ever handed to the stand-in. The HTTP
// checks only make requests that must be refused before any of that happens.
//
// What it changes, all read first and put back exactly at the end: Module
// settings (Open / Coming soon, prices), the Razorpay gateway row (fake keys we
// know the secrets of), the Free plan's allowance, and ui-test's plan. It
// deletes the bookings, payment orders, emails logged and the temporary plan it
// creates. Payment orders can't normally be deleted (a database guard), so
// cleanup uses session_replication_role = replica, which needs the local
// superuser. Prints PASS/FAIL; exits 1 on any FAIL.

import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";
import pg from "pg";
import { decryptSecret, encryptSecret } from "../../lib/crypto.ts";
import { bookAiInterview, material, parseForm } from "../../lib/mock-interviews/booking.ts";
import { getModuleSettings, settingsSnapshot } from "../../lib/mock-interviews/config.ts";
import { getAllowance, getBookingSetup, getBriefing, getReport, getSession, leadPracticeFor, listBookings, listInterviews } from "../../lib/mock-interviews/data.ts";
import { leadReadiness } from "../../lib/lead-practice.ts";
import { isAiFeature } from "../../lib/ai-usage-model.ts";
import { keywordTopics, parseTopics, suggestTopicsForLead } from "../../lib/mock-interviews/topic-suggest.ts";
import { closePracticeTasks, practiceDueDay, sendInterviewReminders } from "../../lib/lead-interview.ts";
import { guessIndustry } from "../../lib/mock-interviews/model.ts";
import { interviewAhead, isLeadStale, staleWarning, type JobLead } from "../../lib/types.ts";
import { NO_COMPANY, companyNote } from "../../lib/mock-interviews/prompts.ts";
import { endInterview, evaluateInterview, heartbeat, leaveInterview, startInterview, submitAnswer } from "../../lib/mock-interviews/engine.ts";
import { INDUSTRIES, METRICS, overallScore } from "../../lib/mock-interviews/model.ts";
import { evaluationSchema, materialBlock, NO_TOPICS, parseJsonObject, planFormat, toWriting } from "../../lib/mock-interviews/prompts.ts";
import { aiPaymentAvailable } from "../../lib/payments/ai-interview-orders.ts";
import { confirmPayment } from "../../lib/payments/orders.ts";
import { db as appDb } from "../../lib/db.ts";
import { paymentOrders } from "../../db/schema.ts";
import { eq } from "drizzle-orm";

const APP = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const MANIFEST = process.env.ACTION_MANIFEST ?? ".next/server/server-reference-manifest.json";
const USER = { email: process.env.LOCAL_TEST_EMAIL ?? "", password: process.env.LOCAL_TEST_PASSWORD ?? "" };
const ADMIN = { email: process.env.LOCAL_TEST_ADMIN_EMAIL ?? "", password: process.env.LOCAL_TEST_ADMIN_PASSWORD ?? "" };

const RUN = Math.random().toString(36).slice(2, 8);
const MARK = `SEC check ${RUN}`; // role on every booking this script makes
const OTHER_MARK = `SEC other ${RUN}`; // role on the other account's bookings
const LEAD_MARK = `lead-check-${RUN}`; // job id of the leads the L checks make
const KEY_SECRET = "sec-test-key-secret-not-real";
const WEBHOOK_SECRET = "sec-test-webhook-secret-not-real";
const DAY = 86_400_000;

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(4)} ${name}${detail ? `  (${detail})` : ""}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[];

/* ---------------- stand-ins: outbound fetch and email ---------------- */

const realFetch = globalThis.fetch;
const aiReplies: string[] = []; // queued AI reply texts; empty = a reply that isn't JSON
const aiCalls: { url: string; auth: string; body: string }[] = [];
// The job brief call (JD-first questions) gets its own canned answer, so the queued replies
// above still go to the plan, the turns and the report in the order the checks expect.
const briefCalls: string[] = [];
/** Run once during the next brief call, before it answers (JF-1: an edit while the brief is written). */
let duringBrief: (() => Promise<unknown>) | null = null;
const FAKE_BRIEF = {
  summary: "Runs weekly reporting for a retail chain's stores.",
  level: "Mid level: owns reports end to end.",
  situations: ["A store manager disputes Monday's sales figures an hour before the review."],
  tools: ["Excel", "Power BI"],
  requirements: [
    { need: "Weekly sales reporting", must: true, source: "own the weekly sales report", resume: "shown", note: "Builds the weekly report" },
    { need: "Power BI dashboards", must: true, source: "build dashboards in Power BI", resume: "missing", note: "Not on the resume" },
    { need: "Store team training", must: false, source: "train store staff on reports", resume: "partly", note: "Helped new hires" },
  ],
  fit_summary: "You bring solid weekly reporting. Prepare for Power BI questions.",
};
const voiceCalls: { url: string; auth: string; text: string; body: Record<string, unknown> }[] = [];
let voiceStatus = 200;
/** Murf and Gnani: the error they answer with (0 = they work), and how many requests they had at the same time. */
const voiceDown = { murf: 0, gnani: 0 };
const voiceNow = { murf: 0, gnani: 0 };
const voiceMost = { murf: 0, gnani: 0 };
const razorpayOrders: { amount: number }[] = [];
const strayCalls: string[] = [];

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  // A data: address is built in, never the network (the PDF library loads its layout engine this way).
  if (url.startsWith("data:")) return realFetch(input, init);
  const host = new URL(url).hostname;
  if (host === "localhost" || host === "127.0.0.1") return realFetch(input, init);
  const headers = new Headers(init?.headers);
  if (/api\.openai\.com|openrouter\.ai|api\.anthropic\.com/.test(host)) {
    if (String(init?.body ?? "").includes("You read a job description before a practice interview is planned")) {
      briefCalls.push(String(init?.body ?? ""));
      if (duringBrief) {
        const run = duringBrief;
        duringBrief = null;
        await run();
      }
      return Response.json({ choices: [{ message: { content: JSON.stringify(FAKE_BRIEF) } }], content: [{ text: JSON.stringify(FAKE_BRIEF) }], usage: { prompt_tokens: 1000, completion_tokens: 200, input_tokens: 1000, output_tokens: 200 } });
    }
    aiCalls.push({ url, auth: headers.get("authorization") ?? headers.get("x-api-key") ?? "", body: String(init?.body ?? "") });
    const text = aiReplies.shift() ?? "Sorry, I can't help with that.";
    return Response.json({
      choices: [{ message: { content: text } }],
      content: [{ text }],
      usage: { prompt_tokens: 1000, completion_tokens: 200, input_tokens: 1000, output_tokens: 200 },
    });
  }
  if (host === "in.api.murf.ai" || host === "api.vachana.ai") {
    const by = host === "in.api.murf.ai" ? "murf" : "gnani";
    const body = JSON.parse(String(init?.body ?? "{}")) as { text: string };
    voiceCalls.push({ url, body, auth: headers.get("api-key") ?? headers.get("x-api-key-id") ?? "", text: body.text });
    voiceNow[by]++;
    voiceMost[by] = Math.max(voiceMost[by], voiceNow[by]);
    await sleep(15);
    voiceNow[by]--;
    return voiceDown[by] ? new Response(null, { status: voiceDown[by] }) : new Response("sound", { headers: { "content-type": "audio/mpeg" } });
  }
  if (host === "api.sarvam.ai") {
    const body = JSON.parse(String(init?.body ?? "{}")) as { text: string };
    voiceCalls.push({ url, body, auth: headers.get("api-subscription-key") ?? "", text: body.text });
    return voiceStatus !== 200 ? new Response(null, { status: voiceStatus }) : url.endsWith("/stream") ? new Response("sound") : Response.json({ audios: [Buffer.from("sound").toString("base64")] });
  }
  if (host === "api.razorpay.com" && /\/orders$/.test(new URL(url).pathname)) {
    const body = JSON.parse(String(init?.body ?? "{}")) as { amount: number; currency: string };
    razorpayOrders.push({ amount: body.amount });
    return Response.json({ id: `order_SEC${RUN}${razorpayOrders.length}`, amount: body.amount, currency: body.currency, status: "created" });
  }
  strayCalls.push(url);
  throw new Error(`blocked outbound call in checks: ${host}`);
}) as typeof fetch;

const sentMail: { to: string; subject: string }[] = [];
// In development, mail to .test addresses is logged instead of sent (lib/email.ts); count those too.
const realInfo = console.info;
console.info = (...args: unknown[]) => {
  const m = /^\[email\] dev: skipped "(.*)" to (.*)$/.exec(String(args[0] ?? ""));
  if (m) sentMail.push({ to: m[2], subject: m[1] });
  realInfo(...args);
};
(nodemailer as unknown as { createTransport: unknown }).createTransport = () => ({
  sendMail: async (m: { to: string; subject: string }) => {
    sentMail.push({ to: String(m.to), subject: String(m.subject) });
    return { messageId: `<sec-${RUN}@local>`, accepted: [m.to], rejected: [] };
  },
  verify: async () => true,
  close: () => {},
});

/* ---------------- HTTP helpers ---------------- */

async function signIn(kind: "user" | "admin", who: { email: string; password: string }, ip: string): Promise<string> {
  if (kind === "admin") {
    const { adminSignIn } = await import("./admin-sign-in.mts");
    return adminSignIn({ app: APP, ...who, query: (s, p) => pool.query(s, p), fetchFn: realFetch, headers: { "x-real-ip": ip } });
  }
  const res = await realFetch(`${APP}/api/${kind === "admin" ? "admin-auth" : "auth"}/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: APP, "x-real-ip": ip },
    body: JSON.stringify(who),
  });
  if (!res.ok) throw new Error(`${kind} sign-in failed: ${res.status}`);
  return res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}

/** Server Action ids and a page each one is served from. */
function loadActions(): Map<string, { id: string; page: string }> {
  const out = new Map<string, { id: string; page: string }>();
  const m = JSON.parse(readFileSync(MANIFEST, "utf8")) as {
    node: Record<string, { workers: Record<string, unknown>; exportedName?: string }>;
  };
  for (const [id, entry] of Object.entries(m.node)) {
    const name = entry.exportedName;
    if (!name || out.has(name)) continue;
    const worker = Object.keys(entry.workers).find((w) => w.startsWith("app/") && !w.includes("[")) ?? Object.keys(entry.workers)[0] ?? "";
    const page =
      (
        "/" +
        worker
          .replace(/^app\//, "")
          .replace(/\/page$/, "")
          .split("/")
          .filter((s) => !/^\(.*\)$/.test(s))
          .join("/")
      ).replace(/\/$/, "") || "/";
    out.set(name, { id, page });
  }
  return out;
}
let ACTIONS = loadActions();

interface ActionResult {
  status: number;
  body: string;
  value: unknown;
}

async function post(name: string, body: BodyInit, cookie: string, contentType?: string): Promise<ActionResult> {
  const a = ACTIONS.get(name);
  if (!a) throw new Error(`action ${name} not in manifest`);
  const res = await realFetch(`${APP}${a.page}`, {
    method: "POST",
    redirect: "manual",
    headers: { "next-action": a.id, accept: "text/x-component", origin: APP, cookie, ...(contentType ? { "content-type": contentType } : {}) },
    body,
  });
  const text = await res.text();
  let value: unknown = undefined;
  const row = text.split("\n").find((l) => /^1:/.test(l));
  if (row) {
    try {
      value = JSON.parse(row.slice(2));
    } catch {
      value = row.slice(2);
    }
  }
  return { status: res.status, body: text, value };
}
const action = (name: string, args: unknown[], cookie: string) => post(name, JSON.stringify(args), cookie, "text/plain;charset=UTF-8");

/** An action whose last argument is the booking FormData (encoded as React sends it). */
function formAction(name: string, leading: unknown[], s: Record<string, unknown>, cookie: string) {
  const body = new FormData();
  body.set("_1_setup", JSON.stringify(s));
  body.set("0", JSON.stringify([...leading, "$K1"]));
  return post(name, body, cookie);
}

const val = (r: ActionResult) => (r.value === undefined ? "" : JSON.stringify(r.value));
/** Refused: no normal return value that says ok. */
const refused = (r: ActionResult) => !val(r).includes('"ok":true') && r.value !== true;

async function page(p: string, cookie = "") {
  const res = await realFetch(`${APP}${p}`, { redirect: "manual", headers: { cookie } });
  return { status: res.status, location: res.headers.get("location") ?? "", html: await res.text() };
}

/* ---------------- booking input ---------------- */

const RESUME =
  "Project manager with seven years of experience running delivery for software teams of eight to twenty people. " +
  "Led the move of a billing platform to a new provider over five months, finishing two weeks early. Ran weekly " +
  "planning, kept a single risk log, and reported status to directors. Certified scrum master. Comfortable with Jira, " +
  "Confluence, SQL basics and spreadsheets for budget tracking.";

let CATEGORY = "";
const setup = (over: Record<string, unknown> = {}) => ({
  role: MARK,
  industry: INDUSTRIES[0],
  category: CATEGORY,
  difficulty: "Easy",
  durationMin: 15,
  topics: ["Planning"],
  leadId: null,
  resumeMode: "paste",
  resumeId: null,
  resumeText: RESUME,
  jdMode: "general",
  jdLeadId: null,
  jdText: "",
  ...over,
});
const form = (s: Record<string, unknown>) => {
  const f = new FormData();
  f.set("setup", JSON.stringify(s));
  return f;
};

/* ---------------- snapshots ---------------- */

type Row = Record<string, unknown>;
const colTypes = new Map<string, Map<string, string>>();
async function typesOf(table: string) {
  if (!colTypes.has(table)) {
    const rows = await q<{ column_name: string; data_type: string }>(
      "select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = $1",
      [table],
    );
    colTypes.set(table, new Map(rows.map((r) => [r.column_name, r.data_type])));
  }
  return colTypes.get(table)!;
}
/** Put a row back exactly as it was read (every column but the key). */
async function restoreRow(table: string, key: string, row: Row) {
  const types = await typesOf(table);
  const cols = Object.keys(row).filter((c) => c !== key);
  const values = cols.map((c) => (types.get(c) === "jsonb" || types.get(c) === "json") && row[c] !== null ? JSON.stringify(row[c]) : row[c]);
  await q(`update "${table}" set ${cols.map((c, i) => `"${c}" = $${i + 1}`).join(", ")} where "${key}" = $${cols.length + 1}`, [...values, row[key]]);
}

/* ---------------- static checks ---------------- */

const AUTH_CALLS = ["requireAdmin(", "getCurrentUserId(", "getSessionUser(", "getSessionUserId(", "enabledUser(", "getEnabledUserId("];
function unguardedActions(file: string): { total: number; unguarded: string[] } {
  const src = readFileSync(file, "utf8");
  const fns = [...src.matchAll(/^(export )?async function (\w+)/gm)].map((m, i, all) => ({
    exported: !!m[1],
    name: m[2],
    body: src.slice(m.index!, i + 1 < all.length ? all[i + 1].index : src.length),
  }));
  const guards = new Set(fns.filter((fn) => AUTH_CALLS.some((c) => fn.body.includes(c))).map((fn) => fn.name));
  const exported = fns.filter((f) => f.exported);
  const unguarded = exported.filter((fn) => !AUTH_CALLS.some((c) => fn.body.includes(c)) && ![...guards].some((g) => g !== fn.name && fn.body.includes(`${g}(`)));
  return { total: exported.length, unguarded: unguarded.map((f) => f.name) };
}

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/* ---------------- main ---------------- */

async function main() {
  const startedAt = new Date();
  const [cfg] = await q("select * from mock_interview_config where id = 'app'");
  const [gw] = await q("select * from payment_gateways where id = 'razorpay'");
  const [u] = await q<{ id: string; email: string } & Row>(`select * from "user" where email = $1`, [USER.email]);
  // A throwaway second account, made and removed by this run. It used to be the oldest
  // non-admin account (locally the owner's own), whose AI usage rows the clean-up deleted.
  const [other] = await q<{ id: string }>(
    `insert into "user" (id, name, email, email_verified, role, status, created_at, updated_at) values ($1, 'Sec Other', $2, true, 'user', 'active', now(), now()) returning id`,
    [`sec-other-${RUN}`, `sec-other-${RUN}@jobtiva.test`],
  );
  const [freePlan] = await q<{ id: string } & Row>("select * from plans where is_free limit 1");
  if (!cfg || !gw || !u || !other || !freePlan) throw new Error("missing module settings / gateway / test users / Free plan");
  const settings = await getModuleSettings();
  CATEGORY = settings.categories[0];

  // Module settings → Prompts → Compare: admin-only, fictional samples, same requests as a real interview.
  {
    const P = await import("../../lib/mock-interviews/prompts.ts");
    const { COMPARE_SAMPLES } = await import("../../lib/mock-interviews/compare-samples.ts");
    const actionFile = "actions/admin-interview-prompt-compare.ts";
    const action = readFileSync(actionFile, "utf8");
    const engine = readFileSync("lib/mock-interviews/engine.ts", "utf8");
    const g = unguardedActions(actionFile);
    check("Q1", "interview prompt Compare is admin-only", g.total === 1 && g.unguarded.length === 0, g.unguarded.join(", "));
    const v = { role: "Analyst", industry: "Banking and finance", category: "HR interview", difficulty: "Easy", question_count: 3, topics: P.NO_TOPICS, resume: "R", job_description: "J", career_profile: "", company: "Acme" };
    const plan = [{ no: 1, question: "Q one" }];
    // The interviewer gets the prompt, the company, the resume, the job and the plan, then the fixed rules last.
    const turnText = P.turnSystem("Ask {{role}}", v, plan);
    const turnParts = [P.fillPrompt("Ask {{role}}", v), P.companyNote("Acme"), "Resume:\nR", "Job description:\nJ", "1. Q one", P.turnRules()];
    const sameStrings =
      P.planSystem("Plan {{role}}", v, 3, []) === `${P.fillPrompt("Plan {{role}}", v)}\n\n${P.planFormat(v, 3, [])}` &&
      turnParts.every((t, n) => turnText.indexOf(t) > (n ? turnText.indexOf(turnParts[n - 1]) : -1)) &&
      P.evaluationUser(v, "T") === `${P.materialBlock(v)}\n\nTranscript:\n\nT`;
    const shared = ["planSystem(", "turnSystem(", "evaluationSystem(", "evaluationUser(", "INTERVIEW_CALLS."].every((n) => engine.includes(n) && action.includes(n));
    check("Q2", "Compare builds each request exactly like a real interview", sameStrings && shared && !engine.includes("fillPrompt("));
    check("Q3", "Compare saves nothing and never reads a real interview", !/\.insert\(|\.update\(|\.delete\(|aiInterviews|aiInterviewMessages|addUsage|from "@\/lib\/db"/.test(action));
    const wellFormed = COMPARE_SAMPLES.every(
      (s) =>
        s.messages[0]?.sender === "ai" &&
        s.messages.at(-1)?.sender === "candidate" &&
        s.messages.every((m) => (m.questionNo ?? 0) <= s.plan.length) &&
        s.messages.filter((m) => m.sender === "candidate").length >= 3 &&
        s.messages.every((m, n) => n === 0 || m.sender !== s.messages[n - 1].sender),
    );
    check("Q4", "sample interviews alternate turns and only use their own planned questions", wellFormed, `${COMPARE_SAMPLES.length} samples`);
  }
  const tempPlanIds: string[] = [];
  // Invoices (docs/invoices/spec.md): every paid order gets an invoice and a
  // number from its series, and paying needs billing details. Keep the
  // counters to put back, and give ui-test made-up billing details if it has none.
  const countersBefore = await q("select series, last_seq, updated_at from invoice_counters");
  const [billingBefore] = await q("select user_id from billing_profiles where user_id = $1", [u.id]);
  if (!billingBefore) {
    await q(
      `insert into billing_profiles (user_id, full_name, mobile, address_line, city, state_code, pin)
       values ($1, 'Check Buyer', '9876543210', '1 Check Lane', 'Pune', '27', '411045')`,
      [u.id],
    );
  }

  // Package credits the account already has would cover the bookings these checks
  // expect to be refused or paid for, so they're set aside and given back at the end.
  const ownCredits = (await q<{ id: string }>("update interview_credits set used_at = now() where user_id = $1 and used_at is null returning id", [u.id])).map((r) => r.id);

  try {
    await q("update mock_interview_config set ai_state = 'open' where id = 'app'");
    // Payment off unless a check turns it on: the allowance checks must never reach checkout.
    await q("update payment_gateways set enabled = false where id = 'razorpay'");

    // Sign in, and open each page once so a dev server compiles it and lists its actions.
    const userCookie = await signIn("user", USER, "10.9.1.1");
    const adminCookie = await signIn("admin", ADMIN, "10.9.1.2");
    const warmId = "00000000-0000-4000-8000-000000000002";
    for (const p of [
      "/mock-interviews",
      "/mock-interviews/ai",
      "/mock-interviews/ai/new",
      `/mock-interviews/ai/prepare/${warmId}`,
      `/mock-interviews/ai/session/${warmId}`,
      "/mock-interviews/history",
      `/leads/${warmId}`, // a lead's practice panel
    ])
      await page(p, userCookie);
    const adminWarm: string[] = [];
    for (const p of ["/jmp-admin/mock-interviews/ai", "/jmp-admin/mock-interviews/settings", "/jmp-admin/other-answers"]) {
      const r = await page(p, adminCookie);
      adminWarm.push(`${p} ${r.status}${r.location ? ` → ${r.location}` : ""}`);
    }
    const NEEDED = [
      "bookAiInterviewAction",
      "updateAiBookingAction",
      "startInterviewAction",
      "interviewHeartbeatAction",
      "answerInterviewAction",
      "endInterviewAction",
      "emailMyInvoicesAction",
      "saveModuleSettingsAction",
      "saveVoiceKeyAction",
      "removeVoiceKeyAction",
      "saveAiAreaAction",
      "testAiAreaKeyAction",
      "creditAiInterviewAction",
      "listOtherAnswersAction",
      "markOtherAnswersAction",
      "suggestTopicsAction",
      "setLeadStatusAction",
      "setInterviewDateAction",
      "setLeadResumeAction",
    ];
    // A dev server writes the manifest as it compiles, so give it a moment.
    for (let i = 0; i < 15; i++) {
      ACTIONS = loadActions();
      if (NEEDED.every((n) => ACTIONS.has(n))) break;
      await sleep(2000);
    }
    const missing = NEEDED.filter((n) => !ACTIONS.has(n));
    if (missing.length) throw new Error(`actions not in the manifest: ${missing.join(", ")} (admin pages: ${adminWarm.join("; ")})`);

    /* ---- A: signed out, and the wrong kind of account ---- */
    for (const f of ["actions/mock-interviews.ts", "actions/admin-mock-interviews.ts", "actions/admin-other-answers.ts"]) {
      const a = unguardedActions(f);
      check("A1", `every action in ${f} checks the session (static scan)`, a.unguarded.length === 0, `${a.total} actions; unguarded: ${a.unguarded.join(", ") || "none"}`);
    }
    check("A2", "action manifest loaded", ACTIONS.has("bookAiInterviewAction") && ACTIONS.has("saveModuleSettingsAction"), `${ACTIONS.size} actions`);

    const fakeId = "00000000-0000-4000-8000-000000000001";
    const candidatePages = [
      "/mock-interviews",
      "/mock-interviews/ai",
      "/mock-interviews/ai/new",
      `/mock-interviews/ai/prepare/${fakeId}`,
      `/mock-interviews/ai/session/${fakeId}`,
      "/mock-interviews/history",
      "/mock-interviews/performance",
      `/mock-interviews/report/${fakeId}`,
    ];
    {
      const bad: string[] = [];
      for (const p of candidatePages) {
        const r = await page(p);
        if (r.status < 300 || r.status >= 400) bad.push(`${p} ${r.status}`);
      }
      check("A3", "signed out → every Mock interviews page redirects", bad.length === 0, bad.join(", ") || `${candidatePages.length} pages`);
    }
    {
      const bad: string[] = [];
      for (const p of ["/jmp-admin/mock-interviews/ai", "/jmp-admin/mock-interviews/settings?section=ai"]) {
        const r = await page(p);
        if (r.status === 200 && /Test connection|ai_key/.test(r.html)) bad.push(`${p} ${r.status}`);
      }
      check("A4", "signed out → admin Mock interviews pages don't render", bad.length === 0, bad.join(", ") || "redirected");
    }
    {
      const names = [
        "startInterviewAction",
        "interviewHeartbeatAction",
        "answerInterviewAction",
        "endInterviewAction",
        "emailMyInvoicesAction",
        "saveModuleSettingsAction",
        "saveAiAreaAction",
        "testAiAreaKeyAction",
        "creditAiInterviewAction",
      ];
      const leaked: string[] = [];
      for (const n of names) {
        const r = await action(n, [fakeId, "hello"], "");
        if (!refused(r) || /"events"|ai_key|"model"/.test(r.body)) leaked.push(`${n} ${r.status} ${val(r).slice(0, 60)}`);
      }
      const b = await formAction("bookAiInterviewAction", [], setup(), "");
      if (!refused(b)) leaked.push(`bookAiInterviewAction ${val(b).slice(0, 60)}`);
      const [{ n }] = await q<{ n: number }>("select count(*)::int n from ai_interviews where role = $1", [MARK]);
      check("A5", "signed out → every Mock interviews action is refused", leaked.length === 0 && n === 0, leaked.join("; ") || `${names.length + 1} actions, no booking made`);
    }
    {
      const a = await realFetch(`${APP}/api/cron/mock-interviews`, { method: "POST" });
      const b = await realFetch(`${APP}/api/cron/mock-interviews`, { method: "POST", headers: { authorization: "Bearer not-the-secret" } });
      const c = await realFetch(`${APP}/api/cron/mock-interviews`, { method: "GET" });
      check("A6", "interviews cron refuses a missing or wrong secret", a.status === 401 && b.status === 401 && c.status !== 200, `${a.status} / ${b.status} / GET ${c.status}`);
    }

    {
      // Signed in, the call gets past the session check to the input check (sends nothing).
      const r = await action("emailMyInvoicesAction", [[]], userCookie);
      check("H1", "signed in, the action call works (sanity)", val(r).includes("Pick between"), `${r.status} ${val(r).slice(0, 60)}`);
    }
    {
      const before = (await q<{ updated_at: Date }>("select updated_at from mock_interview_config where id = 'app'"))[0].updated_at.getTime();
      const leaked: string[] = [];
      const s = await action("saveModuleSettingsAction", [{ section: "availability", aiState: "coming_soon", humanState: "coming_soon" }], userCookie);
      if (!refused(s)) leaked.push(`save ${val(s).slice(0, 60)}`);
      for (const n of ["testAiAreaKeyAction", "saveAiAreaAction", "creditAiInterviewAction"]) {
        const arg =
          n === "creditAiInterviewAction"
            ? { id: fakeId, note: "a long enough reason" }
            : n === "testAiAreaKeyAction"
              ? { area: "interviews", slot: "primary" }
              : n === "saveAiAreaAction"
                ? { area: "interviews", primary: { provider: "openai", key: "" }, backup: { provider: "openai", key: "" }, models: { primary: "", backup: "" } }
                : fakeId;
        const r = await action(n, [arg], userCookie);
        if (!refused(r) || /"events"|"model"/.test(r.body)) leaked.push(`${n} ${val(r).slice(0, 60)}`);
      }
      const after = (await q<{ updated_at: Date; ai_state: string }>("select updated_at, ai_state from mock_interview_config where id = 'app'"))[0];
      const adminPage = await page("/jmp-admin/mock-interviews/settings?section=ai", userCookie);
      const pageOk = !(adminPage.status === 200 && /Test connection/.test(adminPage.html));
      check(
        "A7",
        "a candidate account can't use the admin actions or pages",
        leaked.length === 0 && after.updated_at.getTime() === before && after.ai_state === "open" && pageOk,
        leaked.join("; ") || `settings unchanged; admin page ${adminPage.status}`,
      );
    }

    /* ---- B: one user can't reach another's interviews ---- */
    const snap = settingsSnapshot(settings, "Easy");
    const insertInterview = async (userId: string, role: string, status: string, extra: Row = {}) => {
      const cols = { user_id: userId, role, industry: INDUSTRIES[0], category: CATEGORY, difficulty: "Easy", duration_min: 15, topics: ["Planning"], resume_source: "paste", resume_label: "Pasted resume", resume_text: RESUME, job_description_source: "none", coverage: "plan", status, valid_until: new Date(Date.now() + 30 * DAY), settings: JSON.stringify(snap), ...extra };
      const keys = Object.keys(cols);
      const [r] = await q<{ id: string }>(`insert into ai_interviews (${keys.map((k) => `"${k}"`).join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")}) returning id`, Object.values(cols));
      return r.id;
    };
    const otherReady = await insertInterview(other.id, OTHER_MARK, "ready");
    const otherLive = await insertInterview(other.id, OTHER_MARK, "in_progress", { started_at: new Date(Date.now() - 60_000), last_active_at: new Date() });
    const rowOf = async (id: string) => (await q<Row>("select status, started_at, active_seconds, role from ai_interviews where id = $1", [id]))[0];
    const msgCount = async (id: string) => (await q<{ n: number }>("select count(*)::int n from ai_interview_messages where interview_id = $1", [id]))[0].n;
    const liveBefore = await rowOf(otherLive);
    {
      const results = [
        await action("startInterviewAction", [otherReady], userCookie),
        await action("interviewHeartbeatAction", [otherLive], userCookie),
        await action("answerInterviewAction", [otherLive, "My answer"], userCookie),
        await action("endInterviewAction", [otherLive], userCookie),
        await formAction("updateAiBookingAction", [otherReady], setup({ role: "Taken over" }), userCookie),
        await action("emailMyInvoicesAction", [[otherReady]], userCookie),
      ];
      const ready = await rowOf(otherReady);
      const live = await rowOf(otherLive);
      const untouched =
        ready.status === "ready" && ready.started_at === null && ready.role === OTHER_MARK && live.status === "in_progress" && live.active_seconds === liveBefore.active_seconds && (await msgCount(otherLive)) === 0;
      check(
        "B1",
        "another user's interview can't be started, answered, ended, edited or receipted",
        results.every(refused) && val(results[4]).includes("can't be changed") && untouched && aiCalls.length === 0 && sentMail.length === 0,
        results.map((r) => val(r).slice(0, 40)).join(" | "),
      );
    }
    {
      const leaks: string[] = [];
      for (const p of [`/mock-interviews/ai/prepare/${otherReady}`, `/mock-interviews/ai/session/${otherLive}`, `/mock-interviews/report/${otherReady}`, "/mock-interviews/ai", "/mock-interviews/history"]) {
        const r = await page(p, userCookie);
        if (r.html.includes(OTHER_MARK)) leaks.push(p);
      }
      check("B2", "another user's interviews don't show on any page", leaks.length === 0, leaks.join(", ") || "5 pages");
    }
    {
      const [mine] = await q<{ id: string }>(
        "select e.ai_interview_id id from interview_evaluations e where e.user_id = $1 and e.source = 'ai' and e.status = 'submitted' limit 1",
        [u.id],
      );
      const direct = [
        (await getBriefing(u.id, otherReady)) === null,
        (await getBookingSetup(u.id, otherReady)) === null,
        (await getSession(u.id, otherLive)) === null,
        (await getReport(u.id, otherReady)) === null,
        !(await listBookings(u.id)).some((b) => b.id === otherReady || b.id === otherLive),
        !(await listInterviews(u.id)).some((b) => b.id === otherLive),
        (await heartbeat(u.id, otherLive)) === null,
        !(await startInterview(u.id, otherReady)).ok,
        !(await submitAnswer(u.id, otherLive, "x")).ok,
        !(await endInterview(u.id, otherLive)).ok,
        ...(mine ? [(await getReport(other.id, mine.id)) === null, (await getReport(u.id, mine.id)) !== null] : []),
      ];
      check("B3", "the data layer scopes every read and change to the owner", direct.every(Boolean) && aiCalls.length === 0, `${direct.filter(Boolean).length}/${direct.length}${mine ? "" : " (no report of ui-test's to try)"}`);
    }

    /* ---- C: the allowance can't be bypassed or spent twice ---- */
    const [tempPlan] = await q<{ id: string; name: string }>(
      "insert into plans (name, code, is_free, status, show_on_pricing, ai_interviews_included) values ($1, $2, false, 'inactive', false, 1) returning id, name",
      [`SEC plan ${RUN}`, `sec-${RUN}`],
    );
    tempPlanIds.push(tempPlan.id);
    const periodEnd = new Date(Date.now() + 20 * DAY);
    await q(`update "user" set plan_id = $1, plan_expires_at = $2 where id = $3`, [tempPlan.id, periodEnd, u.id]);
    const planRows = async () =>
      (await q<{ n: number }>("select count(*)::int n from ai_interviews where user_id = $1 and coverage = 'plan' and role = $2", [u.id, MARK]))[0].n;
    {
      const results = await Promise.all([1, 2, 3].map(() => bookAiInterview(u.id, form(setup()))));
      const wins = results.filter((r) => r.ok).length;
      check("C1", "three bookings at once with one interview left → exactly one is covered", wins === 1 && (await planRows()) === 1, results.map((r) => (r.ok ? "booked" : r.error)).join(" | "));
    }
    const [ownReady] = await q<{ id: string }>("select id from ai_interviews where user_id = $1 and role = $2 and status = 'ready'", [u.id, MARK]);
    {
      const r = await formAction("bookAiInterviewAction", [], { ...setup(), coverage: "plan", status: "ready", pricePaise: 0, priceFullPaise: 0, allowancePeriodEnds: null }, userCookie);
      const [{ n }] = await q<{ n: number }>("select count(*)::int n from ai_interviews where user_id = $1 and role = $2", [u.id, MARK]);
      check("C2", "with the allowance spent, extra fields in the request can't make a booking free", refused(r) && val(r).includes("Online payment isn't available") && n === 1 && (await planRows()) === 1, val(r).slice(0, 90));
    }
    {
      const r = await formAction("updateAiBookingAction", [ownReady.id], setup({ durationMin: 60, difficulty: "Hard" }), userCookie);
      const [row] = await q<{ duration_min: number; difficulty: string }>("select duration_min, difficulty from ai_interviews where id = $1", [ownReady.id]);
      check("C3", "a covered booking's length and difficulty can't be raised afterwards", refused(r) && val(r).includes("stay as booked") && row.duration_min === 15 && row.difficulty === "Easy", val(r).slice(0, 90));
    }
    {
      await q(`update "user" set plan_expires_at = now() - interval '1 day' where id = $1`, [u.id]);
      const r = await bookAiInterview(u.id, form(setup()));
      const [{ n }] = await q<{ n: number }>("select count(*)::int n from ai_interviews where user_id = $1 and role = $2 and coverage = 'plan'", [u.id, MARK]);
      check("C4", "an expired plan's allowance can't be used", !r.ok && n === 1, r.ok ? "booked" : r.error);
    }
    {
      const nextEnd = new Date(periodEnd.getTime() + 30 * DAY);
      await q(`update "user" set plan_expires_at = $1 where id = $2`, [nextEnd, u.id]);
      // Topics are optional: this one is booked with none, and with Other as the industry.
      const r = await bookAiInterview(u.id, form(setup({ topics: [], industry: "Other", industryOther: `  SEC   Industry ${RUN} ` })));
      const [noTopics] = r.ok ? await q<{ topics: string[] }>("select topics from ai_interviews where id = $1", [r.id]) : [];
      check("C5", "a renewed period gets its own allowance, booked with no topics (sanity)", r.ok && (await planRows()) === 2 && noTopics?.topics.length === 0, r.ok ? "booked" : r.error);
    }
    {
      // Monthly and yearly terms have their own counts (owner, November 25, 2026).
      await q("update plans set ai_interviews_included = 1, ai_interviews_included_yearly = 4 where id = $1", [tempPlan.id]);
      const yearEnd = new Date(periodEnd.getTime() + 400 * DAY);
      await q(`update "user" set plan_expires_at = $1, plan_period = 'yearly' where id = $2`, [yearEnd, u.id]);
      const yearly = await getAllowance(u.id);
      const booked = await Promise.all([1, 2].map(() => bookAiInterview(u.id, form(setup()))));
      const afterYearly = await getAllowance(u.id);
      await q(`update "user" set plan_period = 'monthly' where id = $1`, [u.id]);
      const monthly = await getAllowance(u.id);
      await q(`update "user" set plan_period = null where id = $1`, [u.id]);
      const unknown = await getAllowance(u.id);
      check(
        "C8",
        "a yearly term gets the yearly count, a monthly term (or one with no period saved) the monthly count",
        yearly.kind === "plan" && yearly.included === 4 && yearly.period === "yearly" && booked.every((r) => r.ok) &&
          afterYearly.kind === "plan" && afterYearly.used === 2 &&
          monthly.kind === "plan" && monthly.included === 1 && unknown.kind === "plan" && unknown.included === 1,
        `yearly ${yearly.kind === "plan" ? yearly.included : "-"}, monthly ${monthly.kind === "plan" ? monthly.included : "-"}`,
      );
    }
    {
      const [{ used }] = await q<{ used: number }>("select count(*)::int used from ai_interviews where user_id = $1 and coverage = 'free'", [u.id]);
      await q("update plans set ai_interviews_included = $1 where id = $2", [used + 1, freePlan.id]);
      await q(`update "user" set plan_id = $1, plan_expires_at = null where id = $2`, [freePlan.id, u.id]);
      const results = await Promise.all([1, 2].map(() => bookAiInterview(u.id, form(setup()))));
      const [{ now }] = await q<{ now: number }>("select count(*)::int now from ai_interviews where user_id = $1 and coverage = 'free'", [u.id]);
      check("C6", "the Free plan's interview can only be taken once, even with two at once", results.filter((r) => r.ok).length === 1 && now === used + 1, results.map((r) => (r.ok ? "booked" : r.error)).join(" | "));
      await q(`update "user" set plan_expires_at = now() + interval '400 days' where id = $1`, [u.id]);
      const again = await bookAiInterview(u.id, form(setup()));
      check("C7", "and it doesn't come back when the account's dates change", !again.ok, again.ok ? "booked" : again.error);
      await restoreRow("plans", "id", freePlan);
    }

    /* ---- D: paid bookings charge the right price, once ---- */
    await q(
      `update payment_gateways set enabled = true, mode = 'test', key_id = 'rzp_test_SecCheckFake01',
         key_secret_ciphertext = $1, webhook_secret_ciphertext = $2 where id = 'razorpay'`,
      [encryptSecret(KEY_SECRET), encryptSecret(WEBHOOK_SECRET)],
    );
    await q(`update "user" set plan_id = $1, plan_expires_at = now() - interval '1 day' where id = $2`, [tempPlan.id, u.id]);
    const pricing = {
      Easy: { ratePerMinutePaise: 300, discountOn: false, discountPercent: 40 },
      Medium: { ratePerMinutePaise: 450, discountOn: true, discountPercent: 25 },
      Hard: { ratePerMinutePaise: 500, discountOn: true, discountPercent: 10 },
    };
    await q("update mock_interview_config set pricing = $1 where id = 'app'", [JSON.stringify(pricing)]);
    const [{ recent }] = await q<{ recent: number }>("select count(*)::int recent from payment_orders where user_id = $1 and created_at > now() - interval '1 hour'", [u.id]);
    if (!(await aiPaymentAvailable())) {
      check("D0", "online payment is available for the price checks", false, "Billing isn't complete locally, so paid bookings can't be tried");
    } else if (recent > 6) {
      check("D0", "room under the 10 orders an hour limit for the price checks", false, `${recent} orders in the last hour; run again later`);
    } else {
      const orderOf = async (bookingId: string) => (await appDb.select().from(paymentOrders).where(eq(paymentOrders.aiInterviewId, bookingId)))[0];
      const priceOf = async (id: string) =>
        (await q<{ price_full_paise: number; price_paise: number; discount_percent: number; status: string; coverage: string }>("select price_full_paise, price_paise, discount_percent, status, coverage from ai_interviews where id = $1", [id]))[0];

      // Easy, 30 min: discount set but switched off → full price.
      const easy = await bookAiInterview(u.id, form(setup({ difficulty: "Easy", durationMin: 30 })));
      const easyRow = easy.ok ? await priceOf(easy.id) : null;
      const easyOrder = easy.ok ? await orderOf(easy.id) : null;
      check(
        "D1",
        "Easy 30 min at ₹3/min with its discount off → ₹90, no discount",
        !!easyRow && easyRow.price_full_paise === 9000 && easyRow.price_paise === 9000 && easyRow.discount_percent === 0 && easyRow.status === "pending_payment" && easyOrder?.totalAmount === 9000 && razorpayOrders.at(-1)?.amount === 9000,
        easy.ok ? `booking ${easyRow?.price_paise}, order ${easyOrder?.totalAmount}, gateway ${razorpayOrders.at(-1)?.amount}` : easy.error,
      );

      // Medium, 45 min, 25% on: 20250 → 15187.5 → rounded to the rupee, ₹152.
      const med = await bookAiInterview(u.id, form({ ...setup({ difficulty: "Medium", durationMin: 45 }), pricePaise: 100, coverage: "free", discountPercent: 100 }));
      const medRow = med.ok ? await priceOf(med.id) : null;
      const medOrder = med.ok ? await orderOf(med.id) : null;
      check(
        "D2",
        "Medium 45 min at ₹4.50/min with 25% off → ₹152, whatever the request says",
        !!medRow && medRow.price_full_paise === 20250 && medRow.price_paise === 15200 && medRow.discount_percent === 25 && medRow.coverage === "paid" && medOrder?.totalAmount === 15200,
        med.ok ? `booking ${medRow?.price_full_paise} → ${medRow?.price_paise} (${medRow?.discount_percent}%), order ${medOrder?.totalAmount}` : med.error,
      );

      if (easy.ok && easyOrder && med.ok && medOrder) {
        const creds = { keyId: "rzp_test_SecCheckFake01", keySecret: KEY_SECRET };
        const pay = (o: typeof easyOrder, over: Partial<{ amount: number; order_id: string }> = {}) => ({
          id: `pay_SEC${RUN}`,
          order_id: o.gatewayOrderId,
          amount: o.totalAmount,
          currency: o.currency,
          status: "captured" as const,
          method: "upi",
          error_description: null,
          ...over,
        });
        // D3/D4: wrong amount or wrong order changes nothing.
        const wrongAmount = await confirmPayment(medOrder, pay(medOrder, { amount: medOrder.totalAmount - 100 }), creds);
        const wrongOrder = await confirmPayment(medOrder, pay(medOrder, { order_id: easyOrder.gatewayOrderId ?? "" }), creds);
        const medAfter = await orderOf(med.id);
        check(
          "D3",
          "a payment for the wrong amount or another order is refused",
          !wrongAmount.ok && !wrongOrder.ok && medAfter.status !== "paid" && (await priceOf(med.id)).status === "pending_payment",
          `${!wrongAmount.ok ? wrongAmount.error : "accepted"} | ${!wrongOrder.ok ? wrongOrder.error : "accepted"}`,
        );

        // Handler and webhook confirming the same payment at once.
        const mailBefore = sentMail.length;
        const mailFrom = new Date();
        const both = await Promise.all([confirmPayment(easyOrder, pay(easyOrder), creds), confirmPayment(easyOrder, pay(easyOrder), creds)]);
        const third = await confirmPayment(easyOrder, pay(easyOrder), creds);
        await sleep(2500); // the receipt is sent in the background
        const firstTime = [...both, third].filter((r) => r.ok && !r.alreadyPaid).length;
        const o = await orderOf(easy.id);
        const b = await priceOf(easy.id);
        const [{ n }] = await q<{ n: number }>("select count(*)::int n from payment_orders where ai_interview_id = $1", [easy.id]);
        // A real test address gets the receipt through the live email service, which only the log shows.
        // The receipt goes out in the background after the invoice is made: wait for it, up to 20 seconds.
        let logged = 0;
        for (let waited = 0; waited < 20_000 && Math.max(sentMail.slice(mailBefore).length, logged) === 0; waited += 500) {
          [{ logged }] = await q<{ logged: number }>(
            "select count(*)::int logged from sent_email_log where lower(to_address) = lower($1) and sent_at >= $2 and status = 'sent' and subject like 'Payment received%'",
            [USER.email, mailFrom],
          );
          if (!logged && sentMail.slice(mailBefore).length === 0) await sleep(500);
        }
        const receipts = Math.max(sentMail.slice(mailBefore).length, logged);
        check(
          "D4",
          "confirming one payment three times (two at once) books it once, one order, one receipt",
          both.every((r) => r.ok) && third.ok && firstTime === 1 && o.status === "paid" && b.status === "ready" && n === 1 && receipts === 1,
          `first-time confirms ${firstTime}, order ${o.status}, booking ${b.status}, orders ${n}, receipts ${receipts}`,
        );
      } else {
        check("D3", "payment confirm checks", false, "the paid bookings above didn't start");
      }
    }
    await q("update payment_gateways set enabled = false where id = 'razorpay'");

    /* ---- E: reports always match the report format ---- */
    const good = {
      scores: { communication: 6, technical: 5, confidence: 7, problemSolving: 5, relevance: 6 },
      strengths: [{ headline: "Clear structure", detail: "You framed each answer around the situation and the result." }],
      improvements: [{ headline: "Give numbers", detail: "Say how much time or money the change saved." }],
      missed: [],
      betterAnswers: [],
      nextSteps: [{ headline: "Practice estimates", detail: "Work through two estimation questions out loud." }],
    };
    {
      const bad: [string, unknown][] = [
        ["score above 10", { ...good, scores: { ...good.scores, technical: 11 } }],
        ["score of 0", { ...good, scores: { ...good.scores, technical: 0 } }],
        ["fractional score", { ...good, scores: { ...good.scores, technical: 6.5 } }],
        ["score as text", { ...good, scores: { ...good.scores, technical: "7" } }],
        ["missing score", { ...good, scores: { communication: 6, technical: 5, confidence: 7, problemSolving: 5 } }],
        ["no strengths", { ...good, strengths: [] }],
        ["long headline", { ...good, strengths: [{ headline: "x".repeat(91), detail: "y" }] }],
        ["empty detail", { ...good, improvements: [{ headline: "Fine", detail: " " }] }],
        ["no next steps", { ...good, nextSteps: undefined }],
      ];
      const slipped = bad.filter(([, v]) => evaluationSchema.safeParse(v).success).map(([n]) => n);
      const fenced = (() => {
        try {
          return evaluationSchema.safeParse(parseJsonObject("Here you go:\n```json\n" + JSON.stringify(good) + "\n```")).success;
        } catch {
          return false;
        }
      })();
      const notJson = (() => {
        try {
          parseJsonObject("I can't score this interview.");
          return false;
        } catch {
          return true;
        }
      })();
      check("E1", "the report format rejects bad scores and missing parts", slipped.length === 0 && evaluationSchema.safeParse(good).success, slipped.join(", ") || `${bad.length} bad replies refused`);
      check("E2", "a reply wrapped in prose or a code fence still reads; one with no JSON doesn't", fenced && notJson);
      const many = { ...good, strengths: Array(9).fill(good.strengths[0]), missed: Array(12).fill({ question: "Q", headline: "Missed it", note: "N" }), betterAnswers: Array(12).fill({ question: "Q", answer: "A" }) };
      const w = toWriting(evaluationSchema.parse(many));
      check("E3", "a long reply is cut to what the report shows", w.strengths.length === 4 && w.missed.length === 8 && w.betterAnswers.length === 8);

      // E4: the real evaluation, with the AI stand-in.
      const evalId = await insertInterview(u.id, MARK, "completed", { started_at: new Date(Date.now() - 20 * 60_000), ended_at: new Date(), active_seconds: 900 });
      await q(
        `insert into ai_interview_messages (interview_id, seq, sender, kind, question_no, text) values
           ($1, 1, 'ai', 'question', 1, 'Tell me about a project you led.'),
           ($1, 2, 'candidate', 'answer', null, 'I led a billing migration over five months and we finished two weeks early.')`,
        [evalId],
      );
      const callsBefore = aiCalls.length;
      aiReplies.push("not json", JSON.stringify({ ...good, scores: { ...good.scores, technical: 12 } }), "{}");
      const failed = await evaluateInterview(evalId);
      const [none] = await q("select id from interview_evaluations where ai_interview_id = $1", [evalId]);
      check("E4", "three unusable AI replies → no report saved, left for the retry job", failed === false && !none && aiCalls.length - callsBefore === 3);
      aiReplies.push(JSON.stringify(many));
      const okEval = await evaluateInterview(evalId);
      const [e] = await q<Row>("select * from interview_evaluations where ai_interview_id = $1", [evalId]);
      const writing = e?.writing as { missed: unknown[] } | undefined;
      check("E5", "a usable reply → a report in the format, trimmed", okEval && !!e && e.status === "submitted" && writing?.missed.length === 8 && e.technical === 5);
      const keyUsed = aiCalls.slice(callsBefore).every((c) => c.auth.length > 10);
      check("E6", "the module key went only to the AI stand-in, never out", keyUsed && strayCalls.length === 0, strayCalls.join(", ") || `${aiCalls.length} AI calls, all stand-in`);
    }
    {
      const rows = await q<Row>("select * from interview_evaluations where source = 'ai' and status = 'submitted'");
      const bad: string[] = [];
      for (const r of rows) {
        const scores = Object.fromEntries(METRICS.map((m) => [m.key, Number(r[m.key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)])]));
        const w = r.writing as Record<string, { headline?: string }[]> | null;
        const okScores = Object.values(scores).every((s) => Number.isInteger(s) && s >= 1 && s <= 10);
        const okOverall = r.weights ? overallScore(scores as never, r.weights as never) === r.overall : true;
        const okWriting =
          !!w &&
          [["strengths", 1, 4], ["improvements", 1, 4], ["missed", 0, 8], ["betterAnswers", 0, 8], ["nextSteps", 1, 4]].every(
            ([k, lo, hi]) => Array.isArray(w[k as string]) && w[k as string].length >= (lo as number) && w[k as string].length <= (hi as number),
          );
        if (!okScores || !okOverall || !okWriting) bad.push(String(r.ai_interview_id).slice(0, 8));
      }
      check("E7", "every saved AI report has scores 1 to 10, the right overall and the report's parts", bad.length === 0, bad.join(", ") || `${rows.length} reports`);
    }

    /* ---- N: the conversation: welcome, questions, close (docs/interview-prep/interviewer-plan.md) ---- */
    {
      const P = await import("../../lib/mock-interviews/prompts.ts");
      const base = { stage: "questions", durationMin: 15, questionNo: 2, totalQuestions: 3, followUpsOnQuestion: 0, maxFollowUps: 2, nextQuestion: "Q three?", wrappingUp: false, closeDue: false, minutesLeft: 8, roomy: false, closes: 0 } as const;
      type S = Parameters<typeof P.settleTurn>[1];
      const says = (action: "follow_up" | "next_question" | "close" | "end") => ({ reaction: "Nine engineers is a big team.", action, message: `AI ${action}` });
      const turn = (a: Parameters<typeof says>[0] | null, s: Partial<S> = {}) => P.settleTurn(a && says(a), { ...base, ...s } as S);
      const order: [string, boolean][] = [
        ["a third follow-up moves on", turn("follow_up", { followUpsOnQuestion: 2 }).action === "next_question"],
        ["the reaction is kept, with a bridge", turn("follow_up", { followUpsOnQuestion: 2 }).text === "Nine engineers is a big team. Let's move on to something else. Q three?"],
        ["plan done, no more follow-ups: close", turn("follow_up", { followUpsOnQuestion: 2, nextQuestion: null }).action === "close"],
        ["nothing new near the end", turn("next_question", { closeDue: true }).action === "close" && turn("follow_up", { closeDue: true }).action === "close"],
        ["can't close with time and questions left", turn("close").action === "next_question"],
        ["closes early once the plan is done", turn("close", { nextQuestion: null, minutesLeft: 9 }).action === "close"],
        ["asks for their questions before the goodbye", turn("end", { nextQuestion: null }).action === "close"],
        ["stops when asked to", turn("end").action === "end"],
        ["the welcome leads to a question", turn("follow_up", { stage: "welcome", questionNo: 0 }).action === "next_question"],
        ["the close can't go on forever", turn("close", { stage: "close", closes: P.MAX_CLOSES }).action === "end"],
        ["no interview questions after the close", turn("next_question", { stage: "close", closes: 1 }).action === "end"],
        ["without the AI it carries on from the plan", turn(null).text === "Thanks. Let's move on. Q three?" && turn(null, { nextQuestion: null }).action === "close" && turn(null, { stage: "close" }).action === "end"],
        ["a slower candidate gets one follow-up, not two", P.followUpLimit(7, 5) === 1 && P.followUpLimit(12, 5) === 2],
      ];
      const off = order.filter(([, ok]) => !ok).map(([n]) => n);
      check("N1", "the server keeps the order and limits of the conversation, whatever the AI replies", off.length === 0, off.join("; ") || `${order.length} cases`);

      const planReply = (tag: string) =>
        JSON.stringify({
          opening: "Hi Asha, how are you doing today?",
          questions: ["warmup", "match", "gap"].map((focus, n) => ({ question: `${tag} question ${n + 1}?`, focus, requirement: "Reporting", topic: null, skill: "technical", tip: `Tip ${n + 1}`, listen_for: `SECRET ${n + 1}` })),
        });
      const reply = (action: string, message: string) => JSON.stringify({ reaction: "Glad to hear it.", action, message });
      const lastKind = async (id: string) => (await q<{ kind: string }>("select kind from ai_interview_messages where interview_id = $1 order by seq desc limit 1", [id]))[0]?.kind;
      const at = (id: string, sec: number) => q("update ai_interviews set active_seconds = $2, last_active_at = now() where id = $1", [id, sec]);

      const talk = await insertInterview(u.id, MARK, "ready");
      aiReplies.push(planReply("First"));
      const opened = await startInterview(u.id, talk);
      const [s1] = await q<Row>("select questions_asked from ai_interviews where id = $1", [talk]);
      check("N2", "it opens with a greeting, before any question", opened.ok && (await lastKind(talk)) === "welcome" && s1.questions_asked === 0 && (await msgCount(talk)) === 1);
      const shown = JSON.stringify(await getSession(u.id, talk));
      check("N3", "the browser never gets the questions to come or what the interviewer listens for", shown.includes("Tip 2") && !shown.includes("First question 2") && !shown.includes("SECRET"));

      aiReplies.push(reply("next_question", "First question 1?"));
      await submitAnswer(u.id, talk, "I'm well, thank you.");
      await at(talk, 100);
      aiReplies.push(reply("follow_up", "How did you measure it?"));
      await submitAnswer(u.id, talk, "I build the weekly report.");
      const mid = [await lastKind(talk), (await q<Row>("select questions_asked from ai_interviews where id = $1", [talk]))[0].questions_asked];
      await at(talk, 15 * 60 - 60);
      aiReplies.push(reply("next_question", "First question 2?"));
      await submitAnswer(u.id, talk, "I compared it with last year.");
      const near = await lastKind(talk);
      aiReplies.push(reply("end", "Thanks for your time, Asha."), JSON.stringify(good));
      const bye = await submitAnswer(u.id, talk, "No questions, thank you.");
      const ended = (await rowOf(talk)).status;
      // The report is written in the background: let it take its reply before queuing more.
      for (let n = 0; n < 50 && !(await q("select 1 from interview_evaluations where ai_interview_id = $1", [talk])).length; n++) await sleep(100);
      check("N4", "greeting, question, follow-up, then it asks for their questions near the end and says goodbye", mid.join() === "follow_up,1" && near === "close" && bye.ok && bye.state.phase === "ended" && ended === "completed" && (await lastKind(talk)) === "closing", `${mid.join()} → ${near} → ${ended}`);

      const hello = await insertInterview(u.id, MARK, "ready");
      const planCall = aiCalls.length;
      aiReplies.push(planReply("Second"));
      await startInterview(u.id, hello);
      const asked = aiCalls[planCall]?.body ?? "";
      check("N5", "a repeat for the same role is told what was already asked, and only that", asked.includes("First question 1?") && !asked.includes("First question 3?"));
      const strangers = await insertInterview(other.id, MARK, "ready");
      const otherCall = aiCalls.length;
      aiReplies.push(planReply("Other"));
      await startInterview(other.id, strangers);
      check("N6", "another user's questions for the same role are never included", !!aiCalls[otherCall]?.body && !aiCalls[otherCall].body.includes("First question"));
      aiReplies.push(reply("next_question", "Second question 1?"));
      await submitAnswer(u.id, hello, "Good, thanks.");
      const before = aiCalls.length;
      await endInterview(u.id, hello);
      const [h] = await q<Row>("select status, end_reason from ai_interviews where id = $1", [hello]);
      check("N7", "only the greeting answered: nothing is scored and no report is written", h.status === "failed" && String(h.end_reason).endsWith("no_answers") && aiCalls.length === before && (await evaluateInterview(hello)) === false);
    }

    /* ---- R: time away is one allowance for the whole interview (D13f) ---- */
    {
      const allowance = snap.resumeWindowMinutes * 60;
      const plan = JSON.stringify([{ no: 1, question: "Tell me about a project you led.", tip: "Be specific." }]);
      const started = { started_at: new Date(Date.now() - 10 * 60_000), question_plan: plan, questions_asked: 1, active_seconds: 300 };
      const state = async (id: string) =>
        (await q<{ status: string; away_seconds: number; active_seconds: number; closing: number }>(
          `select status, away_seconds, active_seconds,
             (select count(*)::int from ai_interview_messages m where m.interview_id = i.id and m.kind = 'closing') closing
           from ai_interviews i where id = $1`,
          [id],
        ))[0];

      // A second drop gets only what the first left: 2 min left, 1 min already gone.
      const paused = await insertInterview(u.id, MARK, "interrupted", {
        ...started,
        away_seconds: allowance - 120,
        interrupted_at: new Date(Date.now() - 60_000),
        last_active_at: new Date(Date.now() - 60_000),
      });
      const listed = (await listBookings(u.id)).find((b) => b.id === paused);
      const left = listed?.resumeSecondsLeft ?? -1;
      check("R1", "a paused interview shows the time away left, not a fresh window", listed?.status === "interrupted" && left >= 55 && left <= 61, `${left}s left of ${allowance}s`);
      const resumed = await startInterview(u.id, paused);
      const r2 = await state(paused);
      check("R2", "resuming spends the time away", resumed.ok && r2.status === "in_progress" && Math.abs(r2.away_seconds - (allowance - 60)) <= 2, `${r2.status}, ${r2.away_seconds}s away of ${allowance}s`);
      await q("update ai_interviews set status = 'interrupted', interrupted_at = $2, last_active_at = $2 where id = $1", [paused, new Date(Date.now() - 70_000)]);
      await listBookings(u.id); // settles it
      const r3 = await state(paused);
      check("R3", "a later drop longer than what's left closes the interview", r3.status === "failed" && r3.away_seconds === allowance && r3.closing === 1, `${r3.status}, closing messages ${r3.closing}`);

      // The tab stayed open but offline: the gap is time away too.
      const offline = await insertInterview(u.id, MARK, "in_progress", { ...started, away_seconds: allowance - 60, last_active_at: new Date(Date.now() - 90_000) });
      const beat1 = await heartbeat(u.id, offline);
      const r4 = await state(offline);
      check("R4", "an offline gap past what's left closes it on the next heartbeat", beat1?.phase === "ended" && r4.status === "failed" && r4.active_seconds === 300, `${beat1?.phase}, ${r4.status}`);
      const shortGap = await insertInterview(u.id, MARK, "in_progress", { ...started, away_seconds: 0, last_active_at: new Date(Date.now() - 90_000) });
      const beat2 = await heartbeat(u.id, shortGap);
      const r5 = await state(shortGap);
      check(
        "R5",
        "a gap within the allowance is counted as away, and the clock doesn't run",
        beat2?.phase === "live" && r5.status === "in_progress" && Math.abs(r5.away_seconds - 90) <= 2 && r5.active_seconds === 300 && Math.abs((beat2?.awayLeftSeconds ?? 0) - (allowance - 90)) <= 2,
        `${r5.away_seconds}s away, clock ${r5.active_seconds}s`,
      );
      // Back on the screen after the upkeep job paused it: the heartbeat resumes it.
      const marked = await insertInterview(u.id, MARK, "interrupted", { ...started, interrupted_at: new Date(Date.now() - 120_000), last_active_at: new Date(Date.now() - 120_000) });
      const beat3 = await heartbeat(u.id, marked);
      const r6 = await state(marked);
      check("R6", "a heartbeat from the screen resumes a paused interview", beat3?.status === "in_progress" && r6.status === "in_progress" && Math.abs(r6.away_seconds - 120) <= 2, `${r6.status}, ${r6.away_seconds}s away`);

      // Leaving the screen pauses it at once, with the time up to now counted.
      const leaving = await insertInterview(u.id, MARK, "in_progress", { ...started, last_active_at: new Date(Date.now() - 10_000) });
      await leaveInterview(u.id, leaving);
      const [r7] = await q<{ status: string; active_seconds: number; interrupted_at: Date }>("select status, active_seconds, interrupted_at from ai_interviews where id = $1", [leaving]);
      const leftList = (await listBookings(u.id)).find((b) => b.id === leaving);
      check(
        "R7",
        "leaving the screen pauses the interview at once and counts the time up to then",
        r7.status === "interrupted" && r7.active_seconds === 310 && Date.now() - r7.interrupted_at.getTime() < 5_000 && (leftList?.resumeSecondsLeft ?? 0) >= allowance - 5,
        `${r7.status}, clock ${r7.active_seconds}s, ${leftList?.resumeSecondsLeft}s left`,
      );

      // The leave route: only our own pages, only signed in, only the caller's interview.
      const url = `${APP}/api/mock-interviews/${leaving}/leave`;
      const signedOut = await realFetch(url, { method: "POST" });
      const foreign = await realFetch(url, { method: "POST", headers: { cookie: userCookie, origin: "https://evil.example" } });
      const otherBefore = await rowOf(otherLive);
      await leaveInterview(u.id, otherLive);
      const otherAfter = await rowOf(otherLive);
      check(
        "R8",
        "the leave route refuses signed-out and other-site requests, and can't pause another user's interview",
        signedOut.status === 401 && foreign.status === 403 && otherAfter.status === otherBefore.status && otherAfter.active_seconds === otherBefore.active_seconds,
        `${signedOut.status} / ${foreign.status} / other ${otherAfter.status}`,
      );

      // Not on the screen for over 20 seconds, before the server marks the drop at 45:
      // shown as paused with the real time left, and that gap is time away on return.
      const quiet = await insertInterview(u.id, MARK, "in_progress", { ...started, away_seconds: 300, last_active_at: new Date(Date.now() - 30_000) });
      const shown = (await listBookings(u.id)).find((b) => b.id === quiet);
      const brief = await getBriefing(u.id, quiet);
      await startInterview(u.id, quiet);
      const r9 = await state(quiet);
      check(
        "R9",
        "in the 20 to 45 second gap it shows as paused with the real time left; coming back counts the gap",
        shown?.status === "interrupted" &&
          Math.abs((shown?.resumeSecondsLeft ?? 0) - (allowance - 330)) <= 2 &&
          brief?.booking.resumeSecondsLeft !== undefined &&
          r9.status === "in_progress" &&
          Math.abs(r9.away_seconds - 330) <= 2 &&
          r9.active_seconds === 300,
        `${shown?.status}, ${shown?.resumeSecondsLeft}s left; back: ${r9.away_seconds}s away, clock ${r9.active_seconds}s`,
      );
    }

    /* ---- O: "Other" answers (admin Customers → Other answers) ---- */
    {
      const typed = `SEC Industry ${RUN}`;
      const parse = (over: Record<string, unknown>) => parseForm(form(setup(over)));
      const missing = parse({ industry: "Other", industryOther: " " });
      const dropped = parse({ industry: INDUSTRIES[0], industryOther: "Something else" });
      check(
        "O1",
        "Other needs a typed industry; with any other pick the typed text is dropped",
        "error" in missing && /Which industry/.test(missing.error) && "setup" in dropped && dropped.setup.industryOther === "",
        "error" in missing ? missing.error : "accepted",
      );
      const [stored] = await q<{ id: string; industry: string; industry_other: string | null }>(
        "select id, industry, industry_other from ai_interviews where user_id = $1 and role = $2 and industry = 'Other' order by created_at desc limit 1",
        [u.id, MARK],
      );
      const shown = stored ? (await listBookings(u.id)).find((b) => b.id === stored.id) : undefined;
      check(
        "O2",
        "the typed industry is kept cleaned up and shown in place of Other",
        stored?.industry_other === typed && shown?.industry === typed,
        `${stored?.industry_other ?? "none stored"} / shown ${shown?.industry ?? "-"}`,
      );

      const key = typed.toLowerCase();
      const asUser = await action("listOtherAnswersAction", [], userCookie);
      const asUserMark = await action("markOtherAnswersAction", [{ items: [{ field: "interview_industry", key }], status: "added" }], userCookie);
      const userMarked = await q("select 1 from other_answer_reviews where value_key = $1", [key]);
      const listed = await action("listOtherAnswersAction", [], adminCookie);
      const row = Array.isArray(listed.value) ? (listed.value as { key: string; value: string; answers: number; status: string }[]).find((x) => x.key === key) : undefined;
      check(
        "O3",
        "only an admin can list or mark Other answers; the list groups them",
        asUser.status === 303 && asUserMark.status === 303 && refused(asUserMark) && userMarked.length === 0 && row?.value === typed && row.answers >= 1 && row.status === "new",
        `user ${asUser.status}/${asUserMark.status} ${JSON.stringify(asUserMark.value)}; admin row ${row ? `${row.value} ×${row.answers} ${row.status}` : "missing"}`,
      );
      const marked = await action("markOtherAnswersAction", [{ items: [{ field: "interview_industry", key }], status: "added" }], adminCookie);
      const [mark1] = await q<{ status: string }>("select status from other_answer_reviews where field = 'interview_industry' and value_key = $1", [key]);
      const badKey = await action("markOtherAnswersAction", [{ items: [{ field: "interview_industry", key: typed }], status: "added" }], adminCookie);
      const back = await action("markOtherAnswersAction", [{ items: [{ field: "interview_industry", key }], status: "new" }], adminCookie);
      const after = await q("select 1 from other_answer_reviews where value_key = $1", [key]);
      check(
        "O4",
        "marking sets the status, New clears it, and a key the list didn't make is refused",
        (marked.value as { ok?: boolean })?.ok === true && mark1?.status === "added" && (badKey.value as { ok?: boolean })?.ok === false && (back.value as { ok?: boolean })?.ok === true && after.length === 0,
        `${mark1?.status ?? "no mark"}; odd key ${JSON.stringify(badKey.value)}; after New ${after.length} marks`,
      );
      await q("delete from other_answer_reviews where value_key = $1", [key]);
    }

    /* ---- W: the questions follow what the candidate chose (docs/interview-prep/interviewer-plan.md) ---- */
    {
      const P = await import("../../lib/mock-interviews/prompts.ts");
      const K = await import("../../lib/mock-interviews/kinds.ts");
      const { INTERVIEW_CATEGORIES } = await import("../../lib/mock-interviews/model.ts");
      const bare = INTERVIEW_CATEGORIES.filter((c) => !K.RULED_KINDS.includes(c));
      const asks = new Set(INTERVIEW_CATEGORIES.map((c) => K.kindRules(c).asks));
      check("W1", "every built-in kind of interview has its own rules; one an admin adds goes by its name", bare.length === 0 && asks.size === INTERVIEW_CATEGORIES.length && K.kindRules("Culture chat").asks.includes("Culture chat"), bare.join(", ") || `${asks.size} kinds`);

      const v = { role: "Nurse Manager", industry: "Healthcare", category: "Leadership", difficulty: "Hard", question_count: 7, topics: "Coaching, Rotas", resume: "R", job_description: "J", career_profile: "", company: "" };
      const picks = ["Nurse Manager", "Healthcare", K.kindRules("Leadership").asks, K.levelRules("Hard"), "Coaching"];
      // The admin's prompt is a bare word: the choices must arrive without its help.
      const sent = {
        plan: P.planSystem("Plan.", v, 7, ["Coaching", "Rotas"]),
        check: P.reviewSystem(v, 7, ["Coaching", "Rotas"]),
        turn: P.turnSystem("Ask.", v, [{ no: 1, question: "Q one" }]),
      };
      const missing = Object.entries(sent).flatMap(([k, t]) => picks.filter((x) => !t.includes(x)).map((x) => `${k}: ${x.slice(0, 20)}`));
      const report = P.evaluationSystem("Score.", v);
      check("W2", "role, industry, kind, difficulty and topics reach the plan, its check, every turn and the report, whatever the admin prompt says", missing.length === 0 && ["Nurse Manager", "Healthcare", "Hard", "Coaching", K.kindRules("Leadership").knowledge].every((x) => report.includes(x)), missing.join("; "));

      const off: string[] = [];
      for (const [count, topics] of [[7, ["A"]], [7, ["A", "B"]], [7, ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"]], [30, ["A", "B", "C"]], [3, ["A", "B", "C", "D"]]] as [number, string[]][]) {
        const slots = K.topicSlots(count, topics);
        const used = topics.map((t) => slots.filter((x) => x.includes(t)).length);
        const even = topics.length > count - 1 || Math.max(...used) - Math.min(...used) <= 1;
        if (slots.length !== count || slots[0].length || slots.slice(1).some((x) => !x.length) || used.some((n) => !n) || !even) off.push(`${count}/${topics.length}`);
      }
      const all = K.topicSlots(7, []);
      check("W3", "with topics chosen, every question after the opening is about one, shared evenly; with none, no question is tied to a topic", off.length === 0 && all.length === 7 && all.every((x) => !x.length), off.join(", "));

      const plan = P.toPlan([1, 2, 3].map((n) => ({ question: `Question ${n}?`, tip: "T" })), 3, ["Coaching", "Rotas"]);
      const better = (no: number) => ({ no, with: { question: `Better ${no}?`, tip: "T" } });
      const after = P.applyReview(plan, P.reviewSchema.parse({ replace: [better(1), better(3), better(9)] }));
      check("W4", "the check replaces only the questions that don't fit, keeps their topic and never the opening", after.map((x) => x.question).join() === "Question 1?,Question 2?,Better 3?" && after[2].topics?.join() === "Rotas" && after.length === 3);

      const chosen = await insertInterview(u.id, MARK, "ready", { topics: ["Coaching", "Rotas"], category: "Leadership", difficulty: "Hard" });
      const from = aiCalls.length;
      const q3 = { question: "Off topic?", tip: "T" };
      aiReplies.push(
        JSON.stringify({ opening: "Hi Asha, how are you?", questions: [{ question: "About you?", tip: "T" }, { question: "Coaching someone?", tip: "T" }, q3] }),
        JSON.stringify({ replace: [{ no: 3, why: "Off topic", with: { question: "A fair rota?", tip: "T" } }] }),
      );
      await startInterview(u.id, chosen);
      const [row] = await q<{ question_plan: { question: string; topics?: string[] }[] }>("select question_plan from ai_interviews where id = $1", [chosen]);
      const shown = (await getSession(u.id, chosen)) as { topics: { name: string; question?: number }[] };
      check(
        "W5",
        "a real start plans, checks the plan and saves the corrected one, with each topic's question for the screen",
        aiCalls.length - from === 2 && row.question_plan[2].question === "A fair rota?" && shown.topics.map((t) => `${t.name}:${t.question}`).join() === "Coaching:2,Rotas:3",
        shown.topics.map((t) => `${t.name}:${t.question}`).join(),
      );

      const block = materialBlock({ ...v, topics: "" });
      const none = planFormat(v, 15, []);
      check("W6", "no topics → free choice, but only from the job description and the resume", /TOPICS: all/.test(none) && none.includes("always from the job description and the resume") && block.includes(NO_TOPICS));
    }

    /* ---- J: job description first (docs/interview-prep/jd-first-plan.md) ---- */
    {
      const P = await import("../../lib/mock-interviews/prompts.ts");
      const Mo = await import("../../lib/mock-interviews/model.ts");
      const longJd = "We need an analyst to own the weekly sales report for our 40 stores, build dashboards in Power BI, and train store staff on reading them. ".repeat(2);
      const ins = { role: "Analyst", company: NO_COMPANY, industry: INDUSTRIES[0], difficulty: "Medium", resume: RESUME };
      const b = P.toBrief(P.briefSchema.parse({ ...FAKE_BRIEF, fit_score: 99 }), { ...ins, job_description: longJd });
      const none = P.toBrief(P.briefSchema.parse(FAKE_BRIEF), { ...ins, job_description: "Analyst" });
      check(
        "J1",
        "the job brief numbers its requirements and works out the fit in code, never from the AI; without a job description there's no score",
        b.requirements.map((r) => r.id).join() === "R1,R2,R3" && b.fitScore === Mo.fitScoreOf(b.requirements) && b.fitScore !== 99 && b.fromJd && !none.fromJd && none.fitScore === null && none.fitSummary === "",
        `fit ${b.fitScore}, without a job description ${none.fitScore}`,
      );
      check(
        "J2",
        "a must-have counts twice and \"in part\" counts half",
        Mo.fitScoreOf([{ must: true, resume: "shown" }, { must: true, resume: "missing" }, { must: false, resume: "partly" }]) === 50 && Mo.fitScoreOf([]) === null,
      );
      const plan = [
        { no: 1, focus: "warmup" as const },
        { no: 2, req: "R1", focus: "claim" as const },
        { no: 3, focus: "claim" as const },
        { no: 4, req: "R9", focus: "match" as const },
      ];
      const probs = P.planProblems(plan, b, CATEGORY, []);
      check(
        "J3",
        "the plan's problems are found in code: a question testing no requirement, a must-have not asked, too many about the resume",
        probs.some((p) => p.startsWith("Question 3")) && probs.some((p) => p.startsWith("Question 4")) && probs.some((p) => p.includes("R2")) && probs.some((p) => p.includes("resume points")) &&
          !probs.some((p) => p.startsWith("Question 1")) && P.planProblems(plan, b, "Guesstimates and problem-solving", []).length === 0 && !P.planProblems(plan, b, CATEGORY, ["Planning"]).some((p) => p.includes("R2")) && P.planProblems(plan, null, CATEGORY, []).length === 0,
        probs.join(" | "),
      );
      const v = { role: "Analyst", industry: INDUSTRIES[0], category: CATEGORY, difficulty: "Medium", question_count: 6, topics: NO_TOPICS, resume: RESUME, job_description: longJd, career_profile: "", company: NO_COMPANY };
      const low = P.planFormat(v, 6, [], { ...b, fitScore: 30 });
      const high = P.planFormat(v, 6, [], { ...b, fitScore: 90 });
      check(
        "J4",
        "with a job brief the plan puts the job first, asks for specific questions, weights by fit and asks for a link; without one it's as before",
        low.includes("JOB FIRST") && low.includes("any job with this title") && low.includes("fit 30 of 100") && /Build most questions on real situations/.test(low) && /Go deeper/.test(high) && low.includes('"link"') && low.includes("follows naturally") &&
          !P.planFormat(v, 6, []).includes("JOB FIRST") && !P.planFormat(v, 6, ["Planning"], b).includes("follows naturally") && P.briefBlock(b).includes("R2 [must] Power BI dashboards"),
      );
      const rs = P.reviewSystem(v, 6, [], b);
      const ru = P.reviewUser("M", [{ no: 2, question: "Q?", req: "R1", link: "So, reports." }], ["Question 3 tests no requirement from the job brief."]);
      check("J5", "the check on the plan tests that each question is specific to this job and fixes the problems found in code", rs.includes("any job with this title") && rs.includes("Problems found") && ru.includes("[req R1]") && ru.includes("Problems found:\n- Question 3"));

      const base = { stage: "questions", durationMin: 15, questionNo: 2, totalQuestions: 4, followUpsOnQuestion: 0, maxFollowUps: 2, nextQuestion: "How would you build the Power BI view?", nextLink: "We've covered the weekly report, so let's turn to dashboards.", wrappingUp: false, closeDue: false, minutesLeft: 8, roomy: false, closes: 0 } as const;
      type S = Parameters<typeof P.settleTurn>[1];
      const r = (action: "follow_up" | "next_question", message: string, bridge = "") => ({ reaction: "Forty stores is a lot of Mondays.", action, bridge, message });
      const t = (x: ReturnType<typeof r> | null, s: Partial<S> = {}) => P.settleTurn(x, { ...base, ...s } as S).text;
      const cases: [string, boolean][] = [
        ["acknowledgement, the AI's bridge, then the question", t(r("next_question", "How would you build the Power BI view?", "Since you mentioned Monday checks, let's talk dashboards.")) === "Forty stores is a lot of Mondays. Since you mentioned Monday checks, let's talk dashboards. How would you build the Power BI view?"],
        ["no bridge from the AI: the plan's link", t(r("next_question", "How would you build the Power BI view?")) === "Forty stores is a lot of Mondays. We've covered the weekly report, so let's turn to dashboards. How would you build the Power BI view?"],
        ["a message that already leads in gets no second link", t(r("next_question", "Let's switch to dashboards. How would you build it?")) === "Forty stores is a lot of Mondays. Let's switch to dashboards. How would you build it?"],
        ["a follow-up past the limit moves on with the link, never a bare question", t(r("follow_up", "Why?"), { followUpsOnQuestion: 2 }) === "Forty stores is a lot of Mondays. We've covered the weekly report, so let's turn to dashboards. How would you build the Power BI view?"],
        ["without the AI it still bridges", t(null) === "Thanks. We've covered the weekly report, so let's turn to dashboards. How would you build the Power BI view?"],
        ["a two-sentence planned question still gets the link", t(r("next_question", "We run four teams. How would you plan?"), { nextQuestion: "We run four teams. How would you plan?" }) === "Forty stores is a lot of Mondays. We've covered the weekly report, so let's turn to dashboards. We run four teams. How would you plan?"],
        ["a planned question with \"Dr.\" still gets the link", t(r("next_question", "Dr. Rao leads Risk. How would you work with her?"), { nextQuestion: "Dr. Rao leads Risk. How would you work with her?" }).includes("so let's turn to dashboards. Dr. Rao")],
        ["text before the planned question counts as the AI's own link", t(r("next_question", "Dashboards next. We run four teams. How would you plan?"), { nextQuestion: "We run four teams. How would you plan?" }) === "Forty stores is a lot of Mondays. Dashboards next. We run four teams. How would you plan?"],
        ["a follow-up gets no bridge", t(r("follow_up", "Which stores?", "Ignored bridge.")) === "Forty stores is a lot of Mondays. Which stores?"],
        ["the welcome leads to question 1 without a bridge", P.settleTurn({ reaction: "Glad to hear it.", action: "next_question", bridge: "Unwanted.", message: "Let's start. Q1?" }, { ...base, stage: "welcome" } as S).text === "Glad to hear it. Let's start. Q1?"],
      ];
      const offJ = cases.filter(([, ok]) => !ok).map(([n]) => n);
      check("J6", "moving to the next question is acknowledgement, bridge, then the question, whatever the AI replies", offJ.length === 0, offJ.join("; ") || `${cases.length} cases`);
      const sys = P.turnSystem("Ask {{role}}", v, [{ no: 1, question: "Hi?" }]);
      check("J7", "the interviewer is told to bridge every move to the next question, and gets the plan's link in the note", sys.includes('"bridge": string') && /acknowledgement, bridge, then the question/.test(sys) && P.turnNote({ ...base } as S).includes("Prepared link into it"));

      // Live: a booking with a job description gets its brief before the plan, and the plan reads it.
      const withJd = await insertInterview(u.id, MARK, "ready", { job_description_source: "paste", job_description: longJd });
      const briefsBefore = briefCalls.length;
      aiReplies.length = 0; // nothing left over from earlier sections
      aiReplies.push(JSON.stringify({ opening: "Hi, how are you today?", questions: [1, 2, 3].map((n) => ({ question: `Planned question ${n}?`, focus: n === 1 ? "warmup" : "match", requirement: "Reporting", req: n === 1 ? "" : `R${n - 1}`, skill: "technical", tip: "Tip", listen_for: "x", link: n === 1 ? "" : `Link ${n}.` })) }));
      const planAt = aiCalls.length;
      const startedJd = await startInterview(u.id, withJd);
      const [saved] = await q<{ job_brief: { fitScore: number; requirements: unknown[] } | null; question_plan: { req?: string; link?: string }[] | null }>("select job_brief, question_plan from ai_interviews where id = $1", [withJd]);
      const planBody = aiCalls[planAt]?.body ?? "";
      const briefEvent = (await q("select 1 from ai_interview_events where interview_id = $1 and kind = 'brief'", [withJd])).length;
      check(
        "J8",
        "a booking with a job description gets its brief once, before the plan, and the plan reads it and keeps each question's requirement and link",
        startedJd.ok && briefCalls.length === briefsBefore + 1 && !!saved.job_brief && saved.job_brief.requirements.length === 3 && planBody.includes("Job brief, read from the job description") && planBody.includes("JOB FIRST") &&
          saved.question_plan?.[1]?.req === "R1" && saved.question_plan?.[1]?.link === "Link 2." && !saved.question_plan?.[0]?.link && briefEvent === 1,
        `brief calls ${briefCalls.length - briefsBefore}, fit ${saved.job_brief?.fitScore}, plan reads brief ${planBody.includes("Job brief, read from the job description")}, job first ${planBody.includes("JOB FIRST")}, q2 ${JSON.stringify(saved.question_plan?.[1] ?? null).slice(0, 160)}, q1 link ${saved.question_plan?.[0]?.link ?? "none"}, events ${briefEvent}`,
      );
      const again = await (await import("../../lib/mock-interviews/engine.ts")).ensureBrief(withJd);
      check("J9", "the brief is made once and kept", briefCalls.length === briefsBefore + 1 && again?.requirements.length === 3);
      const shownJd = JSON.stringify(await getSession(u.id, withJd));
      check("J10", "the browser gets neither the brief nor the prepared links during the interview", !shownJd.includes("Power BI dashboards") && !shownJd.includes("Link 2."));

      /* ---- the job-brief test's findings (docs/interview-prep/jd-first-test.md) ---- */
      const E = await import("../../lib/mock-interviews/engine.ts");
      // JF-1: a new job description gets a new brief; the old one is never used for it.
      const edited = await insertInterview(u.id, MARK, "ready", { job_description_source: "paste", job_description: longJd });
      await E.ensureBrief(edited);
      const firstFp = (await q<{ f: string }>("select job_brief->>'inputs' f from ai_interviews where id = $1", [edited]))[0].f;
      await q("update ai_interviews set job_description = $2 where id = $1", [edited, `${longJd} Also own the quarterly forecast.`]);
      const n11 = briefCalls.length;
      const remade = await E.ensureBrief(edited);
      const actionSrc = readFileSync("actions/mock-interviews.ts", "utf8");
      check(
        "J11",
        "a booking whose job description changed gets a new brief, and Edit setup clears the old one and asks for a new one",
        !!firstFp && briefCalls.length === n11 + 1 && !!remade?.inputs && remade.inputs !== firstFp &&
          /briefFingerprintOf\(after\) !== briefFingerprintOf\(cur\)/.test(actionSrc) && /newJob \? \{ jobBrief: null \}/.test(actionSrc),
      );
      // JF-8: an edit only clears the brief; the start makes the new one, so edits never cost AI calls.
      const editAction = actionSrc.slice(actionSrc.indexOf("export async function updateAiBookingAction"), actionSrc.indexOf("async function aiInterviewsOpenNow"));
      check("J18", "editing a booking never asks the AI for a brief (30 edits, 0 calls): it only clears it", editAction.length > 100 && /jobBrief: null/.test(editAction) && !/prepareBriefLater|ensureBrief/.test(editAction));
      // JF-1 race: the booking is edited while its brief is being written.
      const racing = await insertInterview(u.id, MARK, "ready", { job_description_source: "paste", job_description: longJd });
      duringBrief = () => q("update ai_interviews set job_description = $2 where id = $1", [racing, `${longJd} Edited during the brief.`]);
      const raced = await E.ensureBrief(racing);
      const [rr] = await q<{ b: unknown }>("select job_brief b from ai_interviews where id = $1", [racing]);
      const dropped = (await q("select 1 from ai_interview_events where interview_id = $1 and kind = 'brief' and detail like 'Job brief dropped%'", [racing])).length;
      check("J12", "an edit while the brief is being written: the old job's brief is never saved", raced === null && rr.b === null && dropped === 1);

      // JF-2: eight starts at once write one brief, one plan and one check.
      const crowd = await insertInterview(u.id, MARK, "ready", { job_description_source: "paste", job_description: longJd });
      aiReplies.length = 0;
      aiReplies.push(JSON.stringify({ opening: "Hi, how are you today?", questions: [1, 2, 3].map((n) => ({ question: `Planned question ${n}?`, focus: n === 1 ? "warmup" : "match", requirement: "Reporting", req: n === 1 ? "" : `R${n - 1}`, skill: "technical", tip: "Tip", listen_for: "x", link: n === 1 ? "" : `Turning to part ${n}.` })) }));
      const [b13, a13] = [briefCalls.length, aiCalls.length];
      const starts = await Promise.all(Array.from({ length: 8 }, () => startInterview(u.id, crowd)));
      check(
        "J13",
        "eight starts at once: one brief, one plan and one check, and every start opens the same interview",
        starts.every((s) => s.ok) && briefCalls.length - b13 === 1 && aiCalls.length - a13 === 2 && (await msgCount(crowd)) === 1,
        `brief ${briefCalls.length - b13}, plan and check ${aiCalls.length - a13}, ${starts.filter((s) => s.ok).length}/8 ok`,
      );

      // JF-3: a replacement that adds a problem isn't used; one that doesn't is.
      const pq = (no: number, req: string, question = `Question about ${req}?`) => ({ no, question, tip: "t", req, focus: "match" as const });
      const good = [pq(1, ""), pq(2, "R1"), pq(3, "R2")];
      const rq = (question: string, req: string) => ({ question, tip: "t", req, focus: "match" as const, requirement: "x" });
      const applySafely = (P as unknown as { applyReviewSafely?: typeof P.applyReviewSafely }).applyReviewSafely ?? ((pl: never) => ({ plan: pl, replaced: -1, skipped: -1 }));
      const safe = applySafely(good as never, { replace: [{ no: 2, with: rq("A question that tests nothing in the brief?", "") }, { no: 3, with: rq("A sharper question about Power BI?", "R2") }] } as never, b, CATEGORY, []);
      check("J14", "the plan check's replacements are used one at a time, never one that drops a must-have", safe.replaced === 1 && safe.skipped === 1 && safe.plan[1].req === "R1" && safe.plan[2].question === "A sharper question about Power BI?");

      // JF-5: a long or oddly written brief is cut to size, not thrown away.
      const messy = P.briefSchema.parse({
        ...FAKE_BRIEF,
        summary: "S".repeat(900),
        requirements: [
          { need: "N".repeat(200), must: "true", source: "x", resume: "Shown", note: "n" },
          { need: "", must: true, source: "x", resume: "shown", note: "dropped: no name" },
          ...Array.from({ length: 15 }, (_, n) => ({ need: `Requirement ${n}`, must: "No", source: "x", resume: "MISSING", note: "" })),
        ],
      });
      check(
        "J15",
        "a brief with 17 requirements, a 200-character name, \"Shown\" and must \"true\" is kept and cut to size",
        messy.requirements.length === 12 && messy.requirements[0].need.length === 120 && messy.requirements[0].resume === "shown" && messy.requirements[0].must === true &&
          messy.requirements[1].need === "Requirement 0" && messy.requirements[1].resume === "missing" && messy.requirements[1].must === false && messy.summary.length === 400,
      );

      // JF-7: at most two questions point out what's missing, one about feelings, and links start differently.
      const styled = [
        { no: 1, question: "Hi?" },
        { no: 2, req: "R1", question: "Your resume doesn't show Power BI. How would you start?", link: "Let's turn to dashboards." },
        { no: 3, req: "R2", question: "You haven't led training yet. How would you plan it?", link: "Let's turn to training." },
        { no: 4, req: "R3", question: "Your resume doesn't mention store teams. What would you do first?", link: "Let's turn to store teams." },
        { no: 5, req: "R1", question: "How do you feel about Monday reviews?", link: "Now, Monday reviews." },
        { no: 6, req: "R2", question: "What interests you in retail reporting?", link: "Next, retail." },
      ];
      const sp = P.planProblems(styled as never, b, CATEGORY, []);
      const fmt = P.planFormat(v, 6, [], { ...b, fitScore: 30 });
      check(
        "J16",
        "a weak resume: what's missing is said in at most two questions, feelings at most once, links start differently, and the plan is told so",
        sp.some((p) => p.includes("point out what's missing")) && sp.some((p) => p.includes("feelings, interest or motivation")) && sp.some((p) => p.includes('start with "let\'s turn"')) &&
          fmt.includes("in at most two questions in the whole interview") && fmt.includes("never how they feel about part of the job") && fmt.includes("Start each link differently"),
        sp.join(" | "),
      );
      // JF-7 retest: the real AI's wording, with its curly apostrophes, is caught too.
      const realAi = [
        { no: 1, question: "Hi?" },
        { no: 2, req: "R1", question: "SQL isn\u2019t listed on your resume. How would you start learning it?" },
        { no: 3, req: "R2", question: "Power BI isn\u2019t shown on your resume yet. What would you build first?" },
        { no: 4, req: "R3", question: "I don\u2019t see A/B testing on your resume. How would you judge a promotion?" },
        { no: 5, req: "R1", question: "What draws you to taking on that learning curve?" },
        { no: 6, req: "R2", question: "What appeals to you about building dashboards?" },
        { no: 7, req: "R3", question: "What would make owning the report a meaningful next step?" },
      ];
      const rp = P.planProblems(realAi as never, b, CATEGORY, []);
      check(
        "J19",
        "the real AI's wording counts: curly apostrophes, \"isn't listed/shown on your resume\", \"I don't see … on your resume\", and draws, appeals and meaningful as interest",
        rp.some((p) => p.startsWith("Questions 2, 3, 4 point out")) && rp.some((p) => p.startsWith("Questions 5, 6, 7 ask about feelings, interest or motivation")),
        rp.join(" | "),
      );
      // JF-9: while the first start is still writing the plan, the interview isn't marked
      // disconnected, and a second tab keeps waiting even if something marks it interrupted.
      const slowPlan = await insertInterview(u.id, MARK, "in_progress", { started_at: new Date(Date.now() - 20_000), last_active_at: new Date(Date.now() - 20_000) });
      await E.settleInterview(slowPlan);
      const stillPreparing = (await rowOf(slowPlan)).status;
      const waiting = startInterview(u.id, slowPlan);
      setTimeout(() => void q("update ai_interviews set status = 'interrupted', interrupted_at = now() where id = $1", [slowPlan]), 400);
      setTimeout(() => void q(`update ai_interviews set status = 'in_progress', interrupted_at = null, question_plan = $2 where id = $1`, [slowPlan, JSON.stringify([{ no: 1, question: "Planned question 1?", tip: "Tip" }])]), 1500);
      const waited = await waiting;
      check("J20", "a slow plan: the interview isn't marked disconnected, and a second tab waits for the plan instead of failing", stillPreparing === "in_progress" && waited.ok, `${stillPreparing}, second tab ${waited.ok ? "ok" : JSON.stringify(waited)}`);
      // JF-10: a booking whose questions were never written goes back to ready, never closed as time away used up.
      const lostAway = await insertInterview(u.id, MARK, "interrupted", { started_at: new Date(Date.now() - 20 * 60_000), last_active_at: new Date(Date.now() - 19 * 60_000), interrupted_at: new Date(Date.now() - 19 * 60_000) });
      const lostLive = await insertInterview(u.id, MARK, "in_progress", { started_at: new Date(Date.now() - 6 * 60_000), last_active_at: new Date(Date.now() - 6 * 60_000) });
      await E.settleInterview(lostAway);
      await E.settleInterview(lostLive);
      const [la] = await q<{ status: string; started_at: Date | null }>("select status, started_at from ai_interviews where id = $1", [lostAway]);
      const [ll] = await q<{ status: string; started_at: Date | null }>("select status, started_at from ai_interviews where id = $1", [lostLive]);
      const noted = (await q("select 1 from ai_interview_events where interview_id = any($1::uuid[]) and detail like 'No questions were written%'", [[lostAway, lostLive]])).length;
      check("J21", "a booking that never got its questions is ready to start again, never closed as time away used up", la.status === "ready" && !la.started_at && ll.status === "ready" && noted === 2, `${la.status}, ${ll.status}, notes ${noted}`);
      // JF-5 retest: "partially", "in part" and "yes" are read as the AI means them.
      const words = P.briefSchema.parse({ ...FAKE_BRIEF, requirements: ["Partially", "In part", "Yes", "no"].map((resume, n) => ({ need: `Need ${n}`, must: true, source: "x", resume, note: "" })) });
      check("J22", "the brief reads \"partially\" and \"in part\" as partly, \"yes\" as shown and \"no\" as missing", words.requirements.map((r) => r.resume).join() === "partly,partly,shown,missing");
      // JF-10 wait: a start that stopped (no sign of life for 30 s) is taken over at once, not after 5 minutes.
      const dead = await insertInterview(u.id, MARK, "in_progress", { started_at: new Date(Date.now() - 280_000), last_active_at: new Date(Date.now() - 40_000) });
      aiReplies.length = 0;
      aiReplies.push(JSON.stringify({ opening: "Hi, how are you today?", questions: [1, 2, 3].map((n) => ({ question: `Planned question ${n}?`, focus: n === 1 ? "warmup" : "match", requirement: "Reporting", req: n === 1 ? "" : `R${n - 1}`, skill: "technical", tip: "Tip", listen_for: "x", link: n === 1 ? "" : `Moving to part ${n}.` })) }));
      const t23 = Date.now();
      const tookOver = await startInterview(u.id, dead);
      const ms23 = Date.now() - t23;
      const [d23] = await q<{ plan: unknown[] | null }>("select question_plan plan from ai_interviews where id = $1", [dead]);
      check("J23", "a start that stopped writing the questions is taken over within seconds, not 5 minutes", tookOver.ok && !!d23.plan?.length && ms23 < 5000, `${ms23} ms, ${tookOver.ok ? "ok" : JSON.stringify(tookOver)}`);
      // JF-10 wait: a tab waiting on a live but slow start answers within 45 s, under nginx's 60 s limit.
      const slow = await insertInterview(u.id, MARK, "in_progress", { started_at: new Date(), last_active_at: new Date() });
      const alive = setInterval(() => void q("update ai_interviews set last_active_at = now() where id = $1", [slow]), 5000);
      const t24 = Date.now();
      const answered = await Promise.race([startInterview(u.id, slow), new Promise<null>((done) => setTimeout(() => done(null), 55_000))]);
      clearInterval(alive);
      const s24 = Math.round((Date.now() - t24) / 1000);
      check(
        "J24",
        'a tab waiting on a slow start answers "still being prepared" within 45 seconds',
        !!answered && !answered.ok && /still being prepared/.test(answered.error) && s24 <= 47,
        `${s24} s, ${answered ? JSON.stringify(answered) : "no answer in 55 s"}`,
      );
      // JF-6: long unbroken words (a web address) wrap inside the fit card instead of scrolling the page sideways.
      const card = readFileSync("components/mock-interviews/job-fit-card.tsx", "utf8");
      check("J17", "long words wrap inside the fit card: the card and both lists can shrink and break anywhere", /min-w-0 rounded-2xl border bg-card p-4 \[overflow-wrap:anywhere\]/.test(card) && /min-w-0 rounded-xl border p-3/.test(card) && /flex min-w-0 items-center gap-2/.test(card));
    }

    /* ---- S: the interviewer's voice (lib/mock-interviews/voices.ts) ---- */
    {
      const P = await import("../../lib/mock-interviews/prompts.ts");
      const V = await import("../../lib/mock-interviews/voices.ts");
      const said = [
        ["Hmm, three teams.", "Three teams."],
        ["Okay. Um, what next?", "Okay. What next?"],
        ["So, uh, tell me more.", "So, tell me more."],
        ["The umbrella team in Ohio.", "The umbrella team in Ohio."],
      ];
      check("S1", "filler sounds are taken out of what the interviewer says, real words never are", said.every(([a, b]) => P.withoutFillers(a) === b) && P.turnText({ reaction: "Hmm, a big team", message: "Um, what did you do?" }) === "A big team. What did you do?");

      // Spoken, whatever this database has; the original switch comes back right after.
      const [was] = await q<{ talk_on: boolean }>("select talk_on from mock_interview_config where id = 'app'");
      const hello = async () => (await realFetch(`${APP}/api/mock-interviews/voice`, { method: "POST", headers: { "content-type": "application/json", cookie: userCookie }, body: JSON.stringify({ interview: "00000000-0000-4000-8000-000000000000", sample: "hello" }) })).status;
      await q("update mock_interview_config set talk_on = false where id = 'app'");
      const typed = await hello();
      const { candidateTalk } = await import("../../lib/mock-interviews/config.ts");
      const offConfig = await candidateTalk();
      await q("update mock_interview_config set talk_on = $1 where id = 'app'", [was.talk_on]);
      check("S6", "Conversation mode off → interviews are typed and candidates get no voice", offConfig === null && typed === 404, String(typed));

      const { storedServices } = await import("../../lib/mock-interviews/voice-sound.ts");
      const base = { ...V.TALK_DEFAULTS, on: true };
      const withSarvam = (x: object) => base.services.map((s) => (s.id === "sarvam" ? { ...s, ...x } : s)) as typeof base.services;
      const c = V.talkConfig({ ...base, services: withSarvam({ sound: { ...V.SOUND_DEFAULTS, pace: 1.3 } }), silenceSec: 6, countdownSec: 0 });
      const whole = storedServices([{ id: "gnani", on: true, voices: ["priya", "nobody", "zarina"], sound: { speed: "odd" } }, { id: "goonj", on: true }]);
      check(
        "S7",
        "candidates get only the pace and timing, never who speaks or who makes it, and odd stored settings are made whole",
        JSON.stringify(c) === JSON.stringify({ service: true, speed: 1.3, silenceMs: 6000, countdown: 0 }) &&
          V.talkConfig(V.TALK_DEFAULTS) === null &&
          V.activeServices({ services: storedServices([]) }).map((s) => s.id).join() === "sarvam" &&
          whole.map((s) => `${s.id}:${s.on}:${s.voices.length}`).join() === "gnani:true:1,murf:false:5,sarvam:false:2" && (whole[0].sound as { speed: string }).speed === "normal",
      );
      const save = (x: object) => action("saveModuleSettingsAction", [{ section: "talk", ...base, ...x }], adminCookie);
      const before = JSON.stringify(await q("select * from mock_interview_config where id = 'app'"));
      const tries = [
        await save({ services: withSarvam({ voices: [] }) }),
        await save({ services: withSarvam({ voices: ["zarina", "simran"] }) }),
        await save({ services: withSarvam({ voices: ["zarina", "shubh", "anisha"] }) }),
        await save({ services: withSarvam({ id: "goonj" }) }),
        await save({ services: [base.services[1], base.services[1], base.services[2]] }),
        await save({ services: base.services.slice(1) }),
        await save({ services: base.services.map((s) => ({ ...s, on: false })) }),
        await save({ interviewers: { "HR interview": "robot" } }),
        await save({ silenceSec: 0 }),
        await save({ services: withSarvam({ sound: { ...V.SOUND_DEFAULTS, pace: 9 } }) }),
        await action("saveModuleSettingsAction", [{ section: "talk", ...base }], userCookie),
      ];
      const untouched = JSON.stringify(await q("select * from mock_interview_config where id = 'app'")) === before;
      check("S8", "a service without a woman and a man, an unknown or missing one, none on, odd timing or an odd sound is refused, and only an admin can save", tries.every((t) => (t.value as { ok?: boolean })?.ok !== true) && untouched, tries.map((t) => String((t.value as { error?: string })?.error ?? t.status).slice(0, 24)).join(" | "));

      const shown = V.INTERVIEWER_VOICES.map((v) => v.name).join(" ");
      check(
        "S5",
        "every service starts with a woman and a man, and no maker or model name is shown",
        V.VOICE_PROVIDERS.every((p) => !V.serviceError(V.startService(p.id)) && p.starts.every((id) => V.interviewerVoice(id)?.provider === p.id)) && !/microsoft|google|kokoro|goonj|sarvam|bulbul|murf|falcon|gnani|timbre/i.test(shown) && new Set(V.INTERVIEWER_VOICES.map((v) => v.id)).size === V.INTERVIEWER_VOICES.length,
        shown,
      );
    }

    /* ---- Y: a paid voice service (lib/mock-interviews/voice-service.ts). Never the real one. ---- */
    {
      const V = await import("../../lib/mock-interviews/voices.ts");
      const VS = await import("../../lib/mock-interviews/voice-service.ts");
      const keysBefore = await q<Row>("select * from voice_provider_keys");
      const [talkBefore] = await q<Row>("select talk_on, voice_services, interviewer_by_kind from mock_interview_config where id = 'app'");
      const zarina = V.interviewerVoice("zarina")!;
      const FAKE = "sk_sec_test_voice_key_not_real_7788";
      try {
        const asUser = [await action("saveVoiceKeyAction", [{ provider: "sarvam", key: FAKE, pricePer1kPaise: 200 }], userCookie), await action("removeVoiceKeyAction", ["sarvam"], userCookie)];
        const short = await action("saveVoiceKeyAction", [{ provider: "sarvam", key: "too-short", pricePer1kPaise: 200 }], adminCookie);
        const unknown = await action("saveVoiceKeyAction", [{ provider: "goonj", key: FAKE, pricePer1kPaise: 200 }], adminCookie);
        const same = JSON.stringify(await q("select * from voice_provider_keys")) === JSON.stringify(keysBefore);
        check("Y1", "only an admin can save or remove a voice key, and an odd one is refused", [...asUser, short, unknown].every((r) => (r.value as { ok?: boolean })?.ok !== true) && same);

        await q("delete from voice_provider_keys");
        voiceStatus = 403;
        const bad = await VS.saveVoiceKey("sarvam", { key: FAKE, pricePer1kPaise: 200 }, u.id);
        const none = !(await VS.hasVoiceKey("sarvam"));
        voiceStatus = 200;
        const good = await VS.saveVoiceKey("sarvam", { key: FAKE, pricePer1kPaise: 200 }, u.id);
        const [storedKey] = await q<{ key_ciphertext: string; key_last4: string }>("select key_ciphertext, key_last4 from voice_provider_keys");
        check("Y2", "a key the service refuses isn't stored; a working one is stored encrypted", !bad.ok && none && good.ok && !storedKey.key_ciphertext.includes(FAKE) && decryptSecret(storedKey.key_ciphertext) === FAKE && storedKey.key_last4 === "7788");

        // Spoken with the service; the route must refuse all of these before asking it for anything.
        /** Conversation mode on, with these services in this order and everything else as it starts. */
        const talkWith = (...ids: string[]): (typeof V)["TALK_DEFAULTS"] => ({
          ...V.TALK_DEFAULTS,
          on: true,
          services: [...ids.map((id) => ({ ...V.startService(id as "murf"), on: true })), ...V.VOICE_PROVIDERS.filter((p) => !ids.includes(p.id)).map((p) => ({ ...V.startService(p.id), on: false }))] as (typeof V)["TALK_DEFAULTS"]["services"],
        });
        const onlySarvam = talkWith("sarvam");
        const stored = async (t: (typeof V)["TALK_DEFAULTS"]) => q("update mock_interview_config set talk_on = true, voice_services = $1, interviewer_by_kind = $2 where id = 'app'", [JSON.stringify(t.services), JSON.stringify(t.interviewers)]);
        await stored(onlySarvam);
        const say = async (id: string, seq: number, sender: string, text: string) =>
          (await q<{ id: string }>("insert into ai_interview_messages (interview_id, seq, sender, kind, text) values ($1, $2, $3, $4, $5) returning id", [id, seq, sender, sender === "ai" ? "question" : "answer", text]))[0].id;
        const TEXT = "Your résumé mentions a budget of 4 crore. How did you resume the project after the delay?";
        const mine = await insertInterview(u.id, MARK, "completed");
        const ask = await say(mine, 1, "ai", TEXT);
        const answer = await say(mine, 2, "candidate", "My own answer, which is never spoken.");
        const theirs = await insertInterview(other.id, OTHER_MARK, "completed");
        const theirAsk = await say(theirs, 1, "ai", TEXT);
        const send = async (body: object, headers: Record<string, string> = { cookie: userCookie }) =>
          (await realFetch(`${APP}/api/mock-interviews/voice`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) })).status;
        const got = [
          await send({ interview: mine, message: ask }, {}),
          await send({ interview: mine, message: ask }, { cookie: userCookie, origin: "https://evil.example" }),
          await send({ voice: "zarina", text: "Say anything I like" }),
          await send({ interview: theirs, message: theirAsk }),
          await send({ interview: mine, message: theirAsk }),
          await send({ interview: mine, message: answer }),
          await send({ interview: theirs, sample: "hello" }),
          await send({ voice: "simran", sample: "question", sound: V.SOUND_DEFAULTS }),
        ];
        check("Y3", "the voice route speaks only the interviewer's words in your own interview, and only admins hear a voice they name", got.join() === "401,403,400,404,404,404,404,404", got.join(" / "));

        voiceCalls.length = 0;
        const parts = (await Promise.all((await VS.speakMessage(u.id, mine, ask, onlySarvam)) ?? [])).length;
        await sleep(300);
        const [cost] = await q<{ voice_chars: number; ai_cost_paise: number }>("select voice_chars, ai_cost_paise from ai_interviews where id = $1", [mine]);
        const [row] = await q<{ n: number; cost: number }>("select count(*)::int n, sum(cost_paise)::float8 cost from ai_usage_log where feature = 'interview_voice' and provider = 'sarvam' and ok and user_id = $1 and created_at >= $2 and interview_id = $3 and chars = $4", [u.id, startedAt, mine, TEXT.length - 1]);
        // The space between its two parts isn't sent, so it isn't charged.
        const want = ((TEXT.length - 1) / 1000) * 200;
        const near = (n: number) => Math.abs(n - want) < 1;
        check(
          "Y4",
          "a question is spoken in two parts, with résumé respelled and the verb left alone, and its cost is recorded",
          parts === 2 && voiceCalls.map((c) => c.text).join(" ") === TEXT.replace("résumé", "rezumé") && voiceCalls.every((c) => c.auth === FAKE) && cost.voice_chars === TEXT.length - 1 && near(cost.ai_cost_paise) && row.n === 1 && near(row.cost),
          `${cost.voice_chars} characters, ${Number(cost.ai_cost_paise).toFixed(1)} paise`,
        );

        const sound = { pace: 1.2, loudness: 1.5, pitch: -0.2, rate: 24000, codec: "aac", bitrate: "64k" } as const;
        voiceCalls.length = 0;
        const low = await VS.speakSample(zarina, "hello", sound);
        const high = await VS.speakSample(zarina, "hello", { ...sound, rate: 48000 });
        const [a, b] = voiceCalls;
        const same48 = a.body.pace === 1.2 && a.body.loudness === 1.5 && a.body.pitch === -0.2 && a.body.output_audio_codec === "aac" && b.body.loudness === 1.5 && b.body.speech_sample_rate === 48000;
        const tries = [];
        for (const x of [{ pace: 2.1 }, { loudness: 0 }, { pitch: 0.6 }, { rate: 12345 }, { codec: "mulaw" }, { bitrate: "999k" }, { codec: "opus", rate: 22050 }])
          tries.push(await action("saveModuleSettingsAction", [{ section: "talk", ...onlySarvam, services: onlySarvam.services.map((s) => (s.id === "sarvam" ? { ...s, sound: { ...V.SOUND_DEFAULTS, ...x } } : s)) }], adminCookie));
        check(
          "Y7",
          "every voice setting reaches the service, bitrate only where it counts, and one it would refuse can't be saved",
          low?.audio.toString() === "sound" && high?.audio.toString() === "sound" && same48 && a.url.endsWith("/stream") && a.body.output_audio_bitrate === "64k" && !b.url.endsWith("/stream") && b.body.output_audio_bitrate === undefined && tries.every((t) => (t.value as { ok?: boolean })?.ok === false),
          tries.map((t) => String((t.value as { error?: string })?.error ?? t.status).slice(0, 22)).join(" | "),
        );

        // 15 minutes × 500 characters.
        await q("update ai_interviews set voice_chars = 7490 where id = $1", [mine]);
        voiceCalls.length = 0;
        const over = await VS.speakMessage(u.id, mine, ask, onlySarvam);
        const others = await VS.speakMessage(u.id, theirs, theirAsk, onlySarvam);
        check("Y5", "an interview can't use more than its share of the voice, and nobody else's is spoken", over === null && others === null && voiceCalls.length === 0);

        // Out of credit. alert_at is set so this run never emails the admins.
        await q("update ai_interviews set voice_chars = 0, voice_missed = 0 where id = $1", [mine]);
        await q("update voice_provider_keys set failing_at = null, failing_reason = null, alert_at = now()");
        voiceStatus = 402;
        const broken = await VS.speakMessage(u.id, mine, ask, onlySarvam);
        await Promise.allSettled(broken ?? []);
        await sleep(400);
        const trouble = await VS.voiceTrouble(onlySarvam);
        const [hurt] = await q<{ voice_missed: number; voice_chars: number; noted: number }>(
          "select voice_missed, voice_chars, (select count(*)::int from ai_interview_events e where e.interview_id = i.id and e.kind = 'voice_missed' and e.detail like '%out of credit%') noted from ai_interviews i where id = $1",
          [mine],
        );
        voiceStatus = 200;
        await Promise.allSettled((await VS.speakMessage(u.id, mine, ask, onlySarvam)) ?? []);
        await sleep(400);
        check(
          "Y8",
          "a voice out of credit raises the alert, marks the interview, charges nothing, and clears once it speaks again",
          trouble?.failing[0].reason === "http_402" && trouble.instead === null && hurt.voice_missed === 1 && hurt.voice_chars === 0 && hurt.noted === 1 && (await VS.voiceTrouble(onlySarvam)) === null,
          `${trouble?.failing[0].reason} / missed ${hurt.voice_missed} / characters ${hurt.voice_chars}`,
        );

        /* Who speaks: admin's order, at random inside a service, and the next service when one fails. */
        const keyed = [await VS.saveVoiceKey("murf", { key: FAKE, pricePer1kPaise: 93 }, u.id), await VS.saveVoiceKey("gnani", { key: FAKE, pricePer1kPaise: 180 }, u.id)];
        await q("update voice_provider_keys set alert_at = now()");
        check("Y9", "Murf and Gnani keys are tried on their own service, with the key in its own header", keyed.every((r) => r.ok) && voiceCalls.slice(-2).map((c) => new URL(c.url).hostname).join() === "in.api.murf.ai,api.vachana.ai" && voiceCalls.slice(-2).every((c) => c.auth === FAKE));

        const all3 = talkWith("murf", "sarvam", "gnani");
        await stored(all3);
        const voiceOf = async (id: string) => V.interviewerVoice((await q<{ voice_id: string | null }>("select voice_id from ai_interviews where id = $1", [id]))[0].voice_id);
        // The interviews the checks above spoke don't count as "last time".
        await q("update ai_interviews set voice_id = null where user_id = $1", [u.id]);
        const fresh = await insertInterview(u.id, MARK, "ready");
        const kind = (await q<{ category: string }>("select category from ai_interviews where id = $1", [fresh]))[0].category;
        const got9: Record<string, number> = {};
        for (let n = 0; n < 80; n++) {
          await q("update ai_interviews set voice_id = null where id = $1", [fresh]);
          const name = await VS.interviewerName(u.id, fresh, all3);
          got9[name ?? "none"] = (got9[name ?? "none"] ?? 0) + 1;
        }
        check("Y10", "a new interview gets one of the first service's voices at random, and every one of them is used", Object.keys(got9).sort().join() === "Anisha,Kavya,Nimisha,Pranav,Samar", JSON.stringify(got9));

        const asked = { ...all3, interviewers: { [kind]: "woman" as const } };
        const names = new Set<string>();
        for (let n = 0; n < 30; n++) {
          await q("update ai_interviews set voice_id = null where id = $1", [fresh]);
          names.add((await VS.interviewerName(u.id, fresh, asked))!);
        }
        await q("update ai_interviews set voice_id = 'kavya', started_at = now() where id = $1", [mine]);
        const notAgain = new Set<string>();
        for (let n = 0; n < 30; n++) {
          await q("update ai_interviews set voice_id = null where id = $1", [fresh]);
          notAgain.add((await VS.interviewerName(u.id, fresh, asked))!);
        }
        const twice = [await VS.interviewerName(u.id, fresh, asked), await VS.interviewerName(u.id, fresh, asked), (await voiceOf(fresh))!.name];
        check("Y11", "a kind set to Woman only gets women, not the voice from last time, and the interview keeps the one it got", [...names].sort().join() === "Anisha,Kavya,Nimisha" && [...notAgain].sort().join() === "Anisha,Nimisha" && new Set(twice).size === 1 && (await VS.interviewerName(other.id, fresh, asked)) === null, [...names, "/", ...notAgain].join(" "));

        // Murf is down: the same kind of voice from Sarvam takes over, for good.
        await q("update ai_interviews set voice_id = 'samar', voice_chars = 0, voice_missed = 0, voice_cost_paise = 0, question_plan = '[{\"question\":\"x\"}]' where id = $1", [mine]);
        voiceDown.murf = 500;
        voiceCalls.length = 0;
        const moved = await Promise.all((await VS.speakMessage(u.id, mine, ask, all3)) ?? []);
        await sleep(400);
        const after = await voiceOf(mine);
        voiceDown.murf = 0;
        voiceCalls.length = 0;
        await Promise.all((await VS.speakMessage(u.id, mine, ask, all3)) ?? []);
        await sleep(400);
        const stays = voiceCalls.every((c) => c.url.includes("sarvam")) && voiceCalls.length === 2;
        const [sum] = await q<{ voice_missed: number; voice_cost_paise: number; noted: number }>("select voice_missed, voice_cost_paise, (select count(*)::int from ai_interview_events e where e.interview_id = i.id and e.kind = 'voice_changed' and e.detail like 'Shubh (Sarvam) took over from Samar: Murf failed%') noted from ai_interviews i where id = $1", [mine]);
        check(
          "Y12",
          "when a service fails, a voice like it from the next one says the message, stays on, is charged at its own price, and the event log says so",
          moved.length === 2 && after?.id === "shubh" && stays && sum.voice_missed === 0 && sum.noted === 1 && Math.abs(Number(sum.voice_cost_paise) - 2 * want) < 1,
          `${after?.name}, ${Number(sum.voice_cost_paise).toFixed(1)} paise`,
        );

        // Refused for credit: left alone at once, so the next interview starts with Sarvam, and the dashboard says who speaks.
        voiceDown.murf = 402;
        await q("update ai_interviews set voice_id = 'anisha' where id = $1", [mine]);
        await Promise.all((await VS.speakMessage(u.id, mine, ask, all3)) ?? []);
        await sleep(400);
        await q("update ai_interviews set voice_id = null where id = $1", [fresh]);
        await VS.interviewerName(u.id, fresh, all3);
        const next = await voiceOf(fresh);
        const said = await VS.voiceTrouble(all3);
        voiceDown.murf = 0;
        await VS.speakSample(V.interviewerVoice("anisha")!, "question", V.PROVIDER_SOUNDS.murf);
        await sleep(300);
        await q("update ai_interviews set voice_id = null where id = $1", [fresh]);
        await VS.interviewerName(u.id, fresh, all3);
        check("Y13", "a service out of credit is skipped at once, the dashboard names it and who speaks instead, and admin's Listen brings it back", next?.provider === "sarvam" && said?.failing.map((x) => `${x.name} ${x.reason}`).join() === "Murf http_402" && said.instead === "Sarvam" && (await voiceOf(fresh))?.provider === "murf" && (await VS.voiceTrouble(all3)) === null);

        // All down: the browser's own voice, and nothing is charged.
        voiceDown.murf = voiceDown.gnani = voiceStatus = 500;
        await q("update ai_interviews set voice_id = 'anisha', voice_chars = 0, voice_missed = 0 where id = $1", [mine]);
        const none3 = await Promise.allSettled((await VS.speakMessage(u.id, mine, ask, all3)) ?? []);
        await sleep(400);
        const [silent] = await q<{ voice_missed: number; voice_chars: number }>("select voice_missed, voice_chars from ai_interviews where id = $1", [mine]);
        voiceDown.murf = voiceDown.gnani = 0;
        voiceStatus = 200;
        check("Y14", "with every service down the browser's own voice speaks once for the message, and no characters count", none3.length === 2 && none3.every((x) => x.status === "rejected") && silent.voice_missed === 1 && silent.voice_chars === 0);

        // Gnani answers one request at a time on our account, and takes other speeds for each model.
        voiceMost.gnani = 0;
        voiceCalls.length = 0;
        await q("update ai_interviews set voice_id = null where id = $1", [mine]);
        const onlyGnani = talkWith("gnani");
        const many = await Promise.all(Array.from({ length: 4 }, async () => Promise.all((await VS.speakMessage(u.id, mine, ask, onlyGnani)) ?? [])));
        const quick = { speed: "faster", loudness: 1.5 } as const;
        const [p, s25] = [await VS.speakSample(V.interviewerVoice("priya")!, "question", quick), await VS.speakSample(V.interviewerVoice("shlok")!, "question", quick)];
        check("Y15", "Gnani gets one request at a time, its own speeds, and a loudness the browser applies", many.every((x) => x.length === 2) && voiceMost.gnani === 1 && voiceCalls.slice(-2).map((c) => c.body.speed).join() === "1.2,1.15" && p?.gain === 3.36 && s25?.gain === 0.99, `at once ${voiceMost.gnani}`);
        await sleep(300);
        await stored(onlySarvam);

        const leaks: string[] = [];
        for (const [who, p] of [["admin", "/jmp-admin/mock-interviews/settings?section=talk"], ["user", "/mock-interviews/ai"]] as const) {
          const r = await page(p, who === "admin" ? adminCookie : userCookie);
          if (r.html.includes(FAKE) || r.html.includes(storedKey.key_ciphertext) || (who === "user" && /sarvam|bulbul|murf|gnani/i.test(r.html))) leaks.push(p);
        }
        const policy = (await page("/privacy", "")).html;
        check("Y6", "the voice key is in no page, and the Privacy Policy says the interviewer's words go to a voice company", leaks.length === 0 && /company that turns them into speech/.test(policy), leaks.join(", "));
      } finally {
        voiceStatus = 200;
        voiceDown.murf = voiceDown.gnani = 0;
        await q("delete from voice_provider_keys");
        for (const k of keysBefore)
          await q(`insert into voice_provider_keys (${Object.keys(k).join(", ")}) values (${Object.keys(k).map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(k));
        await q("update mock_interview_config set talk_on = $1, voice_services = $2, interviewer_by_kind = $3 where id = 'app'", [talkBefore.talk_on, JSON.stringify(talkBefore.voice_services), JSON.stringify(talkBefore.interviewer_by_kind)]);
      }
    }

    /* ---- X: admin's page for one interview ---- */
    {
      const AD = await import("../../lib/mock-interviews/admin-data.ts");
      const { costOf, profitOf } = await import("../../lib/mock-interviews/admin-model.ts");
      const [admin] = await q<{ id: string }>(`select id from "user" where email = $1`, [ADMIN.email]);
      const SECRET = "Zebra lighthouse forty two.";
      const extra = { started_at: new Date(Date.now() - 600_000), ended_at: new Date(), active_seconds: 300, voice_chars: 2000, voice_cost_paise: 400, ai_cost_paise: 450, tokens_in: 100, tokens_out: 50 };
      const id = await insertInterview(other.id, OTHER_MARK, "in_progress", { ...extra, ended_at: null, last_active_at: new Date() });
      await q("insert into ai_interview_messages (interview_id, seq, sender, kind, text, spoken) values ($1, 1, 'ai', 'question', 'One two three.', false), ($1, 2, 'candidate', 'answer', $2, true)", [id, SECRET]);
      for (const [feature, provider, chars, cost] of [["interview_plan", "openai", 0, 20], ["interview_turn", "openai", 0, 30], ["interview_voice", "sarvam", 2000, 400]])
        await q("insert into ai_usage_log (feature, key_kind, user_id, provider, model, ok, cost_paise, chars, interview_id) values ($1, 'module', $2, $3, 'sec-model', true, $4, $5, $6)", [feature, other.id, provider, cost, chars, id]);

      const running = await AD.loadAdminSession(admin.id, id);
      const views = async () => (await q<{ n: number }>("select count(*)::int n from ai_interview_events where interview_id = $1 and kind = 'admin_view'", [id]))[0].n;
      const quiet = running && !running.over && !running.messages.length && !running.report && !running.resumeText && !JSON.stringify(running).includes(SECRET) && (await views()) === 0;
      await q("update ai_interviews set status = 'completed', ended_at = now() where id = $1", [id]);
      const done = await AD.loadAdminSession(admin.id, id);
      await AD.loadAdminSession(admin.id, id);
      check("X1", "admin reads an interview only once it's over, and the look is recorded once", !!quiet && !!done?.over && done.messages.length === 2 && done.resumeText === RESUME && (await views()) === 1);

      const paths = [`/jmp-admin/mock-interviews/ai/${id}`, "/jmp-admin/mock-interviews/ai"];
      const seen = (await Promise.all([userCookie, ""].flatMap((c) => paths.map((p) => page(p, c))))).filter((r) => r.html.includes(OTHER_MARK) || r.html.includes(SECRET));
      const asAdmin = await page(paths[0], adminCookie);
      check("X2", "a candidate or a signed-out visitor can't open admin's interview pages; an admin can", seen.length === 0 && asAdmin.status === 200 && asAdmin.html.includes(SECRET), `admin ${asAdmin.status}`);

      const s = done!.session;
      const steps = done!.steps.reduce((n, x) => n + x.paise, 0);
      check(
        "X3",
        "words, characters, the voice's GST and the cost by step add up",
        s.said.interviewer.words === 3 && s.said.interviewer.chars === 14 && s.said.candidate.words === 4 && s.said.candidate.chars === SECRET.length && s.spoken && s.aiPaise === 50 && s.voice.paise === 400 && s.voice.gstPaise === 72 && costOf(s) === 522 && steps + s.voice.gstPaise === costOf(s) && done!.steps.some((x) => x.voiceBy === "Sarvam" && x.chars === 2000) && done!.voice === null,
        `cost ${costOf(s)} paise`,
      );

      // Income: nothing is known for a plan, nothing came in for a free one, and a paid one counts before GST.
      const freeId = await insertInterview(other.id, OTHER_MARK, "completed", { ...extra, coverage: "free" });
      const paidId = await insertInterview(other.id, OTHER_MARK, "completed", { ...extra, coverage: "paid", price_full_paise: 4000, price_paise: 3000 });
      const [free, paid] = [await AD.loadAdminSession(admin.id, freeId), await AD.loadAdminSession(admin.id, paidId)];
      check("X4", "profit is income less the AI, the voice and its GST, and plan interviews claim none", profitOf(s) === null && profitOf(free!.session) === -522 && profitOf(paid!.session) === 3000 - 522);

      const use = (await AD.loadVoiceUse()).filter((v) => !v.sample).reduce((n, v) => n + v.chars, 0);
      const [{ n: logged }] = await q<{ n: number }>("select coalesce(sum(chars), 0)::int n from ai_usage_log where feature = 'interview_voice'");
      check("X5", "the voice check counts every character in the log", use === logged && use >= 2000, `${use}`);
      await q("delete from ai_usage_log where interview_id = $1", [id]);
    }

    /* ---- M: spoken answers are scored fairly (V12) ---- */
    {
      const P = await import("../../lib/mock-interviews/prompts.ts");
      const heard = "i kept one dependence a map for all three teams and review risk every week";
      const right = "I kept one dependency map for all three teams and reviewed risk every week.";
      const tries: [string, boolean][] = [
        [right, true],
        [`${right} I also built a forecast model, trained the managers and cut costs by ten percent in a year.`, false],
        ["A strong leader aligns people early, communicates often and removes blockers before they become delays.", false],
        ["I kept a map.", false],
        ["", false],
      ];
      const off = tries.filter(([t, ok]) => P.sameAnswer(heard, t) !== ok).map(([t]) => t.slice(0, 30));
      check("M1", "a spoken answer is only corrected, never extended, rewritten or cut", off.length === 0, off.join(" | "));

      const spokenId = await insertInterview(u.id, MARK, "completed", { started_at: new Date(Date.now() - 20 * 60_000), ended_at: new Date(), active_seconds: 900 });
      await q(
        `insert into ai_interview_messages (interview_id, seq, sender, kind, question_no, text, spoken) values
           ($1, 1, 'ai', 'question', 1, 'How did you manage risk?', false),
           ($1, 2, 'candidate', 'answer', null, $2, true),
           ($1, 3, 'ai', 'follow_up', null, 'And then?', false),
           ($1, 4, 'candidate', 'answer', null, 'I typed this one.', false)`,
        [spokenId, heard],
      );
      const from = aiCalls.length;
      aiReplies.push(JSON.stringify({ answers: [{ no: 1, text: right }] }), JSON.stringify(good));
      const scored = await evaluateInterview(spokenId);
      const [fix, report] = [aiCalls[from]?.body ?? "", aiCalls[from + 1]?.body ?? ""];
      const [kept] = await q<{ text: string }>("select text from ai_interview_messages where interview_id = $1 and seq = 2", [spokenId]);
      check(
        "M2",
        "the report reads the corrected words, marked as spoken; what the candidate sent stays as it was, and typed answers aren't touched",
        scored && aiCalls.length - from === 2 && fix.includes("Answer 1 (spoken)") && !fix.includes("Answer 2") && report.includes(`Candidate (spoken): ${right}`) && report.includes("Candidate: I typed this one.") && kept.text === heard,
      );

      const live = await insertInterview(u.id, MARK, "in_progress", { started_at: new Date(), last_active_at: new Date(), question_plan: JSON.stringify([{ no: 1, question: "Q?", tip: "T" }, { no: 2, question: "Q2?", tip: "T" }]), questions_asked: 1 });
      await q("insert into ai_interview_messages (interview_id, seq, sender, kind, question_no, text) values ($1, 1, 'ai', 'question', 1, 'Q?')", [live]);
      const next = JSON.stringify({ reaction: "", action: "next_question", message: "Q2?" });
      aiReplies.push(next);
      await submitAnswer(u.id, live, "Said out loud.", true);
      aiReplies.push(JSON.stringify({ reaction: "", action: "close", message: "Any questions?" }));
      await submitAnswer(u.id, live, "Typed.");
      const flags = (await q<{ spoken: boolean }>("select spoken from ai_interview_messages where interview_id = $1 and sender = 'candidate' order by seq", [live])).map((x) => x.spoken).join();
      check("M3", "each answer remembers whether it was spoken or typed", flags === "true,false", flags);
    }

    /* ---- L: practice on the lead side (docs/lead-interview-link/roadmap.md) ---- */
    // Every dashboard page carries the user's leads, and G1 looks for MARK on the
    // Coming soon pages, so these leads carry LEAD_MARK instead (cleanup finds them by it).
    const newLead = async (userId: string, suffix: string, company: string) =>
      (
        await q<{ id: string }>(
          `insert into job_leads (user_id, linkedin_job_id, title, company, location, posted_relative, canonical_job_url, status)
           values ($1, $2, 'Lead check role', $3, 'Pune, India', 'today', 'https://example.com/check', 'interview') returning id`,
          [userId, `${LEAD_MARK}-${suffix}`, company],
        )
      )[0].id;
    const ownLead = await newLead(u.id, "own", "Check Co");
    const otherLead = await newLead(other.id, "other", "Elsewhere Ltd");
    {
      const label = "Lead check role at Check Co";
      const booked = await insertInterview(u.id, MARK, "ready", { lead_id: ownLead, lead_label: label });
      const paused = await insertInterview(u.id, MARK, "interrupted", { lead_id: ownLead, lead_label: label, started_at: new Date(Date.now() - 5 * 60_000) });
      await insertInterview(u.id, MARK, "expired", { lead_id: ownLead, lead_label: label });
      await insertInterview(u.id, MARK, "pending_payment", { lead_id: ownLead, lead_label: label });
      // The other account's interviews, one even pointing at our lead: never ours to see.
      await insertInterview(other.id, OTHER_MARK, "ready", { lead_id: ownLead, lead_label: label });
      await insertInterview(other.id, OTHER_MARK, "ready", { lead_id: otherLead, lead_label: "Other" });
      const mine = await leadPracticeFor(u.id);
      const runs = mine.byLead[ownLead] ?? [];
      const ids = runs.map((r) => r.id).sort();
      check(
        "L1",
        "a lead's practices are the user's own bookings for it, without unpaid or expired ones",
        mine.open && JSON.stringify(ids) === JSON.stringify([booked, paused].sort()) && !mine.byLead[otherLead],
        `${runs.length} runs: ${runs.map((r) => r.state).join(", ")}`,
      );
      const theirs = await leadPracticeFor(other.id);
      check("L2", "another account never sees this user's practices", !(theirs.byLead[ownLead] ?? []).some((r) => r.id === booked || r.id === paused) && !!theirs.byLead[otherLead]);
      const states = Object.fromEntries(runs.map((r) => [r.id, r.state]));
      check("L3", "booked and paused practices read as such, with no score", states[booked] === "booked" && states[paused] === "paused" && runs.every((r) => r.score === null));

      const run = (score: number, day: number) => ({ id: String(day), state: "completed" as const, difficulty: "Easy", durationMin: 15, date: `2026-11-${String(day).padStart(2, "0")}T10:00:00Z`, score, fixes: [] });
      const up = leadReadiness([run(60, 1), run(72, 2)]);
      const down = leadReadiness([run(80, 3), run(60, 1), run(70, 9)]);
      const one = leadReadiness([run(55, 4)]);
      check(
        "L4",
        "readiness is the latest score, with the change in percent from the one before",
        up.latest?.score === 72 && up.previous === 60 && up.changePct === 20 && down.latest?.score === 70 && down.previous === 80 && down.changePct === -13 && one.changePct === null && one.previous === null,
        `${up.changePct}%, ${down.changePct}%`,
      );

      // History and reports: the lead link, and the label once the lead is gone.
      const done = await insertInterview(u.id, MARK, "failed", { lead_id: ownLead, lead_label: label, started_at: new Date(Date.now() - 60 * 60_000), end_reason: "abandoned" });
      const withLead = (await listInterviews(u.id)).find((i) => i.id === done);
      await q("update ai_interviews set lead_id = null where id = $1", [done]);
      const gone = (await listInterviews(u.id)).find((i) => i.id === done);
      check(
        "L5",
        "history shows the lead it was for, and keeps the label (no link) once the lead is gone",
        withLead?.lead?.id === ownLead && withLead.lead.company === "Check Co" && gone?.lead?.id === null && gone.lead.label === label && gone.lead.company === "Check Co",
      );

      // Earlier checks may leave the plan ended (limited mode locks lead pages);
      // the user row is put back exactly at the end.
      await q(`update "user" set plan_expires_at = now() + interval '30 days' where id = $1`, [u.id]);
      const p = await page(`/leads/${ownLead}`, userCookie);
      const p2 = await page(`/leads/${otherLead}`, userCookie);
      check(
        "L6",
        "the lead page shows its practice panel; another user's lead shows nothing of theirs",
        p.status === 200 && p.html.includes(`id="practice-title"`) && p.html.includes("Start booked practice") && !p2.html.includes("Elsewhere Ltd"),
        `${p.status} / ${p2.status}`,
      );
    }

    /* ---- P: phases 3 and 4 of the lead ↔ interview link ---- */
    {
      const JD =
        "We are a leading bank building digital banking and payments products. You will manage stakeholders across lending and payments teams, run Agile sprints, track budgets and manage delivery risks. SQL dashboards are a plus.";
      await q("insert into job_lead_details (user_id, lead_id, jd_text) values ($1, $2, $3)", [u.id, ownLead, JD]);

      // Item 9: industry guess and topic suggestions.
      const kw = keywordTopics(JD, "Project management");
      check(
        "P1",
        "keyword matching picks topics the job description mentions; the industry guess needs a clear winner",
        kw.includes("Stakeholder management") && kw.includes("Agile and Scrum") && kw.length <= 6 && guessIndustry(JD) === "Banking and finance" && guessIndustry("A role in a team.") === null,
        kw.join(", "),
      );
      check(
        "P2",
        "an AI reply is cleaned into short, distinct topics; junk gives none",
        JSON.stringify(parseTopics('{"topics":["- SQL","sql","Stakeholder management","x","' + "y".repeat(60) + '"]}')) === '["SQL","Stakeholder management"]' &&
          parseTopics("not json").length === 0,
      );
      const callsBefore = aiCalls.length;
      aiReplies.push(JSON.stringify({ topics: ["Payments domain", "Risk management"] }));
      const viaAi = await suggestTopicsForLead(u.id, ownLead, "Project management");
      aiReplies.push("Sorry, no JSON here");
      const fallback = await suggestTopicsForLead(u.id, ownLead, "Project management");
      // Central AI: suggestions use the App AI key whenever one is set.
      const [{ key }] = await q<{ key: boolean }>("select exists (select 1 from ai_keys where area = 'app' and key_ciphertext is not null) key");
      check(
        "P3",
        "suggestions use the App AI key when there is one, and fall back to keywords when the reply is unusable",
        key
          ? viaAi.ok && viaAi.source === "ai" && viaAi.topics[0] === "Payments domain" && fallback.ok && fallback.source === "keywords" && aiCalls.length - callsBefore === 2
          : viaAi.ok && viaAi.source === "keywords" && aiCalls.length === callsBefore,
        key ? `${aiCalls.length - callsBefore} AI calls` : "no App AI key: keywords only, no AI call",
      );
      while (aiReplies.length) aiReplies.shift();
      const foreign = await suggestTopicsForLead(u.id, otherLead, "Coding");
      const viaHttp = await action("suggestTopicsAction", [otherLead, "Coding"], userCookie);
      check("P4", "suggestions refuse another user's lead", !foreign.ok && refused(viaHttp) && !val(viaHttp).includes("topics\":["));

      // Item 11: the company goes on the booking and into the prompts.
      // What a booking from this lead stores (the same material both booking and editing save).
      const parsedSetup = parseForm(form(setup({ leadId: ownLead })));
      const mat = "setup" in parsedSetup ? await material(u.id, parsedSetup.setup, null) : null;
      const company = mat && "company" in mat ? mat.company : null;
      const noLead = "setup" in parsedSetup ? await material(u.id, { ...parsedSetup.setup, leadId: null }, null) : null;
      check(
        "P5",
        "a booking from a lead keeps its company; the interviewer is told it, and nothing when there's none",
        company === "Check Co" && !!noLead && "company" in noLead && noLead.company === null &&
          companyNote("Check Co").includes("Check Co") && companyNote(NO_COMPANY) === "" &&
          materialBlock({ role: "PM", industry: "IT", category: CATEGORY, difficulty: "Easy", question_count: 5, topics: "", resume: "", job_description: "", career_profile: "", company: "Check Co" }).includes("Check Co"),
        `company ${company}`,
      );

      // Items 6 and 7: the practice to-do, the interview date and its reminder.
      await action("setLeadStatusAction", [ownLead, "applied", null, "Asia/Kolkata"], userCookie);
      await action("setLeadStatusAction", [ownLead, "interview", null, "Asia/Kolkata"], userCookie);
      await action("setLeadStatusAction", [ownLead, "applied", null, "Asia/Kolkata"], userCookie);
      await action("setLeadStatusAction", [ownLead, "interview", null, "Asia/Kolkata"], userCookie);
      const tasksOf = () => q<{ status: string; due_date: string | null; kind: string }>("select status, due_date::text, kind from tasks where job_id = $1 and kind = 'practice'", [ownLead]);
      const t1 = await tasksOf();
      check("P6", "moving a lead to Interview adds one practice to-do (never two)", t1.length === 1 && t1[0].status === "open" && t1[0].due_date === null, `${t1.length} to-dos`);

      const soon = new Date(Date.now() + 10 * 3_600_000);
      const past = await action("setInterviewDateAction", [{ leadId: ownLead, at: new Date(Date.now() - 3_600_000).toISOString(), timeZone: "Asia/Kolkata" }], userCookie);
      await action("setInterviewDateAction", [{ leadId: otherLead, at: soon.toISOString(), timeZone: "Asia/Kolkata" }], userCookie);
      const [otherRow] = await q<{ interview_at: Date | null }>("select interview_at from job_leads where id = $1", [otherLead]);
      const [afterPast] = await q<{ interview_at: Date | null }>("select interview_at from job_leads where id = $1", [ownLead]);
      await q("update job_leads set interview_reminded_at = now() where id = $1", [ownLead]);
      await action("setInterviewDateAction", [{ leadId: ownLead, at: soon.toISOString(), timeZone: "Asia/Kolkata" }], userCookie);
      const [own] = await q<{ interview_at: Date | null; interview_reminded_at: Date | null; updated_at: Date }>("select interview_at, interview_reminded_at, updated_at from job_leads where id = $1", [ownLead]);
      const t2 = await tasksOf();
      check(
        "P7",
        "an interview date in the past or on another user's lead is refused; a new date clears the reminder mark and dates the to-do",
        own.interview_at?.getTime() === soon.getTime() && own.interview_reminded_at === null && otherRow.interview_at === null &&
          afterPast.interview_at === null && t2[0]?.due_date === practiceDueDay(soon, "Asia/Kolkata"),
        `to-do due ${t2[0]?.due_date}; past attempt: ${val(past).slice(0, 50)}`,
      );

      const far = await newLead(u.id, "far", "Later Co");
      await q("update job_leads set interview_at = now() + interval '3 days' where id = $1", [far]);
      const before = own.updated_at.getTime();
      const sent1 = await sendInterviewReminders();
      const sent2 = await sendInterviewReminders();
      const notes = await q<{ href: string }>("select href from notifications where user_id = $1 and type = 'interview_soon' and created_at >= $2", [u.id, startedAt]);
      const [after] = await q<{ updated_at: Date; interview_reminded_at: Date | null }>("select updated_at, interview_reminded_at from job_leads where id = $1", [ownLead]);
      check(
        "P8",
        "a day before the interview the bell reminds once; further runs and later dates send nothing; the lead isn't marked active",
        sent1 >= 1 && sent2 === 0 && notes.length === 1 && notes[0].href === `/leads/${ownLead}` && !!after.interview_reminded_at && after.updated_at.getTime() === before,
        `${sent1} then ${sent2}`,
      );

      await closePracticeTasks(other.id, ownLead);
      const t3 = await tasksOf();
      await closePracticeTasks(u.id, ownLead);
      const t4 = await tasksOf();
      check("P9", "a scored practice closes the lead's practice to-do, only for its owner", t3[0]?.status === "open" && t4[0]?.status === "done");

      const lead = (over: Partial<JobLead>): JobLead => ({
        id: "x", title: "", company: "", location: "", remote: false, tags: [], postedRelative: "", canonicalJobUrl: "", linkedinJobId: "",
        status: "applied", source: "other" as JobLead["source"], origin: "manual", topChoice: false, capturedAt: "2026-01-01", lastActiveAt: "2026-01-01",
        contactCount: 0, hasDueReminder: false, hasOutreach: false, practiced: false, interviewAt: null, ...over,
      });
      const ahead = lead({ interviewAt: new Date(Date.now() + 86_400_000).toISOString() });
      const gone = lead({ interviewAt: new Date(Date.now() - 86_400_000).toISOString() });
      const [{ n: purgeable }] = await q<{ n: number }>(
        "select count(*)::int n from job_leads where id = $1 and (interview_at is null or interview_at <= now())",
        [far],
      );
      check(
        "P10",
        "an interview still ahead keeps a quiet lead from going stale or being cleaned up; once it passes, the usual rules apply",
        interviewAhead(ahead) && !isLeadStale(ahead, "2026-06-01") && staleWarning(ahead, 14, "2026-01-12") === null &&
          isLeadStale(gone, "2026-06-01") && isLeadStale(lead({}), "2026-06-01") && purgeable === 0,
      );
    }

    /* ---- the resume saved on a lead ---- */
    {
      const newResume = async (userId: string) =>
        (
          await q<{ id: string }>(
            `insert into resumes (user_id, label, file_name, file_type, size_kb, blob_url, resume_text)
             values ($1, 'Check resume', 'check.pdf', 'pdf', 1, $2, 'Check resume text') returning id`,
            [userId, `temp://${LEAD_MARK}`],
          )
        )[0].id;
      const mine = await newResume(u.id);
      const theirs = await newResume(other.id);
      const resumeOf = async (leadId: string) => (await q<{ resume_id: string | null }>("select resume_id from job_leads where id = $1", [leadId]))[0].resume_id;
      await action("setLeadResumeAction", [{ leadId: ownLead, resumeId: theirs }], userCookie);
      const afterTheirs = await resumeOf(ownLead);
      await action("setLeadResumeAction", [{ leadId: otherLead, resumeId: mine }], userCookie);
      const otherAfter = await resumeOf(otherLead);
      await action("setLeadResumeAction", [{ leadId: ownLead, resumeId: mine }], userCookie);
      const saved = await resumeOf(ownLead);
      await q("delete from resumes where id = $1", [mine]);
      const afterDelete = await resumeOf(ownLead);
      check(
        "P11",
        "a lead keeps the resume picked for it; another user's resume or lead is refused; deleting the resume clears it",
        afterTheirs === null && otherAfter === null && saved === mine && afterDelete === null,
        `${saved === mine ? "saved" : "not saved"}, after delete ${afterDelete}`,
      );

      // The prep page's Your setup card names what the booking really uses.
      const setJd = (userId: string, leadId: string, jd: string) =>
        q(
          "insert into job_lead_details (user_id, lead_id, jd_text) values ($1, $2, $3) on conflict (lead_id) do update set jd_text = excluded.jd_text",
          [userId, leadId, jd],
        );
      const ownJd = `Own lead text ${LEAD_MARK}: run delivery for the payments team.`;
      const secondJd = `Second lead text ${LEAD_MARK}: run delivery for the cards team.`;
      const goneJd = `Gone lead text ${LEAD_MARK}: run delivery for the loans team.`;
      const foreignJd = `Foreign lead text ${LEAD_MARK}: run delivery for the audit team.`;
      const secondLead = await newLead(u.id, "second", "Second Co");
      const goneLead = await newLead(u.id, "gone", "Gone Co");
      const bareLead = await newLead(u.id, "bare", "Bare Co"); // no job description row
      await setJd(u.id, ownLead, ownJd);
      await setJd(u.id, secondLead, `  ${secondJd}\n`); // the booking keeps the trimmed text
      await setJd(u.id, goneLead, goneJd);
      await setJd(other.id, otherLead, foreignJd);
      const renamed = await newResume(u.id);
      const goneResume = await newResume(u.id);
      await q("update resumes set label = 'Foreign resume' where id = $1", [theirs]);

      const savedAs = (id: string) => ({ resume_source: "saved", resume_id: id, resume_label: "Check resume" });
      const fromLead = (id: string, company: string, jd: string) => ({
        lead_id: id,
        lead_label: `Lead check role at ${company}`,
        job_description_source: "lead",
        job_description: jd,
      });
      const cases: { name: string; row: Row; resume: string; jd: string }[] = [
        { name: "pasted, general", row: {}, resume: "Pasted text", jd: "General preparation" },
        {
          name: "uploaded, pasted job description",
          row: { resume_source: "upload", resume_label: "my-cv.pdf", job_description_source: "paste", job_description: ownJd },
          resume: "my-cv.pdf (uploaded)",
          jd: "Pasted job description",
        },
        { name: "saved and renamed, lead", row: { ...savedAs(renamed), ...fromLead(ownLead, "Check Co", ownJd) }, resume: "Renamed resume", jd: "From your lead: Lead check role at Check Co" },
        { name: "another lead's text", row: fromLead(ownLead, "Check Co", secondJd), resume: "Pasted text", jd: "From your lead: Lead check role at Second Co" },
        { name: "lead's text edited since", row: fromLead(ownLead, "Check Co", "An older version of the text."), resume: "Pasted text", jd: "From your lead: Lead check role at Check Co" },
        { name: "lead's text removed since", row: fromLead(bareLead, "Bare Co", "The text it had at booking."), resume: "Pasted text", jd: "From your lead: Lead check role at Bare Co" },
        {
          name: "both deleted since",
          row: { ...savedAs(goneResume), ...fromLead(goneLead, "Gone Co", goneJd) },
          resume: "Check resume (deleted since)",
          jd: "From your lead: Lead check role at Gone Co (deleted since)",
        },
        {
          name: "another user's resume and lead",
          row: { ...savedAs(theirs), ...fromLead(otherLead, "My Co", foreignJd) },
          resume: "Check resume (deleted since)",
          jd: "From your lead: Lead check role at My Co (deleted since)",
        },
      ];
      const setupIds: string[] = [];
      for (const c of cases) setupIds.push(await insertInterview(u.id, MARK, "ready", c.row));
      await q("update resumes set label = 'Renamed resume' where id = $1", [renamed]);
      await q("delete from resumes where id = $1", [goneResume]);
      await q("delete from job_leads where id = $1", [goneLead]);
      const wrong: string[] = [];
      for (const [n, c] of cases.entries()) {
        const s = (await getBriefing(u.id, setupIds[n]))?.setup;
        if (s?.resume !== c.resume || s.jobDescription !== c.jd) wrong.push(`${c.name}: ${s?.resume} / ${s?.jobDescription}`);
      }
      check(
        "P12",
        "the prep page names the resume and job description a booking really uses, and never another user's",
        wrong.length === 0,
        wrong.join("; ") || `${cases.length} cases`,
      );
      await q("delete from resumes where blob_url = $1", [`temp://${LEAD_MARK}`]);
    }

    /* ---- F: the module key never reaches the browser ---- */
    {
      const clientFiles = [...walk("components"), ...walk("app")].filter((f) => /\.(tsx?|jsx?)$/.test(f) && /^["']use client["']/m.test(readFileSync(f, "utf8")));
      // Type-only imports are erased before the browser bundle, so they're fine.
      const SERVER = /^import (?!type\b)[^;]*from ["']@\/lib\/(ai|crypto|db|mock-interviews\/(config|engine|booking|prompts|data|speech)|payments\/[\w-]+)["']/m;
      const offenders = clientFiles.filter((f) => SERVER.test(readFileSync(f, "utf8")));
      const guarded = ["lib/mock-interviews/booking.ts", "lib/mock-interviews/engine.ts", "lib/mock-interviews/data.ts", "lib/mock-interviews/prompts.ts", "lib/ai.ts"].filter(
        (f) => !/^import ["']server-only["']/m.test(readFileSync(f, "utf8")),
      );
      check("F1", "no browser code imports the AI, key or interview server modules", offenders.length === 0 && guarded.length === 0, [...offenders, ...guarded.map((g) => `${g} lacks server-only`)].join(", ") || `${clientFiles.length} client files`);
    }
    {
      // Every central AI key (both areas, primary and backup), plain and encrypted.
      const saved = await q<{ c: string }>("select key_ciphertext c from ai_keys where key_ciphertext is not null");
      const needles = saved.flatMap(({ c }) => [c, decryptSecret(c)]).filter((s) => s.length > 8);
      const pages = [
        ["admin", "/jmp-admin/mock-interviews/settings?section=ai"],
        ["admin", "/jmp-admin/settings?section=ai"],
        ["admin", "/jmp-admin/mock-interviews/ai"],
        ["user", "/mock-interviews/ai"],
        ["user", "/mock-interviews/ai/new"],
        ["user", `/mock-interviews/ai/prepare/${ownReady.id}`],
      ] as const;
      const leaks: string[] = [];
      let settingsRendered = false;
      let settingsInfo = "";
      for (const [who, p] of pages) {
        const r = await page(p, who === "admin" ? adminCookie : userCookie);
        if (p.includes("/settings")) {
          settingsRendered = r.status === 200 && /Test key/.test(r.html);
          settingsInfo = `settings page ${r.status}${r.location ? ` → ${r.location}` : ""}`;
        }
        if (needles.some((n) => r.html.includes(n))) leaks.push(p);
      }
      const chunks = existsDir(".next/static") ? walk(".next/static").filter((f) => f.endsWith(".js")) : [];
      const inChunks = chunks.filter((f) => needles.some((n) => readFileSync(f, "utf8").includes(n)));
      check(
        "F2",
        "the saved key isn't in any admin or candidate page, or in browser scripts",
        needles.length > 0 && leaks.length === 0 && inChunks.length === 0 && settingsRendered,
        needles.length === 0 ? "no module key saved locally to look for" : [...leaks, ...inChunks].join(", ") || `${pages.length} pages, ${chunks.length} scripts${settingsRendered ? "" : `; ${settingsInfo} didn't render`}`,
      );
    }

    /* ---- G: Coming soon closes the feature, not just the menu ---- */
    await q("update mock_interview_config set ai_state = 'coming_soon' where id = 'app'");
    {
      const [done] = await q<{ id: string }>("select ai_interview_id id from interview_evaluations where user_id = $1 and status = 'submitted' limit 1", [u.id]);
      const open: string[] = [];
      for (const p of [
        "/mock-interviews/ai",
        "/mock-interviews/ai/new",
        `/mock-interviews/ai/prepare/${ownReady.id}`,
        `/mock-interviews/ai/session/${ownReady.id}`,
        "/mock-interviews/history",
        "/mock-interviews/performance",
        ...(done ? [`/mock-interviews/report/${done.id}`] : []),
      ]) {
        const r = await page(p, userCookie);
        if (!/Coming soon/i.test(r.html) || r.html.includes(MARK)) open.push(`${p} ${r.status}`);
      }
      check("G1", "Coming soon → every AI interview page shows Coming soon, not the feature", open.length === 0, open.join(", ") || "7 pages");
    }
    {
      const closed = await leadPracticeFor(u.id);
      const p = await page(`/leads/${ownLead}`, userCookie);
      check(
        "G3",
        "Coming soon → nothing practice-related on the lead side",
        !closed.open && Object.keys(closed.byLead).length === 0 && p.status === 200 && !p.html.includes(`id="practice-title"`) && !p.html.includes("Practice interview"),
      );
    }
    {
      const before = await rowOf(ownReady.id);
      const [{ n: countBefore }] = await q<{ n: number }>("select count(*)::int n from ai_interviews where user_id = $1", [u.id]);
      const results = [
        await formAction("bookAiInterviewAction", [], setup(), userCookie),
        await formAction("updateAiBookingAction", [ownReady.id], setup({ role: `${MARK} edited` }), userCookie),
        await action("startInterviewAction", [ownReady.id], userCookie),
        await action("interviewHeartbeatAction", [ownReady.id], userCookie),
        await action("answerInterviewAction", [ownReady.id, "An answer"], userCookie),
        await action("endInterviewAction", [ownReady.id], userCookie),
      ];
      const direct = await bookAiInterview(u.id, form(setup()));
      const after = await rowOf(ownReady.id);
      const [{ n: countAfter }] = await q<{ n: number }>("select count(*)::int n from ai_interviews where user_id = $1", [u.id]);
      check(
        "G2",
        "Coming soon → booking, editing and every interview action is refused",
        results.every(refused) && results.slice(0, 2).every((r) => val(r).includes("aren't open")) && !direct.ok && after.status === before.status && after.role === before.role && countAfter === countBefore,
        results.map((r) => val(r).slice(0, 36)).join(" | "),
      );
    }
    {
      // AI usage log (admin Monitoring → AI usage): every AI call this process
      // made went through the shared AI functions, so each left one row.
      const logged = await q<{ feature: string; key_kind: string; ok: boolean; tokens_in: number }>(
        "select feature, key_kind, ok, tokens_in from ai_usage_log where created_at >= $1 and feature not like 'interview_voice%' and user_id in ($2, $3)",
        [startedAt, u.id, other.id],
      );
      const unknown = logged.filter((r) => !isAiFeature(r.feature));
      const kinds = new Set(logged.map((r) => r.key_kind));
      check(
        "U1",
        "every AI call is logged once, with a known feature and whose key paid",
        logged.length === aiCalls.length + briefCalls.length && unknown.length === 0 && aiCalls.length > 0 && kinds.has("module") &&
          logged.some((r) => r.feature === "interview_report") && logged.some((r) => r.feature === "interview_brief") && logged.some((r) => r.ok && r.tokens_in === 1000),
        `${logged.length} rows for ${aiCalls.length + briefCalls.length} AI calls (${briefCalls.length} job briefs); keys ${[...kinds].join(", ")}${unknown.length ? `; unknown ${unknown.map((r) => r.feature).join(", ")}` : ""}`,
      );
      const [loose] = await q<{ n: number }>("select count(*)::int n from ai_usage_log where created_at >= $1 and feature in ('interview_plan', 'interview_turn', 'interview_report') and user_id in ($2, $3) and interview_id is null", [startedAt, u.id, other.id]);
      check("U3", "every AI call of an interview says which interview it was for", loose.n === 0, `${loose.n} without one`);
      const [cols] = await q<{ n: number }>(
        "select count(*)::int n from information_schema.columns where table_name = 'ai_usage_log' and column_name ~ '(prompt|reply|text|content|message)'",
      );
      check("U2", "the AI usage log has nowhere to keep a prompt or a reply", cols.n === 0);
    }
    {
      // A microphone=() header makes Chrome refuse speech to text without asking,
      // and links inside the app keep the first page's policy, so every page counts.
      const mic = await Promise.all(["/", "/login", "/mock-interviews/ai"].map(async (path) => (await fetch(`${APP}${path}`, { redirect: "manual" })).headers.get("permissions-policy") ?? ""));
      check("V1", "the mic is allowed for our own pages, and only ours", mic.every((h) => /microphone=\(self\)/.test(h)));
    }
    check("Z1", "nothing reached a real AI service or Razorpay", strayCalls.length === 0, strayCalls.join(", ") || "all outbound calls went to stand-ins");
  } finally {
    // ---- put everything back
    await restoreRow("mock_interview_config", "id", cfg);
    await restoreRow("payment_gateways", "id", gw);
    await restoreRow("plans", "id", freePlan);
    await restoreRow("user", "id", u);
    const ids = (await q<{ id: string }>("select id from ai_interviews where role in ($1, $2, $3)", [MARK, OTHER_MARK, `${MARK} edited`])).map((r) => r.id);
    const orders = (await q<{ id: string }>("select id from payment_orders where ai_interview_id = any($1::uuid[])", [ids])).map((r) => r.id);
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("set local session_replication_role = replica");
      const [inv] = (await client.query("select 1 from information_schema.columns where table_name = 'invoices' and column_name = 'order_id'")).rows;
      if (inv) await client.query("delete from invoices where order_id = any($1::uuid[])", [orders]);
      await client.query("delete from payment_orders where id = any($1::uuid[])", [orders]);
      // The invoice numbers those test orders took go back too.
      await client.query("delete from invoice_counters");
      for (const r of countersBefore) await client.query("insert into invoice_counters (series, last_seq, updated_at) values ($1, $2, $3)", [r.series, r.last_seq, r.updated_at]);
      await client.query("commit");
    } catch (err) {
      await client.query("rollback");
      console.error("cleanup of test payment orders failed:", err);
      failures++;
    } finally {
      client.release();
    }
    // The AI usage rows this run's stand-in calls made: its two accounts' and its own interviews', nobody else's.
    await q("delete from ai_usage_log where interview_id = any($1::uuid[]) or (created_at >= $2 and user_id in ($3, $4))", [ids, startedAt, u.id, other.id]);
    await q("delete from ai_interviews where id = any($1::uuid[])", [ids]);
    await q("delete from notifications where type = 'interview_soon' and created_at >= $1 and user_id in ($2, $3)", [startedAt, u.id, other.id]);
    await q("delete from job_leads where linkedin_job_id like $1", [`${LEAD_MARK}-%`]);
    if (!billingBefore) await q("delete from billing_profiles where user_id = $1", [u.id]);
    await q("delete from sent_email_log where sent_at >= $1 and to_address = $2 and template_key like 'mock_interview%'", [startedAt, u.email]);
    await q("delete from ai_usage_log where created_at >= $1 and user_id in ($2, $3)", [startedAt, u.id, other.id]);
    // The throwaway account last: what's left of it goes with it.
    await q(`delete from "user" where id = $1`, [other.id]);
    for (const id of tempPlanIds) await q("delete from plans where id = $1", [id]);

    await q("update interview_credits set used_at = null, used_by_interview_id = null where id = any($1::uuid[])", [ownCredits]);

    // ---- and prove it
    const [cfgNow] = await q("select * from mock_interview_config where id = 'app'");
    const [gwNow] = await q("select * from payment_gateways where id = 'razorpay'");
    const [uNow] = await q(`select * from "user" where id = $1`, [u.id]);
    const [freeNow] = await q("select * from plans where id = $1", [freePlan.id]);
    const same = (a: Row, b: Row) => JSON.stringify(a) === JSON.stringify(b);
    const [{ left }] = await q<{ left: number }>("select count(*)::int left from ai_interviews where role in ($1, $2)", [MARK, OTHER_MARK]);
    const [{ otherLeft }] = await q<{ otherLeft: number }>(`select count(*)::int "otherLeft" from "user" where id = $1`, [other.id]);
    check(
      "Z2",
      "everything changed was put back exactly, and test rows are gone",
      same(cfg, cfgNow) && same(gw, gwNow) && same(u, uNow) && same(freePlan, freeNow) && left === 0 && otherLeft === 0,
      [!same(cfg, cfgNow) && "module settings", !same(gw, gwNow) && "gateway", !same(u, uNow) && "ui-test", !same(freePlan, freeNow) && "Free plan", left && `${left} bookings`, otherLeft && "the throwaway account"].filter(Boolean).join(", ") || "settings, gateway, plan, account",
    );
  }
}

function existsDir(p: string) {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

main()
  .catch((err) => {
    console.error(err);
    failures++;
  })
  .finally(async () => {
    await pool.end();
    console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
    process.exit(failures ? 1 : 0);
  });
