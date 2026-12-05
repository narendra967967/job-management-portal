// Secret-in-page checks, run before a deploy. Run from the repo root against the
// local dev server (it must be running; this script never starts or stops it):
//
//   APP_URL=http://localhost:3000 node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/page-secret-checks.mts
//
// Why: in development React sends the resolved values of awaited server-side
// promises to the browser as debug info inside the page payload. A loader that
// selects a whole row therefore ships its *Ciphertext columns to the browser.
// Pages must select explicit columns and answer "is it saved" in SQL.
//
// The script signs in as the local admin and the local test user
// (LOCAL_TEST_* in .env.local), fetches each page PAGE_REPEAT times (default 10;
// the debug info doesn't show on every load) and fails if any saved secret, its
// ciphertext or its decrypted value (every *_ciphertext column in the database
// is read), or any non-empty "…Ciphertext" field
// appears in the HTML. Where SMTP, Amazon SES or reCAPTCHA has no secret saved,
// a made-up one is saved for the run and exactly the previous value is put back.
// Secret values are never printed, only the column they came from.
// Prints PASS/FAIL/SKIP per check and exits non-zero on any FAIL.

import pg from "pg";
import { adminSignIn } from "./admin-sign-in.mts";

if (process.env.NODE_ENV === "production") {
  console.error("Run this against a local stack, not production.");
  process.exit(1);
}

const APP = (process.env.APP_URL ?? "").replace(/\/$/, "");
if (!APP) {
  console.error("Set APP_URL (e.g. http://localhost:3000) to the running dev server.");
  process.exit(1);
}
const REPEAT = Math.max(1, Number(process.env.PAGE_REPEAT ?? 10));

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id} ${name}${detail ? `  (${detail})` : ""}`);
}

const { encryptSecret, decryptSecret } = await import("../../lib/crypto.ts");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

/* ---------------- made-up secrets where none is saved ---------------- */

// Built at run time so no secret-shaped literal sits in the repo.
const fake = (what: string) => ["PageCheck", what, "NotARealSecret", Date.now().toString(36)].join("-");
const restores: (() => Promise<unknown>)[] = [];

async function seedColumn(table: string, column: string, label: string) {
  const r = (await pool.query(`select ${column} as v from ${table} where id = 'app'`)).rows[0];
  if (!r) return console.log(`SKIP  seed ${label}: no ${table} row`);
  if (r.v !== null) return; // a real one is saved; it is checked as it is
  await pool.query(`update ${table} set ${column} = $1 where id = 'app'`, [encryptSecret(fake(label))]);
  restores.push(() => pool.query(`update ${table} set ${column} = null where id = 'app'`));
}

async function seedSes() {
  const r = (await pool.query(`select ses_secret_ciphertext as v from email_delivery where id = 'app'`)).rows[0];
  if (r && r.v !== null) return;
  if (!r) {
    // A row with only the secret: provider stays "smtp", so nothing sends through it.
    await pool.query(`insert into email_delivery (id, ses_secret_ciphertext) values ('app', $1)`, [encryptSecret(fake("ses"))]);
    restores.push(() => pool.query(`delete from email_delivery where id = 'app'`));
  } else {
    await pool.query(`update email_delivery set ses_secret_ciphertext = $1 where id = 'app'`, [encryptSecret(fake("ses"))]);
    restores.push(() => pool.query(`update email_delivery set ses_secret_ciphertext = null where id = 'app'`));
  }
}

/* ---------------- every saved secret, as it would appear in a page ---------------- */

type Secret = { label: string; values: string[] };

/** Every value in every *_ciphertext column the database has now, so a new
 *  secret column is covered without editing this script. */
async function savedSecrets(): Promise<Secret[]> {
  const cols = (
    await pool.query<{ t: string; c: string }>(`
      select table_name as t, column_name as c from information_schema.columns
      where table_schema = 'public' and column_name like '%\\_ciphertext' escape '\\'
      order by 1, 2`)
  ).rows;
  const out: Secret[] = [];
  for (const { t, c } of cols) {
    const rows = (await pool.query<{ v: string }>(`select "${c}" as v from "${t}" where "${c}" is not null limit 50`)).rows;
    for (const { v } of rows) out.push({ label: `${t}.${c}`, values: withPlain(v) });
  }
  return out;
}

/** The ciphertext, plus the decrypted value when it decrypts and is long enough not to match by chance. */
function withPlain(cipher: string): string[] {
  try {
    const plain = decryptSecret(cipher);
    return plain.length >= 8 ? [cipher, plain] : [cipher];
  } catch {
    return [cipher];
  }
}

/* ---------------- HTTP ---------------- */

async function signIn(path: string, email: string, password: string): Promise<string | null> {
  const res = await fetch(`${APP}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: APP },
    body: JSON.stringify({ email, password, rememberMe: false }),
  });
  if (!res.ok) return null;
  return res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}

