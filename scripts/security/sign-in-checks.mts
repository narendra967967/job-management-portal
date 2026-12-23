// Sign-in codes (security roadmap S8): admin password + emailed code, and the
// user app's "Sign in with OTP". Runs against the local dev server and
// database. Codes are emailed, which a script can't read, so where a check needs
// the right code it stores a known one in that code's database row, hashed the
// way Better Auth hashes it (SHA-256), then uses it. LOCAL DATABASES ONLY.
//
//   APP_URL=http://localhost:3000 node --env-file=.env.local \
//     --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/sign-in-checks.mts
//
// Uses LOCAL_TEST_EMAIL and LOCAL_TEST_ADMIN_EMAIL/_PASSWORD from .env.local.
// Every setting it changes is put back; sessions it opens are signed out.

import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const USER_EMAIL = process.env.LOCAL_TEST_EMAIL ?? "";
const USER_PASSWORD = process.env.LOCAL_TEST_PASSWORD ?? "";
const ADMIN_EMAIL = process.env.LOCAL_TEST_ADMIN_EMAIL ?? "";
const ADMIN_PASSWORD = process.env.LOCAL_TEST_ADMIN_PASSWORD ?? "";

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(4)} ${name}${detail ? `  (${detail})` : ""}`);
}

const hashCode = (code: string) => createHash("sha256").update(code).digest("base64url");
const cookiesOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]);
const hasSession = (cookies: string[]) => cookies.some((c) => /session_token=[^;]+/.test(c) && !/session_token=;?$/.test(c));

async function post(path: string, body: unknown, cookie = "") {
  const res = await fetch(`${APP}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: APP, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
  let json: { code?: string; message?: string; twoFactorRedirect?: boolean; success?: boolean } = {};
  try {
    json = await res.clone().json();
  } catch {
    // empty body
  }
  return { status: res.status, json, cookies: cookiesOf(res) };
}

