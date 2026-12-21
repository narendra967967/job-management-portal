// Interview archive checks (docs/interview-archive/spec.md): what an archive
// takes and leaves, that plan counts and the admin's view don't change, who can
// see and restore what, the ticket rules, the bell, and the database's own
// guards. LOCAL DATABASES ONLY; makes throwaway users and removes them.
//
//   node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs \
//     --import tsx scripts/security/interview-archive-checks.mts

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";

const host = new URL(process.env.DATABASE_URL ?? "postgres://none").hostname;
if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1"].includes(host)) {
  console.error("Run this against a local database only.");
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[];

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(4)} ${name}${detail ? `  (${detail})` : ""}`);
}
const refused = async (sql: string, params: unknown[] = []) => q(sql, params).then(() => false, () => true);

const RUN = Date.now().toString(36);
const uid = (who: string) => `zz-arch-${who}-${RUN}`;
const mail = (who: string) => `${uid(who)}@jobtiva.test`;
/** A number nobody real has in the test data, the same for two of the users. */
const DIGITS = `9${String(Date.now()).slice(-9)}`;

async function person(who: string, mobile: string | null, planId: string | null = null, role = "user") {
  await q(`insert into "user" (id, name, email, email_verified, role, status, mobile, plan_id) values ($1, $2, $3, true, $4, 'active', $5, $6)`, [uid(who), `Arch ${who}`, mail(who), role, mobile, planId]);
}

async function interview(who: string, status: string, o: { score?: number; tries?: number; day?: number; validDays?: number; coverage?: string } = {}): Promise<string> {
  const started = ["ready", "expired", "pending_payment"].includes(status) ? null : new Date(Date.now() - (o.day ?? 1) * 86_400_000);
  const over = ["completed", "stopped", "failed"].includes(status);
  const [{ id }] = await q<{ id: string }>(
    `insert into ai_interviews (user_id, status, role, industry, category, difficulty, duration_min, resume_source, job_description_source, coverage, valid_until, settings, started_at, last_active_at, ended_at)
     values ($1, $2, $3, 'Education', 'Technical', 'Medium', 30, 'paste', 'none', $4, now() + make_interval(days => $5), '{}', $6, $7, $8) returning id`,
    [uid(who), status, `Role ${status}`, o.coverage ?? "free", o.validDays ?? 5, started, status === "in_progress" ? new Date() : started, over ? new Date() : null],
  );
  if (o.score !== undefined) {
    await q(
      `insert into interview_evaluations (user_id, source, ai_interview_id, status, communication, technical, confidence, problem_solving, relevance, weights, overall, writing, submitted_at)
       values ($1, 'ai', $2, 'submitted', 5, 5, 5, 5, 5, '{}', $3, '{}', now())`,
      [uid(who), id, o.score],
    );
  }
  for (let i = 0; i < (o.tries ?? 0); i++) await q(`insert into ai_interview_events (interview_id, kind, detail) values ($1, 'evaluation_failed', 'check')`, [id]);
  return id;
}

const ticket = async (who: string, subject: string) =>
  (await q<{ number: number }>(`insert into support_tickets (user_id, name, email, subject, message) values ($1, $2, $3, $4, 'check') returning number`, [uid(who), who, mail(who), subject]))[0].number;
const archivedIds = async (who: string) => (await q<{ id: string }>(`select id from ai_interviews where user_id = $1 and archive_id is not null order by id`, [uid(who)])).map((r) => r.id);
const same = (a: string[], b: string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

async function main() {
  const { MAX_EVALUATION_TRIES } = await import("../../lib/mock-interviews/model.ts");
  const { getAllowance, listBookings, listInterviews, getReport, getSession } = await import("../../lib/mock-interviews/data.ts");
  const { loadAdminSessions } = await import("../../lib/mock-interviews/admin-data.ts");
  const u = await import("../../lib/interview-archive/data.ts");
  const ad = await import("../../lib/interview-archive/admin-data.ts");
  const m = await import("../../lib/interview-archive/model.ts");
  let planId = "";
  try {
    [{ id: planId }] = await q<{ id: string }>(
      `insert into plans (name, code, is_free, status, show_on_pricing, ai_interviews_included) values ($1, $2, false, 'inactive', false, 20) returning id`,
      [`Archive check ${RUN}`, `zz-arch-${RUN}`],
    );
    await person("one", `+91 ${DIGITS.slice(0, 5)} ${DIGITS.slice(5)}`, planId);
    await person("two", DIGITS);
    await person("race", null);
    await person("admin", null, null, "admin");

    /* ---- what an archive takes and leaves (V5) ---- */
    const takes = [
      await interview("one", "completed", { score: 78, day: 3 }),
      await interview("one", "stopped", { score: 55, day: 5 }),
      await interview("one", "failed", { day: 8 }),
      await interview("one", "expired"),
      await interview("one", "completed", { tries: MAX_EVALUATION_TRIES, day: 9 }),
      await interview("one", "ready", { validDays: -1 }),
    ];
    await interview("one", "ready");
    await interview("one", "in_progress", { day: 0 });
    await interview("one", "completed", { day: 1 });
    await interview("one", "pending_payment", { coverage: "paid" });
    const c = await u.archiveCounts(uid("one"));
    check("V1", "counts what it would take, and what's booked, running or waiting for a report", c.ready === takes.length && c.booked === 1 && c.running === 1 && c.waiting === 1, JSON.stringify(c));

    // Nine of its ten came out of the plan; the tenth is the unpaid one.
    const periodEnd = new Date(Date.now() + 20 * 86_400_000);
    // This column has no time zone and the app reads it as UTC.
    await q(`update "user" set plan_expires_at = $2::timestamptz at time zone 'UTC' where id = $1`, [uid("one"), periodEnd]);
    await q(`update ai_interviews set coverage = 'plan', allowance_period_ends = $2 where user_id = $1 and coverage = 'free'`, [uid("one"), periodEnd]);
    const before = await getAllowance(uid("one"));
    const allowance = JSON.stringify(before);
    const adminBefore = (await loadAdminSessions()).rows.filter((r) => r.user.email === mail("one"));
    const screens = async () => JSON.stringify([await listBookings(uid("one")), await listInterviews(uid("one"))]);
    const screensBefore = await screens();
    const stamps = async () => JSON.stringify(await q(`select id, updated_at from ai_interviews where user_id = $1 order by id`, [uid("one")]));
    const stampsBefore = await stamps();

    /* ---- archiving ---- */
    const [a, b] = await Promise.all([u.archiveInterviews(uid("one"), "  Old   search "), u.archiveInterviews(uid("one"), "Twice")]);
    const done = [a, b].filter((r) => r.ok);
    check("A1", "pressing Archive twice at once makes one archive", done.length === 1 && [a, b].some((r) => !r.ok));
    const first = done[0]?.ok ? done[0].archive : null;
    check("A2", "only finished interviews are in it", !!first && first.count === takes.length && same(await archivedIds("one"), takes));
    check("A3", "it changes nothing else on the interviews", (await stamps()) === stampsBefore);
    check("A4", "used interviews still count toward the plan (V6)", before.kind === "plan" && before.used === 9 && JSON.stringify(await getAllowance(uid("one"))) === allowance, allowance);
    const adminAfter = (await loadAdminSessions()).rows.filter((r) => r.user.email === mail("one"));
    const plain = adminAfter.map((r) => ({ ...r, archived: undefined })); // undefined is left out of the JSON
    check("A5", "admin still sees every interview, with its score and cost (V10)", adminBefore.length > 0 && JSON.stringify(plain) === JSON.stringify(adminBefore), `${adminAfter.length} of ${adminBefore.length}`);
    check("A9", "admin's list marks the archived ones, and only those", same(adminAfter.filter((r) => r.archived).map((r) => r.id), adminBefore.map((r) => r.id).filter((x) => takes.includes(x))));
    const [bookings, history] = [await listBookings(uid("one")), await listInterviews(uid("one"))];
    check("U1", "the user's bookings and history leave them out, and keep the rest", bookings.length === 3 && history.length === 2 && ![...bookings, ...history].some((r) => takes.includes(r.id)), `${bookings.length} bookings, ${history.length} in history`);
    check("U2", "their report and session pages are closed until a restore", (await getReport(uid("one"), takes[0])) === null && (await getSession(uid("one"), takes[0])) === null);
    check("U3", "Interview history says how many are archived", (await u.archivedTotal(uid("one"))) === takes.length);
    check("A6", "with nothing finished left, it says so", !(await u.archiveInterviews(uid("one"), "")).ok);
    check("A7", "a name over 60 characters is refused", !(await u.archiveInterviews(uid("two"), "x".repeat(61))).ok);
    const spaced = await q<{ name: string }>(`select name from interview_archives where user_id = $1`, [uid("one")]);
    check("A8", "extra spaces in the name are tidied", ["Old search", "Twice"].includes(spaced[0]?.name ?? ""), spaced[0]?.name);

    /* ---- looking inside ---- */
    const id = first!.id;
    const inside = await u.archiveContents(id, uid("one"));
    check("C1", "the owner sees what's in it, newest first, with scores", inside?.length === takes.length && inside.some((i) => i.overall === 78) && inside.every((i, n) => !n || inside[n - 1].date >= i.date));
    check("C2", "someone else can't see it, list it or restore it", (await u.archiveContents(id, uid("two"))) === null && (await u.listArchives(uid("two"))).length === 0 && (await u.restoreArchives(uid("two"), [id])).archives === 0 && (await archivedIds("one")).length === takes.length);
    check("C3", "a report's link finds the archive it's in, for the owner only", (await u.archiveOf(uid("one"), takes[0]))?.id === id && (await u.archiveOf(uid("two"), takes[0])) === null);
    check("C4", "one with no report to come back to doesn't offer it", (await u.archiveOf(uid("one"), takes[2])) === null && (await u.archiveOf(uid("one"), takes[2], "session"))?.id === id && (await u.archiveOf(uid("one"), "nonsense")) === null);
    check("C5", "bookings that ran out say they weren't taken", inside!.filter((i) => !i.taken).length === 2);

    /* ---- restoring it themselves ---- */
    const back = await u.restoreArchives(uid("one"), [id]);
    check("R1", "restoring brings every interview back", back.interviews === takes.length && (await archivedIds("one")).length === 0);
    check("U4", "after a restore their screens are exactly as before", (await screens()) === screensBefore && (await u.archivedTotal(uid("one"))) === 0);
    check("R2", "restoring again does nothing", (await u.restoreArchives(uid("one"), [id])).archives === 0);
    check("R3", "it leaves the user's list, and admin still sees what was in it (V13)", (await u.listArchives(uid("one"))).length === 0 && (await u.archiveContents(id, uid("one"))) === null && (await ad.adminArchives({ person: { email: mail("one") } }))[0]?.restored?.by === "user" && (await u.archiveContents(id))?.length === takes.length);
    const bell = async () => q<{ title: string; body: string; href: string; type: string }>(`select title, body, href, type from notifications where user_id = $1`, [uid("one")]);
    check("R4", "no bell notification for something they did themselves", (await bell()).length === 0);

    /* ---- admin: a ticket is required (V12) ---- */
    const again = await u.archiveInterviews(uid("one"), "Second");
    const second = again.ok ? again.archive.id : "";
    const [own, others] = [await ticket("one", "Bring them back"), await ticket("two", "Something else")];
    const tryIt = (t: string, note = "") => ad.restoreForUser(uid("admin"), { archiveId: second, ticket: t, note });
    const no = [await tryIt(""), await tryIt("hello"), await tryIt("999999999"), await tryIt(String(others))];
    check("T1", "no ticket, a wrong one or another user's ticket: nothing is restored", no.every((r) => !r.ok && r.field === "ticket") && (await archivedIds("one")).length === takes.length, no.map((r) => (r.ok ? "restored!" : r.error)).join(" | "));
    const long = await tryIt(String(own), "x".repeat(501));
    check("T2", "a note over 500 characters is refused", !long.ok && long.field === "note");
    check("T3", "their own tickets are offered, nobody else's", same((await ad.ticketsForRestore(uid("one"))).map((t) => String(t.number)), [String(own)]));
    const SECRET = "Only admins may read this";
    const ok = await tryIt(`tkt-${own}`, `  ${SECRET} `);
    check("T4", "with their ticket it's restored", ok.ok && ok.interviews === takes.length && (await archivedIds("one")).length === 0);
    const row = (await ad.adminArchives({ person: { email: mail("one") }, state: "admin" }))[0];
    check("T5", "it's on record: admin, ticket and note", row?.restored?.by === "admin" && row.restored.admin === "Arch admin" && row.restored.ticket === own && row.restored.note === SECRET);
    const notes = await bell();
    check("T6", "the user gets one bell notification, naming the ticket and not the note", notes.length === 1 && notes[0].type === "interviews-restored" && notes[0].body.includes(`${takes.length} interviews`) && notes[0].body.includes(String(own)) && !JSON.stringify(notes).includes(SECRET) && notes[0].href === "/mock-interviews/history", notes[0]?.body);
    check("T7", "a second restore is refused, with no second notification", !(await tryIt(String(own))).ok && (await bell()).length === 1);

    /* ---- the user and an admin at the same moment ---- */
    await interview("race", "completed", { score: 60 });
    const r = await u.archiveInterviews(uid("race"), "");
    const raceId = r.ok ? r.archive.id : "";
    const raceTicket = await ticket("race", "race");
    const [byUser, byAdmin] = await Promise.all([u.restoreArchives(uid("race"), [raceId]), ad.restoreForUser(uid("admin"), { archiveId: raceId, ticket: String(raceTicket), note: "" })]);
    check("X1", "only one of them restores it", (byUser.archives === 1) !== byAdmin.ok && (await archivedIds("race")).length === 0, byAdmin.ok ? "admin was first" : "the user was first");

    /* ---- admin's search (V16) ---- */
    await interview("two", "completed", { score: 40 });
    await u.archiveInterviews(uid("two"), "Two's");
    const find = async (text: string) => {
      const who = m.parsePerson(text);
      return "error" in who ? [who.error] : [...new Set((await ad.adminArchives({ person: who })).map((x) => x.user.name))].sort();
    };
    check("S1", "by email, in any case", same(await find(mail("two").toUpperCase()), ["Arch two"]));
    check("S2", "by mobile number, however it's typed, for everyone who shares it", same(await find(`+91-${DIGITS.slice(0, 3)} ${DIGITS.slice(3)}`), ["Arch one", "Arch two"]));
    check("S3", "nobody by that email: an empty list, not everyone", (await find(`nobody-${RUN}@jobtiva.test`)).length === 0);
    await q(`insert into interview_archives (user_id, interview_ids, archived_at) select $1, array[gen_random_uuid()], now() - make_interval(days => g) from generate_series(1, 120) g`, [uid("race")]);
    const latest = await ad.adminArchives();
    check("S4", "without a search it's the latest 100, newest first", latest.length === 100 && latest.every((x, n) => !n || latest[n - 1].archivedAt >= x.archivedAt));
    check("S5", "one user's archives all show, past 100", (await ad.adminArchives({ person: { email: mail("race") } })).length === 121);
    const states = await Promise.all((["archived", "user", "admin"] as const).map(async (s) => (await ad.adminArchives({ state: s })).every((x) => m.stateOf(x as never) === s)));
    check("S6", "each status shows only its own", states.every(Boolean));

    // With sequential scans off, the planner shows whether each index fits its query.
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("set local enable_seqscan = off");
      const plan = async (sql: string) => JSON.stringify((await client.query(`explain (format json) ${sql}`)).rows);
      const fits = {
        latest: (await plan(`select * from interview_archives order by archived_at desc nulls last limit 100`)).includes("interview_archives_latest_idx"),
        mobile: (await plan(`select * from "user" where right(regexp_replace(mobile, '[^0-9]', '', 'g'), 10) = '${DIGITS}'`)).includes("user_mobile_digits_idx"),
        ticket: (await plan(`select * from support_tickets where number = ${own}`)).includes("support_tickets_number_idx"),
        contents: (await plan(`select * from ai_interviews where archive_id = '${raceId}'`)).includes("ai_interviews_archive_idx"),
      };
      check("S7", "the searches can use their indexes", Object.values(fits).every(Boolean), JSON.stringify(fits));
    } finally {
      await client.query("rollback");
      client.release();
    }

    /* ---- who can call it ---- */
    const exported = (f: string) => [...readFileSync(f, "utf8").replace(/\r\n/g, "\n").matchAll(/export async function (\w+)\([\s\S]*?\n\}/g)].map((x) => x[0]);
    const admins = exported("actions/admin-interview-archives.ts");
    const users = exported("actions/interview-archive.ts");
    check("G1", "every admin action checks for an admin first", admins.length === 5 && admins.every((f) => /\{\n  (?:const adminId = )?await requireAdmin\(\);/.test(f)), `${admins.length} actions`);
    check("G2", "every user action works on the signed-in user only, never a deactivated one", users.length === 4 && users.every((f) => f.includes("await getEnabledUserId()")), `${users.length} actions`);

    /* ---- the database's own guards ---- */
    const bad = (cols: string, vals: string) => refused(`insert into interview_archives (user_id, interview_ids${cols}) values ($1, array['${randomUUID()}']::uuid[]${vals})`, [uid("one")]);
    check("D1", "an admin restore without a ticket can't be saved", await bad(", restored_at, restored_by", ", now(), 'admin'"));
    check("D2", "half a restore can't be saved", (await bad(", restored_at", ", now()")) && (await bad(", restored_by", ", 'user'")) && (await bad(", ticket_number", ", 1")));
    check("D3", "an empty archive can't be saved", await refused(`insert into interview_archives (user_id, interview_ids) values ($1, '{}')`, [uid("one")]));

    /* ---- deleting the account (V15) ---- */
    await u.archiveInterviews(uid("one"), "Last");
    await q(`delete from "user" where id = $1`, [uid("one")]);
    const [left] = await q<{ n: number }>(`select ((select count(*) from interview_archives where user_id = $1) + (select count(*) from ai_interviews where user_id = $1))::int as n`, [uid("one")]);
    check("E1", "deleting the account deletes its archives and interviews", left.n === 0);
    const [theirs] = await u.listArchives(uid("two"));
    const forTwo = await ad.restoreForUser(uid("admin"), { archiveId: theirs.id, ticket: String(others), note: "" });
    await q(`delete from "user" where id = $1`, [uid("admin")]);
    const [kept] = await ad.adminArchives({ person: { email: mail("two") } });
    check("E2", "deleting an admin's account keeps the record of what they restored", forTwo.ok && kept?.restored?.by === "admin" && kept.restored.admin === "Arch admin" && kept.restored.ticket === others);
  } finally {
    await q(`delete from support_tickets where email like $1`, [`zz-arch-%-${RUN}@jobtiva.test`]);
    await q(`delete from "user" where id like $1`, [`zz-arch-%-${RUN}`]);
    if (planId) await q(`delete from plans where id = $1`, [planId]);
    const [{ n }] = await q<{ n: number }>(
      `select ((select count(*) from "user" where id like $1) + (select count(*) from interview_archives where user_id like $1) + (select count(*) from ai_interviews where user_id like $1) + (select count(*) from support_tickets where email like $1 || '%') + (select count(*) from plans where code like $1))::int as n`,
      [`zz-arch-%-${RUN}`],
    );
    check("Z1", "everything made was removed", n === 0, `${n} left`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    failures++;
  })
  .finally(async () => {
    await pool.end();
    console.log(failures ? `\n${failures} check(s) failed` : "\nAll interview archive checks passed");
    process.exit(failures ? 1 : 0);
  });
