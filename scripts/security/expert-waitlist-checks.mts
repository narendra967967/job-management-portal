// Expert interviews waitlist checks (docs/website/expert-interviews-copy.md).
// Joining, the "interviewer" tick, leaving with the signed link, sending the
// open email once, and the guards on the actions and routes. LOCAL DATABASES
// ONLY; every test row is removed at the end.
//
//   APP_URL=http://localhost:3000 node --env-file=.env.local \
//     --require ./scripts/security/server-only-stub.cjs \
//     --import tsx scripts/security/expert-waitlist-checks.mts

import { readFileSync } from "node:fs";
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[];
const APP = process.env.APP_URL ?? "http://localhost:3000";

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(4)} ${name}${detail ? `  (${detail})` : ""}`);
}

const RUN = Date.now().toString(36);
const A = `zz-waitlist-a-${RUN}@jobtiva.test`;
const B = `zz-waitlist-b-${RUN}@jobtiva.test`;
const src = (p: string) => readFileSync(p, "utf8");

async function main() {
  const w = await import("../../lib/expert-waitlist.ts");
  try {
    /* ---- joining ---- */
    const first = await w.joinWaitlist({ email: `  ${A.toUpperCase()} `, userId: null, interviewer: false });
    const rowsA = await q<{ id: string; email: string; interviewer: boolean }>(`select id, email, interviewer from expert_waitlist where email like $1`, [`zz-waitlist-a-${RUN}%`]);
    check("J1", "a new email is added, trimmed and lowercased", !first.already && rowsA.length === 1 && rowsA[0].email === A);
    const again = await w.joinWaitlist({ email: A, userId: null, interviewer: true });
    const [afterTick] = await q<{ interviewer: boolean; n: string }>(`select bool_or(interviewer) as interviewer, count(*) as n from expert_waitlist where email = $1`, [A]);
    check("J2", "joining again doesn't add a second row, and the tick turns on", again.already && afterTick.n === "1" && afterTick.interviewer === true);
    await w.joinWaitlist({ email: A, userId: null, interviewer: false });
    const [kept] = await q<{ interviewer: boolean }>(`select interviewer from expert_waitlist where email = $1`, [A]);
    check("J3", "joining again without the tick never turns it off", kept.interviewer === true);
    check("J4", "isOnWaitlist finds it whatever the case", await w.isOnWaitlist(A.toUpperCase()));

    /* ---- leaving with the signed link ---- */
    await w.joinWaitlist({ email: B, userId: null, interviewer: false });
    const [b] = await q<{ id: string }>(`select id from expert_waitlist where email = $1`, [B]);
    const good = w.leaveToken(b.id);
    const tampered = good.slice(0, -2) + (good.endsWith("A") ? "BB" : "AA");
    const otherId = w.leaveToken(rowsA[0].id).split(".")[0] + "." + good.split(".")[1];
    check("L1", "a tampered signature is refused", !(await w.leaveByToken(tampered)));
    check("L2", "one row's signature can't remove another row", !(await w.leaveByToken(otherId)) && (await w.isOnWaitlist(A)));
    check("L3", "rubbish and empty tokens are refused", !(await w.leaveByToken("x.y")) && !(await w.leaveByToken("")) && !(await w.leaveByToken("a".repeat(500))));
    check("L4", "the right link removes that person", (await w.leaveByToken(good)) && !(await w.isOnWaitlist(B)));
    check("L5", "using the link twice is harmless", await w.leaveByToken(good));

    /* ---- the open email goes once ---- */
    check("N1", "marking someone emailed works once", (await w.markNotified(rowsA[0].id)) && !(await w.markNotified(rowsA[0].id)));
    const todo = await w.waitlistToNotify(5000);
    check("N2", "someone already emailed isn't picked again", !todo.some((t) => t.id === rowsA[0].id));
    const h = w.leaveHeaders(rowsA[0].id);
    check("N3", "the email carries one-click unsubscribe headers", h["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click" && h["List-Unsubscribe"].includes("/api/expert-waitlist/leave?t="));

    /* ---- the template and the guards (static) ---- */
    const model = src("lib/email-templates-model.ts");
    check("T1", "the open email is in Email templates", model.includes('key: "expert_interviews_open"'));
    check("T2", "its sender uses the template", src("actions/admin-expert-waitlist.ts").includes('sendTemplateEmail("expert_interviews_open"'));
    const pub = src("actions/expert-waitlist.ts");
    check("G1", "joining is refused once Expert interviews are open", pub.includes('humanState === "open"'));
    check("G2", "signed-out joins go through reCAPTCHA", pub.includes('verifyCaptcha(v.captchaToken, "expert_waitlist"'));
    check("G3", "joining is limited per visitor", /MAX = \d+/.test(pub) && pub.includes("x-real-ip"));
    check("G4", "join input is checked with Zod", pub.includes("safeParse("));
    const admin = src("actions/admin-expert-waitlist.ts");
    const exported = [...admin.matchAll(/export async function (\w+)\([^)]*\)[^{]*\{([\s\S]*?)\n\}/g)];
    check("G5", "every admin waitlist action checks for an admin", exported.length === 3 && exported.every((m) => m[2].includes("await requireAdmin()")), `${exported.length} actions`);
    check("G6", "sending needs Expert interviews to be Open", admin.includes('humanState !== "open"'));

    /* ---- over HTTP ---- */
    const page = await fetch(`${APP}/expert-interviews`, { redirect: "manual" });
    const html = await page.text();
    check("H1", "the page is public", page.status === 200);
    const [mod] = await q<{ human_state: string }>(`select human_state from mock_interview_config limit 1`).catch(() => [{ human_state: "?" }]);
    if (mod?.human_state !== "open") check("H2", "while Coming soon it shows the waitlist", html.includes("Tell me when it opens") && html.includes("Coming soon"));
    const leaveBad = await fetch(`${APP}/api/expert-waitlist/leave?t=nonsense`, { method: "POST" });
    check("H3", "one-click leave refuses a bad token", leaveBad.status === 400);
    const leaveGet = await fetch(`${APP}/api/expert-waitlist/leave?t=abc`, { redirect: "manual" });
    check("H4", "opening the leave link goes to the page, without acting", leaveGet.status === 303 && (leaveGet.headers.get("location") ?? "").includes("/expert-interviews?leave=abc"));
    const adminPage = await fetch(`${APP}/jmp-admin/mock-interviews/waitlist`, { redirect: "manual" });
    check("H5", "the admin list isn't open to visitors", adminPage.status !== 200 || !(await adminPage.text()).includes("On the waitlist"));
  } finally {
    await q(`delete from expert_waitlist where email like $1`, [`zz-waitlist-%-${RUN}@jobtiva.test`]);
    const [left] = await q<{ n: string }>(`select count(*) as n from expert_waitlist where email like $1`, [`%-${RUN}@jobtiva.test`]);
    console.log(`\nTest rows left behind: ${left.n}`);
    await pool.end();
  }
  console.log(failures ? `\n${failures} check(s) failed` : "\nAll expert waitlist checks passed");
  process.exit(failures ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  await pool.end().catch(() => {});
  process.exit(1);
});
