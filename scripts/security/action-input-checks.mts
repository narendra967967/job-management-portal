// Server action input checks (security pentest round 2, R2-L3), run before a
// deploy, against the local dev server:
//
//   APP_URL=http://localhost:3000 node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/action-input-checks.mts
//
// An id that isn't an id, or a form action sent something that isn't a form,
// must get a clean refusal from the validation, never reach the database or
// crash the action. Signs in as the local test user and test admin; nothing it
// sends is valid, so nothing is changed.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import pg from "pg";
import { adminSignIn } from "./admin-sign-in.mts";

if (process.env.NODE_ENV === "production") {
  console.error("Run this against a local stack, not production.");
  process.exit(1);
}
const APP = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const MANIFEST = process.env.ACTION_MANIFEST ?? ".next/server/server-reference-manifest.json";

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(3)} ${name}${detail ? `  (${detail})` : ""}`);
}
const read = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

const userRes = await fetch(`${APP}/api/auth/sign-in/email`, {
  method: "POST",
  headers: { "content-type": "application/json", origin: APP, "x-real-ip": "10.9.8.1" },
  body: JSON.stringify({ email: process.env.LOCAL_TEST_EMAIL, password: process.env.LOCAL_TEST_PASSWORD }),
});
if (!userRes.ok) {
  console.error(`Sign-in as the local test user failed (${userRes.status}).`);
  process.exit(1);
}
const user = userRes.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const admin = await adminSignIn({
  app: APP,
  email: process.env.LOCAL_TEST_ADMIN_EMAIL ?? "",
  password: process.env.LOCAL_TEST_ADMIN_PASSWORD ?? "",
  query: (s, p) => pool.query(s, p),
  fetchFn: fetch,
  headers: { "x-real-ip": "10.9.8.2" },
});

// The dev server lists a page's actions once it has built that page.
for (const [p, c] of [["/settings", user], ["/leads", user], ["/contacts", user], ["/reminders", user], ["/todo", user], ["/mock-interviews/ai/new", user], ["/jmp-admin/popups", admin], ["/jmp-admin/popups/new", admin], ["/jmp-admin/referrals", admin], ["/jmp-admin/settings", admin], ["/jmp-admin/email-forwarding", admin]] as const)
  await fetch(`${APP}${p}`, { headers: { cookie: c } }).catch(() => null);

function actionIds() {
  const out = new Map<string, { id: string; page: string }>();
  for (const [id, e] of Object.entries((JSON.parse(read(MANIFEST)) as { node: Record<string, { workers: Record<string, unknown>; exportedName?: string }> }).node)) {
    const all = Object.keys(e.workers).filter((w) => w.startsWith("app/"));
    // A page with an id in its address: the editor's "new" one.
    const worker = (all.find((w) => !w.includes("[")) ?? all[0] ?? "").replace(/\[[^\]]+\]/g, "new");
    const page = ("/" + worker.replace(/^app\//, "").replace(/\/page$/, "").split("/").filter((s) => !/^\(.*\)$/.test(s)).join("/")).replace(/\/$/, "") || "/";
    if (e.exportedName && worker && !out.has(e.exportedName)) out.set(e.exportedName, { id, page });
  }
  return out;
}
const ids = actionIds();
/** What the action answered: its value, or the error it threw (development shows the message). */
async function call(name: string, args: unknown[], cookie: string): Promise<{ status: number; text: string }> {
  const a = ids.get(name);
  if (!a) return { status: 0, text: `not in the manifest` };
  const r = await fetch(`${APP}${a.page}`, { method: "POST", redirect: "manual", headers: { "next-action": a.id, accept: "text/x-component", origin: APP, cookie, "content-type": "text/plain;charset=UTF-8" }, body: JSON.stringify(args) });
  return { status: r.status, text: await r.text() };
}
const reachedDb = (t: string) => /invalid input syntax|uuid|syntax error|violates/i.test(t) && !/isn't there anymore/.test(t);
const crashed = (t: string) => /is not a function|Cannot read properties of (null|undefined)/.test(t);

/* ---- ids that aren't ids ---- */
const ID_ACTIONS: [string, (bad: string) => unknown[], "user" | "admin"][] = [
  ["undoAutoActionAction", (b) => [b], "user"],
  ["updateContactAction", (b) => [b, { name: "X" }], "user"],
  ["deleteContactAction", (b) => [b], "user"],
  ["deleteReminderAction", (b) => [b], "user"],
  ["completeTaskAction", (b) => [b], "user"],
  ["setDefaultResumeAction", (b) => [b], "user"],
  ["getResumeTextAction", (b) => [b], "user"],
  ["updateResumeTextAction", (b) => [b, "text"], "user"],
  ["getResumeFileAction", (b) => [b], "user"],
  ["renameResumeAction", (b) => [b, "Name"], "user"],
  ["deleteResumeAction", (b) => [b], "user"],
  ["generateSalaryInsightAction", (b) => [b], "user"],
  ["updateSenderAction", (b) => [b, {}], "admin"],
  ["setSenderEnabledAction", (b) => [b, true], "admin"],
  ["deleteSenderAction", (b) => [b], "admin"],
];
const bads = ["'", "x".repeat(200_000), "../../etc/passwd"];
const leaked: string[] = [];
const missing: string[] = [];
// The development server shows the refusal's text; a production build hides any
// thrown error's text (pentest R2-I4). So the proof that nothing reached the
// database is the database's own log: no id error in it while these calls ran.
const dbLogFrom = new Date(Date.now() - 1000).toISOString();
let shown = 0;
for (const [name, args, who] of ID_ACTIONS)
  for (const b of bads) {
    const r = await call(name, args(b), who === "user" ? user : admin);
    if (r.status === 0) missing.push(name);
    else if (reachedDb(r.text)) leaked.push(`${name}(${b.length > 20 ? "long" : b}) ${r.status}`);
    else if (/isn't there anymore/.test(r.text)) shown++;
  }
const dbLog = (() => {
  try {
    return execFileSync("docker", ["logs", "--since", dbLogFrom, process.env.DB_CONTAINER ?? "jmp-postgres"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  } catch (e) {
    // docker logs writes Postgres's output to stderr.
    const err = e as { stdout?: string; stderr?: string };
    return err.stderr || err.stdout ? `${err.stdout ?? ""}${err.stderr ?? ""}` : null;
  }
})();
const idErrors = dbLog === null ? null : dbLog.split("\n").filter((l) => /ERROR:.*(invalid input syntax for type uuid|value too long|invalid input value)/.test(l));
// On the dev server every reply must also say so; a production build may hide it.
// The production container for these checks runs on :3100; there, a thrown message is hidden but a
// returned one stays, so only the database log can prove nothing got through.
const dev = !/^https?:\/\/(127\.0\.0\.1|localhost):3100/.test(APP);
check(
  "I1",
  "an id that isn't an id is refused by the validation, never sent to the database",
  leaked.length === 0 && missing.length === 0 && (idErrors === null ? shown === ID_ACTIONS.length * bads.length : idErrors.length === 0) && (!dev || shown === ID_ACTIONS.length * bads.length),
  [...new Set(missing)].map((m) => `${m} not found`).concat(leaked).slice(0, 6).join(" | ") || `${ID_ACTIONS.length * bads.length} calls, ${shown} with the message, database log ${idErrors === null ? "not readable" : `${idErrors.length} id errors`}`,
);
const intake = read("actions/admin-email-intake.ts");
check("I2", "the one action that takes a user id (not a UUID) checks it as a user id", /resetForwarding\(parseInput\(zUserId, userId\)\)/.test(intake) && /export const zId = z\.string\(\)\.trim\(\)\.uuid\(/.test(read("lib/schemas.ts")));

/* ---- form actions sent something that isn't a form ---- */
const FORM_ACTIONS: [string, unknown[], "user" | "admin"][] = [
  ["savePopupAction", [null, "keep", "not a form"], "admin"],
  ["savePartnerPhotoAction", ["not a form"], "admin"],
  ["recordPayoutAction", ["not a form"], "admin"],
  ["savePayoutProofAction", [{ payoutId: "x" }], "admin"],
  ["uploadBrandingAction", [null], "admin"],
  ["bookAiInterviewAction", ["not a form"], "user"],
  ["updateAiBookingAction", ["00000000-0000-4000-8000-000000000000", null], "user"],
  ["extractLeadFromImageAction", [{}], "user"],
  ["uploadResumeAction", ["not a form"], "user"],
];
const broke: string[] = [];
for (const [name, args, who] of FORM_ACTIONS) {
  const r = await call(name, args, who === "user" ? user : admin);
  if (r.status === 0) broke.push(`${name} not found`);
  else if (crashed(r.text) || !/"ok":false/.test(r.text)) broke.push(`${name} ${r.status}${crashed(r.text) ? " crashed" : ""}`);
}
check("F1", "a form action sent JSON instead of a form refuses it cleanly", broke.length === 0, broke.slice(0, 6).join(" | ") || `${FORM_ACTIONS.length} actions`);
const partner = read("actions/partner-profile.ts");
check("F2", "the partner's photo action refuses a non-form too", /form instanceof FormData/.test(partner));

await pool.end();
console.log(failures ? `\n${failures} check(s) failed` : "\nAll action input checks passed");
process.exit(failures ? 1 : 0);
