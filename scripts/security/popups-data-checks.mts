// Popup checks, the part that needs the database (docs/popups/plan.md, step 3):
// what's refused or cleaned on save, pictures, statuses that follow a discount
// code, copying, ending, order, results, and the database's own guards.
// LOCAL DATABASES ONLY; makes throwaway popups, codes and users and removes them.
//
//   APP_URL=http://localhost:3000 node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs \
//     --import tsx scripts/security/popups-data-checks.mts

import { readFileSync } from "node:fs";
import pg from "pg";

const host = new URL(process.env.DATABASE_URL ?? "postgres://none").hostname;
if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1"].includes(host)) {
  console.error("Run this against a local database only.");
  process.exit(1);
}
const APP = process.env.APP_URL ?? "http://localhost:3000";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[];

const { popupInputSchema } = await import("../../lib/popups/schema.ts");
const { blankPopup, PRESETS } = await import("../../lib/popups/presets.ts");
const data = await import("../../lib/popups/data.ts");
type Popup = import("../../lib/popups/model.ts").Popup;

let failures = 0;
function check(id: string, name: string, ok: boolean, detail: unknown = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(4)} ${name}${!ok && detail !== "" ? `  (${typeof detail === "string" ? detail : JSON.stringify(detail)})` : ""}`);
}
const refused = async (sql: string, params: unknown[] = []) => q(sql, params).then(() => false, () => true);

const RUN = Date.now().toString(36);
const ADMIN = `zz-pop-admin-${RUN}`;
const USER = `zz-pop-user-${RUN}`;
const CODE = `ZZPOP${RUN.toUpperCase()}`;
const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const file = (b: Buffer, name = "a.png", type = "image/png") => new File([new Uint8Array(b)], name, { type });

const SIMPLE = { ...blankPopup().content, heading: "Hello", body: "<p>Words</p>" };
const input = (over: Partial<Popup> = {}) => {
  const { area, startsAt, endsAt, code, design, rules } = blankPopup();
  const p = popupInputSchema.safeParse(JSON.parse(JSON.stringify({ name: `ZZ ${RUN}`, area, startsAt, endsAt, code, design, rules, content: SIMPLE, ...over })));
  if (!p.success) throw Error(JSON.stringify(p.error.issues));
  return p.data;
};
const accepts = (over: Record<string, unknown>) => popupInputSchema.safeParse({ ...input(), ...over }).success;
type Saved = Awaited<ReturnType<typeof data.savePopup>>;
const must = (r: Saved) => {
  if (!r.ok) throw Error(r.error);
  return r.popup;
};
const save = (over: Partial<Popup> = {}, as: "keep" | "live" | "paused" = "keep", id: string | null = null, pic: File | null = null) => data.savePopup(id, input(over), as, pic, ADMIN);
const read = async (id: string) => (await data.getPopup(id, await data.popupNames()))!;

const before = await q<{ id: string; priority: number }>("select id, priority from popups");
const [settings] = await q<{ all_off: boolean; updated_by: string | null; updated_at: Date }>("select * from popup_settings");

/** Uses of a code can't be deleted, by design, so this test's own go the way the other checks' do. */
async function dropUses() {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query("delete from coupon_redemptions where code = $1", [CODE]);
    await c.query("commit");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

async function clean() {
  await q(`delete from popups where created_by = $1 or name like $2`, [ADMIN, `ZZ ${RUN}%`]);
  await dropUses();
  await q(`delete from coupons where code like $1`, [`${CODE}%`]);
  await q(`delete from popup_settings`);
  if (settings) await q(`insert into popup_settings (id, all_off, updated_by, updated_at) values ('app', $1, $2, $3)`, [settings.all_off, settings.updated_by, settings.updated_at]);
  for (const p of before) await q(`update popups set priority = $2 where id = $1 and priority <> $2`, [p.id, p.priority]);
  await q(`delete from "user" where id = any($1)`, [[ADMIN, USER]]);
}

try {
  for (const [id, role] of [[ADMIN, "admin"], [USER, "user"]]) await q(`insert into "user" (id, name, email, email_verified, role, status) values ($1, 'Pop', $2, true, $3, 'active')`, [id, `${id}@jobtiva.test`, role]);
  const [coupon] = await q<{ id: string }>(`insert into coupons (code, kind, value, targets, billing, payment_types) values ($1, 'percent', 20, '{plans}', '{monthly,yearly}', '{new,renew,upgrade}') returning id`, [CODE]);

  /* ---- what's accepted ---- */
  const d = blankPopup().design;
  const r = blankPopup().rules;
  check("A1", "every ready-made design is accepted", PRESETS.every((p) => accepts({ design: p.design, content: p.content })));
  const bad: Record<string, Record<string, unknown>> = {
    "a color that carries CSS": { design: { ...d, box: { ...d.box, color: "red;background:url(https://evil.example)" } } },
    "a number out of range": { design: { ...d, box: { ...d.box, padding: 5000 } } },
    "a number that's text": { design: { ...d, button: { ...d.button, radius: "10px" } } },
    "an unknown type": { design: { ...d, type: "fullscreen" } },
    "an unknown page": { rules: { ...r, pages: { ...r.pages, list: ["/jmp-admin"] } } },
    "an unknown condition": { rules: { ...r, groups: [[{ id: "a", key: "email", not: false, value: "", n: 1 }]] } },
    "too many groups": { rules: { ...r, groups: Array(6).fill([]) } },
    "a wrong time": { rules: { ...r, hours: { days: [], from: "25:00", to: "" } } },
    "a date that isn't one": { endsAt: "tomorrow" },
    "no name": { name: "   " },
    "a name that's too long": { name: "x".repeat(81) },
    "too much HTML": { content: { ...SIMPLE, html: "x".repeat(60_001) } },
  };
  for (const [i, [name, over]] of Object.entries(bad).entries()) check(`A${i + 2}`, `refused: ${name}`, !accepts(over));
  const extra = popupInputSchema.parse({ ...input(), state: "live", createdBy: "someone", design: { ...d, evil: 1 } }) as Record<string, unknown>;
  check("A20", "anything extra is dropped", !("state" in extra) && !("createdBy" in extra) && !("evil" in (extra.design as object)));

  /* ---- cleaned and kept ---- */
  const dirty = must(await save({ content: { ...SIMPLE, body: '<p onclick="x()">Hi<script>alert(1)</script></p>', html: '<a href="javascript:alert(1)">a</a><img src="https://x.test/a.png" onerror="x()">', css: "a{}</style><script>1</script>" }, design: { ...d, image: { ...d.image, url: "https://evil.example/track.gif" } } }));
  const [stored] = await q<{ content: Popup["content"]; design: Popup["design"] }>("select content, design from popups where id = $1", [dirty.id]);
  check("B1", "HTML and CSS are cleaned before they're stored", !/script|onclick|onerror|javascript:|<\/style/i.test(stored.content.body + stored.content.html + stored.content.css.replace(/\\3c /g, "")) || !stored.content.css.includes("<"), stored.content);
  check("B2", "no unsafe HTML is left in the text or the pasted design", !/<script|onclick|onerror|javascript:/i.test(stored.content.body + stored.content.html), stored.content);
  check("B3", "a picture's address is ours to set, not the browser's", stored.design.image.url === "", stored.design.image.url);
  check("B4", "a new popup is a draft, after every other", dirty.status === "draft" && dirty.priority > Math.max(0, ...before.map((p) => p.priority)), dirty.priority);
  const again = must(await save({ name: `ZZ ${RUN} renamed`, area: "both", startsAt: inDays(2) }, "keep", dirty.id));
  check("B5", "saving again changes the same popup", again.id === dirty.id && again.name.endsWith("renamed") && again.area === "both" && again.status === "draft");
  check("B6", "a popup that's gone can't be saved", !(await save({}, "keep", "00000000-0000-4000-8000-000000000000")).ok);
  check("B7", "a code that doesn't exist can't be chosen", !(await save({ code: "NOSUCHCODE" })).ok);

  /* ---- going live ---- */
  const blocked = await save({ content: { ...SIMPLE, body: "<p>{{code}}</p>" } }, "live");
  check("C1", "one that can't work doesn't go live, and nothing is stored", !blocked.ok && blocked.issue === true && (await q("select 1 from popups where created_by = $1", [ADMIN])).length === 1, blocked);
  const live = must(await save({ name: `ZZ ${RUN} live`, code: CODE }, "live"));
  check("C2", "live is active", live.status === "active" && live.code === CODE, live);
  check("C3", "with a start to come it's scheduled", must(await save({ code: CODE, startsAt: inDays(1) }, "keep", live.id)).status === "scheduled");
  const broken = await save({ content: { ...SIMPLE, heading: "", body: "" }, code: CODE }, "keep", live.id);
  check("C4", "a live one can't be saved into something that can't work", !broken.ok && (await read(live.id)).content.heading === "Hello");
  must(await save({ code: CODE }, "keep", live.id));

  /* ---- following the code ---- */
  const now = async () => {
    const { status, held } = await read(live.id);
    return `${status}|${held}`;
  };
  await q("update coupons set paused = true where id = $1", [coupon.id]);
  check("D1", "a paused code pauses it, and says so", (await now()) === `paused|The code ${CODE} is paused.`, await now());
  check("D2", "it can't be resumed while the code is paused", !(await data.resumePopup(live.id, ADMIN)).ok);
  await q("update coupons set paused = false, code = $2 where id = $1", [coupon.id, `${CODE}B`]);
  check("D3", "it runs again with the code, also after the code is renamed", (await now()) === "active|" && (await read(live.id)).code === `${CODE}B`, await now());
  await q("update coupons set code = $2, starts_at = now() - interval '2 days', ends_at = now() - interval '1 day' where id = $1", [coupon.id, CODE]);
  check("D4", "an ended code ends it", (await now()) === `ended|The code ${CODE} has ended.`, await now());
  await q("update coupons set starts_at = null, ends_at = null, total_limit = 1 where id = $1", [coupon.id]);
  await q(`insert into coupon_redemptions (coupon_id, code, target, price_paise, discount_paise, status, used_at) values ($1, $2, 'plans', 100, 20, 'used', now())`, [coupon.id, CODE]);
  check("D5", "a used-up code ends it", (await now()) === `ended|The code ${CODE} is used up.`, await now());
  await dropUses();
  await q("update coupons set total_limit = null where id = $1", [coupon.id]);

  /* ---- over, and started again ---- */
  await q("update popups set ends_at = now() - interval '1 hour' where id = $1", [live.id]);
  check("E1", "after its end date it's ended", (await now()) === "ended|");
  const longer = must(await save({ code: CODE, endsAt: inDays(5) }, "keep", live.id));
  check("E2", "a later end date alone doesn't start it again", longer.status === "paused" && !longer.final, longer.status);
  check("E3", "Make it live does", must(await save({ code: CODE, endsAt: inDays(5) }, "live", live.id)).status === "active");
  check("E4", "pausing and resuming", (await data.pausePopups([live.id, dirty.id], ADMIN)) === 1 && (await now()) === "paused|" && (await data.resumePopup(live.id, ADMIN)).ok && (await now()) === "active|");
  check("E5", "a draft isn't started by Resume", (await data.resumePopup(dirty.id, ADMIN), (await read(dirty.id)).status === "draft"));

  /* ---- pictures ---- */
  const withPic = must(await save({ name: `ZZ ${RUN} pic`, design: { ...d, layout: "image-top", image: { ...d.image, url: "blob:http://localhost/x" } } }, "keep", null, file(PNG)));
  const url = withPic.design.image.url;
  check("F1", "a picture is stored, at our own address", /^\/api\/popup-image\/[0-9a-f-]{36}$/.test(url), url);
  const got = await fetch(APP + url);
  check("F2", "anyone can load it, and browsers can keep it", got.status === 200 && got.headers.get("content-type") === "image/png" && got.headers.get("x-content-type-options") === "nosniff" && /immutable/.test(got.headers.get("cache-control") ?? "") && Buffer.from(await got.arrayBuffer()).equals(PNG), `${got.status} ${got.headers.get("cache-control")}`);
  const misses = await Promise.all(["00000000-0000-4000-8000-000000000000", "x", "1%27%20or%201=1"].map((x) => fetch(`${APP}/api/popup-image/${x}`).then((x) => x.status)));
  check("F3", "any other address finds nothing", misses.every((s) => s === 404), misses);
  const kept = must(await save({ name: `ZZ ${RUN} pic`, design: withPic.design }, "keep", withPic.id));
  check("F4", "saving without a new picture keeps it", kept.design.image.url === url);
  const changed = must(await save({ design: withPic.design }, "keep", withPic.id, file(PNG)));
  check("F5", "a new picture gets a new address, and the old one is gone", changed.design.image.url !== url && (await fetch(APP + url)).status === 404);
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
  const no = await Promise.all([save({}, "keep", null, file(svg)), save({}, "keep", null, file(svg, "a.svg", "image/svg+xml")), save({}, "keep", null, file(Buffer.concat([PNG, Buffer.alloc(1024 * 1024)])))]);
  check("F6", "refused: an SVG, an SVG named .png, and over 1 MB", no.every((x) => !x.ok), no.map((x) => x.ok));

  /* ---- copying, order, deleting ---- */
  await q("insert into popup_counts (popup_id, day, page, shown, closed, clicked) values ($1, '2026-12-01', '/', 10, 5, 3), ($1, '2026-12-01', '/pricing', 20, 9, 1), ($1, '2026-12-03', '/', 5, 2, 2)", [changed.id]);
  const copy = await data.duplicatePopup(changed.id, (n) => `${n} copy`, ADMIN);
  const twin = copy.ok ? await read(copy.id) : null;
  check("G1", "a copy is a draft, with its own picture and no results", !!twin && twin.status === "draft" && twin.shown === 0 && !!twin.design.image.url && twin.design.image.url !== changed.design.image.url && (await fetch(APP + twin.design.image.url)).status === 200);
  must(await save({ design: { ...changed.design, image: { ...changed.design.image, url: "" } } }, "keep", changed.id));
  check("G2", "removing a picture leaves the copy's alone", (await read(changed.id)).design.image.url === "" && (await fetch(APP + twin!.design.image.url)).status === 200);
  const order = async () => (await data.listPopups()).rows;
  const start = (await order()).map((p) => p.id);
  const [a, b] = start.slice(-2);
  const up = await data.movePopup(b, a);
  const moved = await order();
  check("G3", "moving one up swaps the two and numbers them all once", up.ok && moved.at(-2)!.id === b && moved.at(-1)!.id === a && moved.every((p, i) => p.priority === i + 1), moved.map((p) => p.priority));
  await data.movePopup(b, a);
  check("G4", "and down again puts them back", (await order()).map((p) => p.id).join() === start.join());
  check("G5", "only a draft can be deleted", !(await data.deleteDraft(live.id)).ok && (await data.deleteDraft(dirty.id)).ok && (await data.getPopup(dirty.id, await data.popupNames())) === null);

  /* ---- results ---- */
  const res = await data.popupResults(changed.id, "2026-12-01", "2026-12-02");
  check("H1", "results count only the days asked for", JSON.stringify(res?.days) === JSON.stringify([{ day: "2026-12-01", shown: 30, closed: 14, clicked: 4 }]), res?.days);
  check("H2", "by page, the most shown first", JSON.stringify(res?.pages) === JSON.stringify([{ page: "/pricing", shown: 20, clicked: 1 }, { page: "/", shown: 10, clicked: 3 }]) && res?.sales === null, res?.pages);
  const total = (await order()).find((p) => p.id === changed.id);
  check("H3", "the list shows the totals", total?.shown === 35 && total.clicked === 6, total);
  const [sold] = await q<{ coupon_id: string; n: number; paise: number; from: string; to: string }>(
    `select r.coupon_id, count(*)::int n, sum(o.base_amount)::int paise, to_char(min(r.used_at) at time zone 'Asia/Kolkata', 'YYYY-MM-DD') "from", to_char(max(r.used_at) at time zone 'Asia/Kolkata', 'YYYY-MM-DD') "to"
     from coupon_redemptions r join payment_orders o on o.id = r.payment_order_id where r.status = 'used' group by 1 order by 2 desc limit 1`,
  );
  if (sold) {
    await q("update popups set coupon_id = $2 where id = $1", [changed.id, sold.coupon_id]);
    const s = (await data.popupResults(changed.id, sold.from, sold.to))?.sales;
    check("H4", "paid orders with its code, before GST", s?.orders === sold.n && s.paise === sold.paise, { s, sold });
    await q("update popups set coupon_id = null where id = $1", [changed.id]);
  } else console.log("SKIP  H4   no paid order with a code in this database");

  /* ---- ending, people, everything off ---- */
  await q("insert into popup_seen (user_id, popup_id) values ($1, $2), ($1, $3)", [USER, live.id, changed.id]);
  await q("insert into popup_counts (popup_id, day, page, shown) values ($1, '2026-12-01', '/', 4)", [live.id]);
  check("I1", "ending it forgets who saw it and keeps the totals", (await data.endPopup(live.id, ADMIN)).ok && (await q("select 1 from popup_seen where popup_id = $1", [live.id])).length === 0 && (await read(live.id)).shown === 4 && (await read(live.id)).final);
  check("I2", "ended by an admin is for good", !(await save({ code: CODE }, "live", live.id)).ok && !(await data.resumePopup(live.id, ADMIN)).ok && !(await data.endPopup(live.id, ADMIN)).ok && (await data.pausePopups([live.id], ADMIN)) === 0 && (await read(live.id)).status === "ended");
  check("I3", "its name can still be corrected", must(await save({ name: `ZZ ${RUN} corrected` }, "keep", live.id)).status === "ended");
  await data.setAllOff(true, ADMIN);
  const off = (await data.listPopups()).allOff;
  await data.setAllOff(false, ADMIN);
  check("I4", "everything off and on again", off && !(await data.listPopups()).allOff);
  await q(`delete from "user" where id = $1`, [USER]);
  check("I5", "deleting an account deletes what it has seen", (await q("select 1 from popup_seen where user_id = $1", [USER])).length === 0);

  /* ---- the database's own guards ---- */
  const guards: [string, string, unknown[]][] = [
    ["an unknown state", "update popups set state = 'running' where id = $1", [changed.id]],
    ["an empty name", "update popups set name = ' ' where id = $1", [changed.id]],
    ["live with the end before the start", "update popups set state = 'live', starts_at = now(), ends_at = now() - interval '1 day' where id = $1", [changed.id]],
    ["a second picture", "insert into popup_images (popup_id, content_type, data) values ($1, 'image/png', 'x'), ($1, 'image/png', 'x')", [changed.id]],
    ["an SVG picture", "insert into popup_images (popup_id, content_type, data) values ($1, 'image/svg+xml', 'x')", [changed.id]],
    ["a picture over 1 MB", "insert into popup_images (popup_id, content_type, data) values ($1, 'image/png', decode(repeat('00', 1048577), 'hex'))", [changed.id]],
    ["a count below zero", "update popup_counts set shown = -1 where popup_id = $1", [changed.id]],
    ["a second settings row", "insert into popup_settings (id) values ('other')", []],
  ];
  for (const [i, [name, sql, params]] of guards.entries()) check(`J${i + 1}`, `the database refuses ${name}`, await refused(sql, params));

  /* ---- who can do this ---- */
  const src = readFileSync("actions/admin-popups.ts", "utf8");
  const actions = src.split(/^export async function /m).slice(1);
  check("K1", "every action checks for an admin first", actions.length === 9 && actions.every((x) => /\{\r?\n\s+(const adminId = )?await requireAdmin\(\);/.test(x)), actions.length);
  const page = await fetch(`${APP}/jmp-admin/popups`, { redirect: "manual" });
  check("K2", "the screen isn't open to someone who isn't logged in", page.status >= 300 && page.status < 400, page.status);
} catch (e) {
  // Said before the clean-up, so a problem there can't hide it.
  check("X1", "the checks ran to the end", false, e instanceof Error ? e.message : String(e));
} finally {
  await clean();
}
const after = await q<{ id: string; priority: number }>("select id, priority from popups");
check("Z1", "everything is as it was", JSON.stringify(after.sort((x, y) => x.id.localeCompare(y.id))) === JSON.stringify(before.sort((x, y) => x.id.localeCompare(y.id))) && (await q("select 1 from coupons where code like 'ZZPOP%'")).length === 0);

await pool.end();
console.log(failures ? `\n${failures} check(s) failed` : "\nAll popup database checks passed");
process.exit(failures ? 1 : 0);