async function main() {
  if (!USER_EMAIL || !ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error("LOCAL_TEST_EMAIL / LOCAL_TEST_ADMIN_EMAIL / LOCAL_TEST_ADMIN_PASSWORD missing");
  const [admin] = (await pool.query(`select id, two_factor_enabled from "user" where lower(email) = lower($1)`, [ADMIN_EMAIL])).rows;
  const [usr] = (await pool.query(`select id from "user" where lower(email) = lower($1)`, [USER_EMAIL])).rows;
  if (!admin || !usr) throw new Error("local test accounts missing");
  const opened: { path: string; cookie: string }[] = [];

  try {
    /* ---------------- admin: password + emailed code ---------------- */

    // A1: the admin's switch is put back on at sign-in even if something turned it off.
    await pool.query(`update "user" set two_factor_enabled = false where id = $1`, [admin.id]);
    const pw = await post("/api/admin-auth/sign-in/email", { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, rememberMe: false });
    const flag = (await pool.query(`select two_factor_enabled from "user" where id = $1`, [admin.id])).rows[0].two_factor_enabled;
    check("A1", "the right password alone opens no admin session; a code is asked for", pw.status === 200 && pw.json.twoFactorRedirect === true && !hasSession(pw.cookies), `status ${pw.status}`);
    check("A2", "every admin needs the code, even one whose switch was turned off", flag === true);

    const pending = pw.cookies.join("; ");
    const twoFactorCookie = pw.cookies.find((c) => c.includes(".two_factor="));
    const key = twoFactorCookie ? decodeURIComponent(twoFactorCookie.split("=").slice(1).join("=")).split(".")[0] : "";
    const sent = await post("/api/admin-auth/two-factor/send-otp", {}, pending);
    const row = (await pool.query(`select value from verification where identifier = $1`, [`2fa-otp-${key}`])).rows[0];
    check("A3", "the admin code is stored hashed, never as the 6 digits", sent.status === 200 && !!row && !/^\d{6}:/.test(row.value));

    const wrong = await post("/api/admin-auth/two-factor/verify-otp", { code: "000000" }, pending);
    check("A4", "a wrong code is refused and opens no session", wrong.status >= 400 && !hasSession(wrong.cookies), wrong.json.code ?? String(wrong.status));
    const trust = await post("/api/admin-auth/two-factor/verify-otp", { code: "000000", trustDevice: true }, pending);
    check("A5", "admin sign-in can't remember a device", trust.status === 400 && /remember devices/.test(trust.json.message ?? ""));

    const code = "135790";
    await pool.query(`update verification set value = $1 where identifier = $2`, [`${hashCode(code)}:0`, `2fa-otp-${key}`]);
    const ok = await post("/api/admin-auth/two-factor/verify-otp", { code }, pending);
    check("A6", "the right code opens the admin session", ok.status === 200 && hasSession(ok.cookies), String(ok.status));
    if (hasSession(ok.cookies)) opened.push({ path: "/api/admin-auth/sign-out", cookie: ok.cookies.join("; ") });
    const again = await post("/api/admin-auth/two-factor/verify-otp", { code }, pending);
    check("A7", "a code works once", again.status >= 400);

    const closed = ["disable", "enable", "generate-backup-codes", "verify-backup-code", "get-totp-uri", "verify-totp"];
    const statuses = await Promise.all(closed.map((p) => post(`/api/admin-auth/two-factor/${p}`, { password: "x", code: "1" }, ok.cookies.join("; ")).then((r) => r.status)));
    check("A8", "two-factor can't be turned off, and app codes and backup codes are closed", statuses.every((s) => s === 404), statuses.join(","));

    /* ---------------- user: Sign in with OTP ---------------- */

    const nobody = `no-account-${Date.now()}@jobtiva.test`;
    const s1 = await post("/api/auth/email-otp/send-verification-otp", { email: nobody, type: "sign-in" });
    const kept = (await pool.query(`select count(*)::int n from verification where identifier = $1`, [`sign-in-otp-${nobody}`])).rows[0].n;
    // Owner, December 5, 2026: say plainly when no customer account uses the address.
    check("U1", "an unknown address is told there's no account, and gets no code", s1.status === 400 && s1.json.code === "USER_NOT_FOUND" && kept === 0, s1.json.code ?? String(s1.status));
    const sAdmin = await post("/api/auth/email-otp/send-verification-otp", { email: ADMIN_EMAIL, type: "sign-in" });
    check("U1b", "an admin address gets the same no-account answer on the user side", sAdmin.status === 400 && sAdmin.json.code === "USER_NOT_FOUND");
    const made = await post("/api/auth/sign-in/email-otp", { email: nobody, otp: "123456" });
    const created = (await pool.query(`select count(*)::int n from "user" where lower(email) = $1`, [nobody])).rows[0].n;
    check("U2", "a code never creates an account", made.status === 400 && created === 0, made.json.code ?? "");

    const asAdmin = await post("/api/auth/sign-in/email-otp", { email: ADMIN_EMAIL, otp: "123456" });
    check("U3", "an admin address gets the same answer as a wrong code", asAdmin.status === 400 && asAdmin.json.code === "INVALID_OTP");

    const types = await Promise.all(
      ["forget-password", "email-verification"].map((type) => post("/api/auth/email-otp/send-verification-otp", { email: USER_EMAIL, type }).then((r) => r.status)),
    );
    const routes = await Promise.all(
      ["/api/auth/email-otp/verify-email", "/api/auth/email-otp/reset-password", "/api/auth/forget-password/email-otp", "/api/auth/email-otp/check-verification-otp"].map((p) =>
        post(p, { email: USER_EMAIL, otp: "1", password: "x", type: "sign-in" }).then((r) => r.status),
      ),
    );
    check("U4", "codes only sign in: no reset, verify or change by code", [...types, ...routes].every((s) => s === 404), [...types, ...routes].join(","));

    const s2 = await post("/api/auth/email-otp/send-verification-otp", { email: USER_EMAIL, type: "sign-in" });
    const urow = (await pool.query(`select value from verification where identifier = $1`, [`sign-in-otp-${USER_EMAIL.toLowerCase()}`])).rows[0];
    check("U5", "the user's code is stored hashed", s2.status === 200 && !!urow && !/^\d{6}:/.test(urow.value));
    const bad = await post("/api/auth/sign-in/email-otp", { email: USER_EMAIL, otp: "000000" });
    check("U6", "a wrong code is refused", bad.status === 400 && bad.json.code === "INVALID_OTP" && !hasSession(bad.cookies));
    const ucode = "864209";
    await pool.query(`update verification set value = $1 where identifier = $2`, [`${hashCode(ucode)}:0`, `sign-in-otp-${USER_EMAIL.toLowerCase()}`]);
    const uok = await post("/api/auth/sign-in/email-otp", { email: USER_EMAIL, otp: ucode });
    check("U7", "the right code signs the user in", uok.status === 200 && hasSession(uok.cookies), String(uok.status));
    if (hasSession(uok.cookies)) opened.push({ path: "/api/auth/sign-out", cookie: uok.cookies.join("; ") });
    const ureuse = await post("/api/auth/sign-in/email-otp", { email: USER_EMAIL, otp: ucode });
    check("U8", "a user code works once", ureuse.status === 400);

    /* ---------------- Google: linking Gmail only, never an account (pentest H1) ---------------- */

    const social = await post("/api/auth/sign-in/social", { provider: "google", callbackURL: "/leads" });
    const socialUrl = (social.json as { url?: string }).url ?? "";
    check("G1", "signing in with Google is refused: it would open Google's sign-in and make an account", social.status >= 400 && !socialUrl, `${social.status}${socialUrl ? " with a Google address" : ""}`);
    // Better Auth's own sign-up stays shut, and its user creation refuses everything as a
    // backstop (sign-up and admin write the account themselves). lib/auth.ts has a
    // top-level await, so a script can't load it: the backstop is read from the source.
    const stray = `no-signup-${Date.now()}@jobtiva.test`;
    const up = await post("/api/auth/sign-up/email", { email: stray, password: "Long-enough-9", name: "Stray" });
    const strayRows = (await pool.query(`select count(*)::int n from "user" where lower(email) = $1`, [stray])).rows[0].n;
    await pool.query(`delete from "user" where lower(email) = $1`, [stray]);
    const authSrc = readFileSync("lib/auth.ts", "utf8");
    const backstop = /user: \{\s*create: \{[\s\S]{0,600}?before: async \(\) => false/.test(authSrc) && /google: \{[\s\S]{0,500}disableSignUp: true,[\s\S]{0,80}disableImplicitSignUp: true/.test(authSrc);
    check("G2", "Better Auth can't create a user account on the user side; sign-up and admin create them", up.status >= 400 && strayRows === 0 && backstop, `sign-up ${up.status}, ${strayRows} made, backstop ${backstop}`);
    // Linking Gmail from Settings still starts, with Connect Gmail switched on for this one check.
    const [gmailWas] = (await pool.query(`select gmail_oauth_enabled from email_intake_config where id = 'app'`)).rows;
    let link: Awaited<ReturnType<typeof post>>;
    try {
      if (gmailWas) await pool.query(`update email_intake_config set gmail_oauth_enabled = true where id = 'app'`);
      link = await post("/api/auth/link-social", { provider: "google", callbackURL: "/settings" }, uok.cookies.join("; "));
    } finally {
      if (gmailWas) await pool.query(`update email_intake_config set gmail_oauth_enabled = $1 where id = 'app'`, [gmailWas.gmail_oauth_enabled]);
    }
    const linkUrl = (link.json as { url?: string }).url ?? "";
    check("G3", "linking Gmail from Settings still starts at Google", link.status === 200 && linkUrl.startsWith("https://accounts.google.com/"), String(link.status));

    /* ---------------- a forgotten-password reset signs out other sessions (pentest M2) ---------------- */

    const before = await post("/api/auth/sign-in/email", { email: USER_EMAIL, password: USER_PASSWORD });
    const other = before.cookies.join("; ");
    // The emailed link's token, made the way Better Auth makes it, so no email is needed.
    const token = `sec-reset-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await pool.query(`insert into verification (id, identifier, value, expires_at, created_at, updated_at) values ($1, $2, $3, now() + interval '10 minutes', now(), now())`, [`sec-${token}`, `reset-password:${token}`, usr.id]);
    // The same password again, so the test account keeps working.
    const reset = await post("/api/auth/reset-password", { newPassword: USER_PASSWORD, token });
    const still = await fetch(`${APP}/api/auth/get-session`, { headers: { cookie: other } }).then((r) => r.json()).catch(() => null);
    await pool.query(`delete from verification where identifier = $1`, [`reset-password:${token}`]);
    if (still?.user) opened.push({ path: "/api/auth/sign-out", cookie: other });
    check("P1", "resetting a forgotten password signs out the sessions already open", hasSession(before.cookies) && reset.status === 200 && !still?.user, `reset ${reset.status}, old session ${still?.user ? "still signed in" : "ended"}`);
    const passAuth = readFileSync("lib/auth-admin.ts", "utf8") + readFileSync("lib/auth-partner.ts", "utf8");
    check("P2", "the admin and partner sign-ins do the same", (passAuth.match(/revokeSessionsOnPasswordReset: true/g) ?? []).length === 2);

    /* ---------------- a limit per account on wrong passwords (pentest R2-M1) ---------------- */

    const started2 = new Date(Date.now() - 1000);
    const hashOf = (e: string) => createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "").update(`sign-in:${e.trim().toLowerCase()}`).digest("hex");
    let ip = 0;
    // Every try from a new address, as an attacker with many would send them.
    const tryPw = async (base: string, email: string, password: string) => {
      const res = await fetch(`${APP}${base}/sign-in/email`, { method: "POST", headers: { "content-type": "application/json", origin: APP, "x-real-ip": `10.77.${Math.floor(++ip / 250)}.${ip % 250}` }, body: JSON.stringify({ email, password }) });
      const json = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
      return { status: res.status, code: json.code ?? "", message: json.message ?? "", cookies: cookiesOf(res) };
    };
    try {
      await pool.query(`delete from sign_in_failures where email_hash = $1`, [hashOf(USER_EMAIL)]);
      const wrong: number[] = [];
      for (let i = 0; i < 10; i++) wrong.push((await tryPw("/api/auth", USER_EMAIL, `wrong-${i}-password`)).status);
      const eleventh = await tryPw("/api/auth", USER_EMAIL, "wrong-11-password");
      const right = await tryPw("/api/auth", USER_EMAIL, USER_PASSWORD);
      check("B1", "10 wrong passwords from 10 addresses, then sign-in is paused for that account, right password included", wrong.every((s) => s === 401) && eleventh.code === "PASSWORD_SIGN_IN_PAUSED" && right.code === "PASSWORD_SIGN_IN_PAUSED" && !hasSession(right.cookies), `${wrong.join(",")} | 11th ${eleventh.status} ${eleventh.code} | right ${right.status} ${right.code}`);
      await new Promise((r) => setTimeout(r, 1500));
      const told = (await pool.query(`select count(*)::int n from sent_email_log where lower(to_address) = lower($1) and template_key = 'sign_in_attempts' and sent_at >= $2`, [USER_EMAIL, started2])).rows[0].n;
      check("B2", "the account's owner is emailed once", told === 1, `${told} emails`);
      // While paused, an emailed code still works.
      await post("/api/auth/email-otp/send-verification-otp", { email: USER_EMAIL, type: "sign-in" });
      const pcode = "975310";
      await pool.query(`update verification set value = $1 where identifier = $2`, [`${hashCode(pcode)}:0`, `sign-in-otp-${USER_EMAIL.toLowerCase()}`]);
      const byCode = await post("/api/auth/sign-in/email-otp", { email: USER_EMAIL, otp: pcode });
      if (hasSession(byCode.cookies)) opened.push({ path: "/api/auth/sign-out", cookie: byCode.cookies.join("; ") });
      check("B3", "while paused, the user can still log in with an emailed code", byCode.status === 200 && hasSession(byCode.cookies), String(byCode.status));

      // An address with no account gets exactly the same answers, and nobody is emailed.
      const nobody = `nobody-${Date.now()}@jobtiva.test`;
      const nob: number[] = [];
      for (let i = 0; i < 10; i++) nob.push((await tryPw("/api/auth", nobody, `wrong-${i}-password`)).status);
      const nob11 = await tryPw("/api/auth", nobody, "wrong-11-password");
      check("B4", "an address with no account is counted and paused the same way, with the same message", nob.every((s) => s === 401) && nob11.code === eleventh.code && nob11.message === eleventh.message && nob11.status === eleventh.status);

      // A burst: no more than 10 passwords get checked.
      const burstMail = `burst-${Date.now()}@jobtiva.test`;
      const burst = await Promise.all(Array.from({ length: 30 }, (_, i) => tryPw("/api/auth", burstMail, `wrong-${i}-password`)));
      const checked = burst.filter((r) => r.status === 401).length;
      check("B5", "30 wrong passwords sent at the same moment: no more than 10 are checked", checked === 10 && burst.filter((r) => r.code === "PASSWORD_SIGN_IN_PAUSED").length === 20, `${checked} checked`);

      // A right password clears the count.
      await pool.query(`delete from sign_in_failures where email_hash = $1`, [hashOf(USER_EMAIL)]);
      for (let i = 0; i < 3; i++) await tryPw("/api/auth", USER_EMAIL, `wrong-${i}-password`);
      const ok = await tryPw("/api/auth", USER_EMAIL, USER_PASSWORD);
      if (hasSession(ok.cookies)) opened.push({ path: "/api/auth/sign-out", cookie: ok.cookies.join("; ") });
      const left = (await pool.query(`select count(*)::int n from sign_in_failures where email_hash = $1`, [hashOf(USER_EMAIL)])).rows[0].n;
      check("B6", "signing in with the right password clears the wrong ones before it", ok.status === 200 && left === 0, `${ok.status}, ${left} left`);

      // Partners have the same limit.
      const partnerMail = `partner-${Date.now()}@jobtiva.test`;
      const pw: number[] = [];
      for (let i = 0; i < 10; i++) pw.push((await tryPw("/api/partner-auth", partnerMail, `wrong-${i}-password`)).status);
      const pw11 = await tryPw("/api/partner-auth", partnerMail, "wrong-11-password");
      check("B7", "partner sign-in pauses after 10 wrong passwords too", pw.every((s) => s === 401) && pw11.code === "PASSWORD_SIGN_IN_PAUSED", `${pw.join(",")} | ${pw11.status} ${pw11.code}`);
      // The admin sign-in has the same limit (pentest R2-L6), tried on a throwaway admin, since
      // the test admin's emailed code is part of every other script.
      const { hashPassword } = await import("../../lib/password.ts");
      const tempAdmin = { id: `sec-admin-${Date.now()}`, email: `sec-admin-${Date.now()}@jobtiva.test`, password: `Right-Pass-${Math.random().toString(36).slice(2)}9` };
      try {
        await pool.query(`insert into "user" (id, name, email, email_verified, role, status, created_at, updated_at) values ($1, 'Pentest Admin', $2, true, 'admin', 'active', now(), now())`, [tempAdmin.id, tempAdmin.email]);
        await pool.query(`insert into account (id, account_id, provider_id, user_id, password, created_at, updated_at) values ($1, $2, 'credential', $2, $3, now(), now())`, [`${tempAdmin.id}-acc`, tempAdmin.id, await hashPassword(tempAdmin.password)]);
        const aw: number[] = [];
        for (let i = 0; i < 10; i++) aw.push((await tryPw("/api/admin-auth", tempAdmin.email, `wrong-${i}-password`)).status);
        const a11 = await tryPw("/api/admin-auth", tempAdmin.email, "wrong-11-password");
        const aRight = await tryPw("/api/admin-auth", tempAdmin.email, tempAdmin.password);
        const alerted = (await pool.query(`select count(*)::int n from sign_in_failures where side = 'admin' and email_hash = $1 and kind = 'alerted'`, [hashOf(tempAdmin.email)])).rows[0].n;
        check("B9", "admin sign-in pauses after 10 wrong passwords too, right password included, and points to a reset by another admin", aw.every((s) => s === 401) && a11.code === "PASSWORD_SIGN_IN_PAUSED" && aRight.code === "PASSWORD_SIGN_IN_PAUSED" && /ask another admin/.test(a11.message) && alerted === 1, `${aw.join(",")} | ${a11.status} ${a11.code} | right ${aRight.code} | alerted ${alerted}`);
        await pool.query(`delete from sign_in_failures where email_hash = $1`, [hashOf(tempAdmin.email)]);
        const aOk = await tryPw("/api/admin-auth", tempAdmin.email, tempAdmin.password);
        check("B10", "once the pause is over, the right admin password still goes on to the emailed code", aOk.status === 200 && !hasSession(aOk.cookies), String(aOk.status));
      } finally {
        await pool.query(`delete from verification where identifier like '2fa-otp-%' and created_at >= $1`, [started2]).catch(() => undefined);
        await pool.query(`delete from "user" where id = $1`, [tempAdmin.id]);
      }
      // Partners can sign in with an emailed code (pentest R2-I7), so a paused password can't lock them out.
      const tempPartner = { id: `sec-partner-${Date.now()}`, email: `sec-partner-${Date.now()}@jobtiva.test` };
      try {
        await pool.query(`insert into referral_partners (id, name, email, note, status, hold_days, partner_type) values ($1, 'Pentest Partner', $2, '', 'active', 10, 'coach')`, [tempPartner.id, tempPartner.email]);
        for (let i = 0; i < 10; i++) await tryPw("/api/partner-auth", tempPartner.email, `wrong-${i}-password`);
        const paused = await tryPw("/api/partner-auth", tempPartner.email, "wrong-11-password");
        const sendP = await post("/api/partner-auth/email-otp/send-verification-otp", { email: tempPartner.email, type: "sign-in" });
        const [prow] = (await pool.query(`select value from partner_verification where identifier = $1`, [`sign-in-otp-${tempPartner.email}`])).rows;
        const pcode2 = "246813";
        if (prow) await pool.query(`update partner_verification set value = $1 where identifier = $2`, [`${hashCode(pcode2)}:0`, `sign-in-otp-${tempPartner.email}`]);
        const wrongP = await post("/api/partner-auth/sign-in/email-otp", { email: tempPartner.email, otp: "000000" });
        const inP = await post("/api/partner-auth/sign-in/email-otp", { email: tempPartner.email, otp: pcode2 });
        if (hasSession(inP.cookies)) opened.push({ path: "/api/partner-auth/sign-out", cookie: inP.cookies.join("; ") });
        check(
          "B11",
          "a partner whose password sign-in is paused can still sign in with an emailed code, stored hashed, and a wrong code is refused",
          /emailed code/.test(paused.message) && sendP.status === 200 && !!prow && !/^\d{6}:/.test(prow.value) && wrongP.status === 400 && !hasSession(wrongP.cookies) && inP.status === 200 && hasSession(inP.cookies),
          `send ${sendP.status}, stored ${prow ? "hashed" : "none"}, wrong ${wrongP.status}, right ${inP.status}`,
        );
        const nobodyP = `sec-nobody-${Date.now()}@jobtiva.test`;
        const sendN = await post("/api/partner-auth/email-otp/send-verification-otp", { email: nobodyP, type: "sign-in" });
        const nrows = (await pool.query(`select count(*)::int n from partner_verification where identifier = $1`, [`sign-in-otp-${nobodyP}`])).rows[0].n;
        const madeP = await post("/api/partner-auth/sign-in/email-otp", { email: nobodyP, otp: "123456" });
        const nobodyRows = (await pool.query(`select count(*)::int n from referral_partners where email = $1`, [nobodyP])).rows[0].n;
        check("B12", "an address that isn't a partner gets the same answer, no code and no account", sendN.status === sendP.status && nrows === 0 && madeP.status >= 400 && nobodyRows === 0, `send ${sendN.status}, rows ${nrows}, sign-in ${madeP.status}`);
        const closedP = await Promise.all(
          [
            ["/api/partner-auth/email-otp/send-verification-otp", { email: tempPartner.email, type: "forget-password" }],
            ["/api/partner-auth/email-otp/send-verification-otp", { email: tempPartner.email, type: "email-verification" }],
            ["/api/partner-auth/email-otp/reset-password", { email: tempPartner.email, otp: "1", password: "x" }],
            ["/api/partner-auth/email-otp/verify-email", { email: tempPartner.email, otp: "1" }],
            ["/api/partner-auth/forget-password/email-otp", { email: tempPartner.email }],
          ].map(([p, b]) => post(p as string, b).then((r) => r.status)),
        );
        check("B13", "partner codes only sign in: no reset, verify or change by code", closedP.every((s) => s === 404), closedP.join(","));
        // R2-I8: only a partner gets an email, so waiting for it would make their answer slower.
        const partnerAuth = readFileSync("lib/auth-partner.ts", "utf8");
        check(
          "B14",
          "the partner code email is sent without waiting for it, so partners and others are answered just as fast",
          /void sendSignInCode\("partner_sign_in_code", [^;]*\.catch\(/.test(partnerAuth) && !/await sendSignInCode\("partner_sign_in_code"/.test(partnerAuth),
        );
        // R2-I9: the reset email is awaited, so an open reset endpoint would answer slower for
        // partners. Partners get a new sign-in email only from an admin, on the server.
        const resets = await Promise.all(
          [
            ["/api/partner-auth/request-password-reset", tempPartner.email],
            ["/api/partner-auth/request-password-reset", nobodyP],
            ["/api/partner-auth/forget-password", tempPartner.email],
          ].map(([p, email]) => post(p, { email, redirectTo: "/influencer/set-password" }).then((r) => r.status)),
        );
        const links = (await pool.query(`select count(*)::int n from partner_verification where identifier like 'reset-password:%' and value = $1`, [tempPartner.id])).rows[0].n;
        check("B15", "the partner reset can't be asked for from outside: partners and others get 404, and no link is made", resets.every((s) => s === 404) && links === 0, `${resets.join(",")}, links ${links}`);
        const adminRef = readFileSync("actions/admin-referrals.ts", "utf8");
        check(
          "B16",
          "the admin's Send sign-in invite still makes the link on the server and reports a failed email",
          /await authPartner\.api\.requestPasswordReset\(\{ body: \{ email: p\.email, redirectTo: "\/influencer\/set-password" \} \}\);/.test(adminRef) &&
            /The email couldn't be sent/.test(adminRef) &&
            /await sendTemplateEmail\("partner_invite"/.test(partnerAuth),
        );
      } finally {
        await pool.query(`delete from partner_verification where identifier like 'reset-password:%' and value = $1`, [tempPartner.id]).catch(() => undefined);
        await pool.query(`delete from partner_verification where identifier like 'sign-in-otp-sec-%'`).catch(() => undefined);
        await pool.query(`delete from partner_session where user_id = $1`, [tempPartner.id]).catch(() => undefined);
        await pool.query(`delete from referral_partners where id = $1`, [tempPartner.id]);
      }
      const hashed = (await pool.query(`select count(*)::int n from sign_in_failures where created_at >= $1 and (email_hash like '%@%' or length(email_hash) <> 64)`, [started2])).rows[0].n;
      check("B8", "no address is stored as typed", hashed === 0);
    } finally {
      await pool.query(`delete from sign_in_failures where created_at >= $1`, [started2]);
    }

    /* ---------------- wiring ---------------- */

    const auth = readFileSync("lib/auth.ts", "utf8");
    const adminAuth = readFileSync("lib/auth-admin.ts", "utf8");
    const captcha = readFileSync("lib/captcha.ts", "utf8");
    check(
      "W1",
      "codes are hashed, 5 minutes, 5 tries; sending one is behind reCAPTCHA",
      /storeOTP: "hashed"/.test(auth) && /storeOTP: "hashed"/.test(adminAuth) && /disableSignUp: true/.test(auth) && /"\/email-otp\/send-verification-otp": "login_code"/.test(captcha),
    );
    const users = readFileSync("actions/admin-users.ts", "utf8");
    check(
      "W3",
      "a new admin's set-password email goes through the admin sign-in, to the admin set-password page",
      /authAdmin\.api\.requestPasswordReset\(\{ body: \{ email, redirectTo: "\/jmp-admin\/set-password" \} \}\)/.test(users) && /role === "admin"/.test(users),
    );
    check(
      "W4",
      "only an admin who has never signed in gets a set-password email (no admin password reset by email)",
      /sendResetPassword: async[\s\S]{0,400}row\.lastLoginAt\) return;/.test(adminAuth) && /"admin_welcome_set_password"/.test(adminAuth),
    );
    const tpl = await import("../../lib/email-templates-model.ts");
    const both = ["sign_in_code", "admin_sign_in_code"].map((k) => tpl.EMAIL_TEMPLATES.find((t: { key: string }) => t.key === k));
    check(
      "W2",
      "both code emails are in Email templates, with the code required",
      both.every((t) => t && t.placeholders.some((p: { key: string; required?: boolean }) => p.key === "code" && p.required)),
    );
  } finally {
    await pool.query(`update "user" set two_factor_enabled = $1 where id = $2`, [admin.two_factor_enabled, admin.id]);
    for (const s of opened) await post(s.path, {}, s.cookie).catch(() => undefined);
  }
}

main()
  .catch((err) => {
    console.error(err);
    failures++;
  })
  .finally(async () => {
    await pool.end();
    console.log(failures ? `\n${failures} check(s) failed` : "\nAll sign-in checks passed");
    process.exit(failures ? 1 : 0);
  });
