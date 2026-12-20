// Account deletion checks: what goes with an account and what has to stay.
// Makes throwaway accounts with a place on the Expert interviews waitlist, a
// free and a paid package, and a free and a paid discount-code use, deletes one
// the way admin does (deleteUserCompletely) and looks at what's left.
// LOCAL DATABASES ONLY: the cleanup removes money records, which needs the local
// database's superuser account.
//
//   node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs \
//     --import tsx scripts/security/account-deletion-checks.mts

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

const RUN = Date.now().toString(36);
const CODE = `ZZDEL${RUN.toUpperCase()}`;
const mail = (who: string) => `zz-del-${who}-${RUN}@jobtiva.test`;
const uid = (who: string) => `zz-del-${who}-${RUN}`;

interface Made {
  order: string;
  freePack: string;
  paidPack: string;
  freeUse: string;
  paidUse: string;
}

async function account(who: string, verified = true): Promise<void> {
  // Mixed case on purpose: the waitlist stores emails in lowercase.
  await q(`insert into "user" (id, name, email, email_verified, role, status) values ($1, $2, $3, $4, 'user', 'active')`, [uid(who), `Del ${who}`, mail(who).replace("zz-del", "ZZ-Del"), verified]);
}

async function records(who: string, couponId: string): Promise<Made> {
  const id = uid(who);
  const one = async (sql: string, params: unknown[]) => (await q<{ id: string }>(sql, params))[0].id;
  const order = await one(
    `insert into payment_orders (receipt_prefix, user_id, user_name, user_email, plan_name, kind, period, base_amount, tax_amount, total_amount, tax_rate, prices_include_tax, gateway, mode, status, paid_at)
     values ('ZZ', $1, $2, $3, 'Deletion checks', 'new', 'monthly', 10000, 0, 10000, 0, false, 'razorpay', 'test', 'paid', now()) returning id`,
    [id, `Del ${who}`, mail(who)],
  );
  const pack = (source: string, orderId: string | null, note: string | null) =>
    one(
      `insert into interview_package_purchases (user_id, user_name, user_email, package_name, items, actual_paise, one_by_one_paise, price_paise, validity_days, expires_at, source, note, payment_order_id)
       values ($1, $2, $3, 'Deletion checks', '[]', 0, 0, 0, 90, now() + interval '90 days', $4, $5, $6) returning id`,
      [id, `Del ${who}`, mail(who), source, note, orderId],
    );
  const codeUse = (orderId: string | null) =>
    one(
      `insert into coupon_redemptions (coupon_id, code, user_id, user_name, user_email, target, payment_order_id, price_paise, discount_paise, status, used_at)
       values ($1, $2, $3, $4, $5, $6, $7, 1000, 1000, 'used', now()) returning id`,
      [couponId, CODE, id, `Del ${who}`, mail(who), orderId ? "packages" : "ai_interviews", orderId],
    );
  return { order, freePack: await pack("admin", null, "Deletion check note"), paidPack: await pack("paid", order, null), freeUse: await codeUse(null), paidUse: await codeUse(order) };
}

type Owner = { user_id: string | null; user_name: string; user_email: string };
const owner = async (table: string, id: string) => (await q<Owner>(`select user_id, user_name, user_email from ${table} where id = $1`, [id]))[0];
const onList = async (email: string) => (await q(`select 1 from expert_waitlist where email = $1`, [email])).length === 1;