async function signOut(path: string, cookie: string) {
  await fetch(`${APP}${path}`, { method: "POST", headers: { cookie, origin: APP } }).catch(() => undefined);
}

// Any "...Ciphertext" field with a value, as plain or escaped JSON inside the RSC payload.
const CIPHERTEXT_FIELD = /(\w*Ciphertext)\\*"\s*:\s*\\*"[^"\\]/g;

async function scan(id: string, page: string, cookie: string, secrets: Secret[]) {
  const found = new Set<string>();
  let status = 0;
  for (let i = 0; i < REPEAT; i++) {
    let html: string;
    try {
      // One retry: the dev server sometimes drops a connection while it recompiles.
      const get = () => fetch(`${APP}${page}`, { headers: cookie ? { cookie } : {}, redirect: "manual" });
      const res = await get().catch(get);
      status = res.status;
      html = await res.text();
    } catch (e) {
      check(id, `${page} loads`, false, e instanceof Error ? e.message : String(e));
      return 0;
    }
    for (const s of secrets) if (s.values.some((v) => html.includes(v))) found.add(s.label);
    for (const m of html.matchAll(CIPHERTEXT_FIELD)) found.add(`a "${m[1]}" field`);
  }
  check(id, `${page} carries no secret in ${REPEAT} loads`, found.size === 0 && status < 500, found.size ? [...found].join(", ") : status >= 500 ? `HTTP ${status}` : "");
  return status;
}

/* ---------------- run ---------------- */

const adminEmail = process.env.LOCAL_TEST_ADMIN_EMAIL ?? "";
const adminPassword = process.env.LOCAL_TEST_ADMIN_PASSWORD ?? "";
const userEmail = process.env.LOCAL_TEST_EMAIL ?? "";
const userPassword = process.env.LOCAL_TEST_PASSWORD ?? "";

const ADMIN_PAGES = [
  ...["profile", "password", "general", "billing", "payments", "email", "intake", "ai", "ai-prices", "cron", "security", "retention"].map(
    (s) => `/jmp-admin/settings?section=${s}`,
  ),
  "/jmp-admin/dashboard",
];
const USER_PAGES = ["/settings", "/upgrade", "/mock-interviews", "/leads"];
const PUBLIC_PAGES = ["/pricing", "/login", "/signup", "/forgot-password", "/reset-password", "/privacy", "/terms", "/jmp-admin/login"];

let adminCookie: string | null = null;
let userCookie: string | null = null;
try {
  await seedColumn("smtp_config", "password_ciphertext", "smtp");
  await seedColumn("security_config", "captcha_secret_ciphertext", "captcha");
  await seedSes();

  const secrets = await savedSecrets();
  check("P0", "there are saved secrets to look for", secrets.length > 0, `${secrets.length} values`);

  for (const p of PUBLIC_PAGES) await scan("P1", p, "", secrets);

  adminCookie = adminEmail && adminPassword ? await adminSignIn({ app: APP, email: adminEmail, password: adminPassword, query: (q, p) => pool.query(q, p) }).catch(() => null) : null;
  if (!adminCookie) {
    console.log("SKIP  P2 admin pages: couldn't sign in as LOCAL_TEST_ADMIN_EMAIL (is reCAPTCHA on locally?)");
  } else {
    for (const p of ADMIN_PAGES) {
      const status = await scan("P2", p, adminCookie, secrets);
      if (status >= 300 && status < 400) check("P2", `${p} rendered for the signed-in admin`, false, `HTTP ${status}`);
    }
  }

  userCookie = userEmail && userPassword ? await signIn("/api/auth/sign-in/email", userEmail, userPassword) : null;
  if (!userCookie) {
    console.log("SKIP  P3 user pages: couldn't sign in as LOCAL_TEST_EMAIL");
  } else {
    for (const p of USER_PAGES) await scan("P3", p, userCookie, secrets);
  }
} finally {
  if (adminCookie) await signOut("/api/admin-auth/sign-out", adminCookie);
  if (userCookie) await signOut("/api/auth/sign-out", userCookie);
  for (const undo of restores.reverse()) await undo();
  await pool.end();
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