async function main() {
  let couponId = "";
  try {
    const { deleteUserCompletely } = await import("../../lib/account-deletion.ts");
    const { joinWaitlist } = await import("../../lib/expert-waitlist.ts");
    [{ id: couponId }] = await q<{ id: string }>(`insert into coupons (code, kind, value, targets, billing, payment_types) values ($1, 'percent', 10, '{packages}', '{}', '{}') returning id`, [CODE]);

    for (const who of ["gone", "stays", "byemail"]) await account(who);
    await account("unproven", false);
    const gone = await records("gone", couponId);
    const stays = await records("stays", couponId);
    await joinWaitlist({ email: mail("gone"), userId: uid("gone"), interviewer: true });
    await joinWaitlist({ email: mail("stays"), userId: uid("stays"), interviewer: false });
    // Joined signed out, so the row has only an email.
    await joinWaitlist({ email: mail("byemail"), userId: null, interviewer: false });
    await joinWaitlist({ email: mail("unproven"), userId: null, interviewer: false });

    const res = await deleteUserCompletely(uid("gone"));
    check("A1", "the account is deleted", res.ok && (await q(`select 1 from "user" where id = $1`, [uid("gone")])).length === 0);

    /* ---- the waitlist ---- */
    check("W1", "they're off the Expert interviews waitlist", !(await onList(mail("gone"))));
    await deleteUserCompletely(uid("byemail"));
    check("W2", "also when they joined signed out with the same email", !(await onList(mail("byemail"))));
    await deleteUserCompletely(uid("unproven"));
    check("W3", "an email that was never confirmed doesn't take someone else off the list", await onList(mail("unproven")));
    check("W4", "other people stay on it", await onList(mail("stays")));

    /* ---- free: the row stays, the person doesn't ---- */
    for (const [id, table, row, what] of [
      ["F1", "interview_package_purchases", gone.freePack, "free package credits"],
      ["F2", "coupon_redemptions", gone.freeUse, "a free code's use"],
    ] as const) {
      const r = await owner(table, row);
      check(id, `${what} stay, without name, email or link`, !!r && r.user_id === null && r.user_name === "Deleted user" && r.user_email === "");
    }

    /* ---- paid: kept as it was, only unlinked ---- */
    for (const [id, table, row, what] of [
      ["P1", "payment_orders", gone.order, "the payment"],
      ["P2", "interview_package_purchases", gone.paidPack, "a paid package"],
      ["P3", "coupon_redemptions", gone.paidUse, "a code used on a payment"],
    ] as const) {
      const r = await owner(table, row);
      check(id, `${what} keeps its name and email, without the link`, !!r && r.user_id === null && r.user_name === "Del gone" && r.user_email === mail("gone"));
    }

    const other = await Promise.all([owner("interview_package_purchases", stays.freePack), owner("coupon_redemptions", stays.freeUse)]);
    check("O1", "another person's free credits and codes aren't touched", other.every((r) => r.user_id === uid("stays") && r.user_email === mail("stays")));
  } finally {
    const c = await pool.connect();
    try {
      await c.query("begin");
      // Money records refuse a delete; these are ours alone, found by this run's names.
      await c.query("set local session_replication_role = replica");
      if (couponId) {
        const orders = (await c.query(`select payment_order_id as id from coupon_redemptions where coupon_id = $1 and payment_order_id is not null`, [couponId])).rows.map((r) => r.id);
        await c.query(`delete from coupon_redemptions where coupon_id = $1`, [couponId]);
        await c.query(`delete from interview_package_purchases where payment_order_id = any($1::uuid[])`, [orders]);
        await c.query(`delete from payment_orders where id = any($1::uuid[])`, [orders]);
        await c.query(`delete from coupons where id = $1`, [couponId]);
      }
      await c.query(`delete from interview_package_purchases where package_name = 'Deletion checks'`);
      await c.query(`delete from payment_orders where plan_name = 'Deletion checks'`);
      await c.query(`delete from expert_waitlist where email like $1`, [`zz-del-%-${RUN}@jobtiva.test`]);
      await c.query("commit");
      // Normal mode again, so anything tied to the accounts goes with them.
      await c.query(`delete from "user" where id like $1`, [`zz-del-%-${RUN}`]);
    } catch (e) {
      await c.query("rollback").catch(() => {});
      failures++;
      console.error("Cleanup failed (needs a local superuser database account):", e instanceof Error ? e.message : e);
    } finally {
      c.release();
    }
    const [{ n }] = await q<{ n: number }>(
      `select ((select count(*) from "user" where id like $1) + (select count(*) from expert_waitlist where email like $1)
             + (select count(*) from coupons where code = $2) + (select count(*) from coupon_redemptions where code = $2)
             + (select count(*) from interview_package_purchases where package_name = 'Deletion checks')
             + (select count(*) from payment_orders where plan_name = 'Deletion checks'))::int as n`,
      [`zz-del-%-${RUN}%`, CODE],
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
    console.log(failures ? `\n${failures} check(s) failed` : "\nAll account deletion checks passed");
    process.exit(failures ? 1 : 0);
  });
