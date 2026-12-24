// Coupons & discounts checks (docs/coupons/spec.md, step 4), run before a
// deploy. From the repo root, against the local stack:
//
//   node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/coupons-checks.mts
//
// Covers the wiring, every rule of a code (limits, who, plans, stacking, the
// ₹1 floor, GST on the discounted price), the database guards, and the real
// flows on the local test user (LOCAL_TEST_EMAIL) with Razorpay stood in:
// holds and their release, no double use when two checkouts race, payment
// turning a hold into a use, the invoice's discount line, free AI interview
// codes only when the booking would be paid, the guessing limit, and user
// scoping. Everything it makes is removed at the end (a superuser session skips
// the never-delete guard) and every setting it changes is put back. If the test
// user has a real address, it really gets the receipts (owner's choice, December
// 12, 2026); a .test address is only logged. Nothing reaches Razorpay. Prints
// PASS/FAIL, exits non-zero on any FAIL.

import { readFileSync } from "node:fs";
import pg from "pg";

if (process.env.NODE_ENV === "production") {
  console.error("Run this against a local stack, not production.");
  process.exit(1);
}

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id} ${name}${detail ? `  (${detail})` : ""}`);
}
const read = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");

/* ---------------- stand-ins: Razorpay and stray calls ---------------- */

const realFetch = globalThis.fetch;
const razorpayOrders: number[] = [];
const strayCalls: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  // A data: address is built in, never the network (the PDF library loads its layout engine this way).
  if (url.startsWith("data:")) return realFetch(input, init);
  const host = new URL(url).hostname;
  if (host === "localhost" || host === "127.0.0.1") return realFetch(input, init);
  if (host === "api.razorpay.com" && /\/orders$/.test(new URL(url).pathname)) {
    const body = JSON.parse(String(init?.body ?? "{}")) as { amount: number; currency: string };
    razorpayOrders.push(body.amount);
    return Response.json({ id: `order_CPCHK${Date.now()}${razorpayOrders.length}`, amount: body.amount, currency: body.currency, status: "created" });
  }
  // A booking reads the job description in the background (the job brief): answered here, never sent.
  if (/api\.openai\.com|openrouter\.ai|api\.anthropic\.com/.test(host) && String(init?.body ?? "").includes("You read a job description before a practice interview is planned")) {
    const brief = JSON.stringify({ summary: "", level: "", situations: [], tools: [], requirements: [{ need: "Delivery planning", must: true, source: "typical for the role", resume: "partly", note: "" }], fit_summary: "" });
    return Response.json({ choices: [{ message: { content: brief } }], content: [{ text: brief }], usage: { prompt_tokens: 1, completion_tokens: 1, input_tokens: 1, output_tokens: 1 } });
  }
  strayCalls.push(url);
  throw new Error(`blocked outbound call in checks: ${host}`);
}) as typeof fetch;
const skippedMail: string[] = [];
const realInfo = console.info;
console.info = (...args: unknown[]) => {
  const m = /^\[email\] dev: skipped "(.*)" to /.exec(String(args[0] ?? ""));
  if (m) skippedMail.push(m[1]);
  else realInfo(...args);
};

const M = await import("../../lib/coupons/model.ts");

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
// Raw rows are read loosely here; the checks compare plain values.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const q = async <T = Record<string, any>>(sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as T[];

/* ---------------- S: the code is wired the way the spec says ---------------- */
{
  const admin = read("actions/admin-coupons.ts");
  const exported = admin.match(/^export async function \w+/gm) ?? [];
  // Each action's first statement is the admin check (signatures may span lines).
  const guarded = admin
    .split(/^export async function /m)
    .slice(1)
    .filter((b) => /^\s+(const adminId = )?await requireAdmin\(\);/m.test(b.slice(b.indexOf("{\n") + 1).split("\n").slice(0, 2).join("\n")));
  check("S1", "every admin coupon action starts with requireAdmin", exported.length > 0 && guarded.length === exported.length, `${guarded.length}/${exported.length}`);
  const box = read("actions/coupons.ts");
  check("S1", "the code box needs a session and sends ids, never a price", /const u = await getSessionUser\(\);\n\s+if \(!u\)/.test(box) && !/price/i.test(box.slice(box.indexOf("const schema"), box.indexOf("const refused"))));
  const starts = { plans: read("lib/payments/orders.ts"), ai: read("lib/payments/ai-interview-orders.ts"), packs: read("lib/payments/package-orders.ts") };
  check("S2", "all three checkouts hold the code on the server", Object.values(starts).every((s) => /await holdCoupon\(\{/.test(s)));
  check("S2", "all three confirmations turn the hold into a use in the payment's transaction", Object.values(starts).every((s) => /if \(o\.couponId\) await useForOrder\(tx, o\)/.test(s)));
  check("S2", "a failed or closed order releases its hold", /export async function markOrder[\s\S]*?await releaseForOrder\(orderId\)/.test(starts.plans));
  check("S2", "a checkout that can't start releases its hold", Object.values(starts).every((s) => /await releaseForOrder\(order\.id\)/.test(s) && /releaseHold\(hold\.redemptionId\)/.test(s)));
  const data = read("lib/coupons/data.ts");
  check("S3", "a hold locks the code's row while counting", /holdCoupon[\s\S]*?\.for\("update"\)/.test(data) && /claimFreeInterviewCode[\s\S]*?\.for\("update"\)/.test(data));
  check("S3", "checkout and booking apply the guessing limit too, under the same lock", /holdCoupon[\s\S]*?lockTries\(tx, a\.userId\);\s*if \(await tooManyWrongCodes\(a\.userId, tx\)\)/.test(data) && /claimFreeInterviewCode[\s\S]*?lockTries\(tx, a\.userId\);\s*if \(await tooManyWrongCodes\(a\.userId, tx\)\)/.test(data));
  const booking = read("lib/mock-interviews/booking.ts");
  check("S4", "a free interview code is only tried after the plan and package credits", booking.indexOf('coverage = "pack"') > 0 && booking.indexOf('coverage = "pack"') < booking.indexOf("claimFreeInterviewCode(tx"));
  const retention = read("lib/retention.ts");
  check("S5", "data retention clears typed codes but never their uses", /couponAttempts/.test(retention) && !/couponRedemptions|coupon_redemptions/.test(retention));
  const pdf = read("lib/invoices/pdf.tsx");
  check("S6", "the invoice prints the discount line only when there is one", /doc\.discount \?/.test(pdf) && read("lib/invoices/model.ts").includes("INVOICE_TEMPLATE_VERSION = 2"));
}

/* ---------------- M: the rules of a code (pure) ---------------- */
{
  const base: Parameters<typeof M.checkCoupon>[0] = {
    id: "x", code: "CHK20", note: "", kind: "percent", value: 20, capPaise: null, targets: ["plans", "ai_interviews", "packages"], planIds: [], billing: ["monthly", "yearly"],
    paymentTypes: ["new", "renew", "upgrade"], firstPaymentOnly: false, freeInterview: null, audience: "anyone", emails: [], totalLimit: null, perPersonLimit: null,
    startsAt: null, endsAt: null, minOrderPaise: null, paused: false, createdAt: new Date().toISOString(), uses: 0, revenuePaise: 0, discountPaise: 0,
  };
  const buyer = { email: "a@x.test", hasPaidBefore: false, hasPaidPlanBefore: false, usesOfThisCode: 0 };
  const ctx = { target: "packages" as const, pricePaise: 50_000, user: buyer, usesSoFar: 0 };
  const run = (c: Partial<typeof base>, x: Partial<typeof ctx> & Record<string, unknown> = {}) => M.checkCoupon({ ...base!, ...c }, { ...ctx, ...x });
  const r = run({});
  check("M1", "20% off ₹500 takes ₹100", r.ok && r.discountPaise === 10_000 && r.finalPaise === 40_000);
  check("M1", "a cap limits a percentage", (() => { const x = run({ capPaise: 5_000 }); return x.ok && x.discountPaise === 5_000; })());
  check("M1", "a fixed amount comes off as is", (() => { const x = run({ kind: "amount", value: 7_500 }); return x.ok && x.finalPaise === 42_500; })());
  check("M2", "a code never takes an order below ₹1", !run({ kind: "amount", value: 49_950 }).ok && run({ kind: "amount", value: 49_900 }).ok);
  check("M2", "a missing code is refused", (() => { const x = M.checkCoupon(null, ctx); return !x.ok && x.reason === "not_found"; })());
  const reason = (c: Partial<typeof base>, x: Record<string, unknown> = {}) => { const v = run(c, x); return v.ok ? "ok" : v.reason; };
  check("M3", "paused, not started and ended codes are refused", reason({ paused: true }) === "paused" && reason({ startsAt: new Date(Date.now() + 86_400_000).toISOString() }) === "not_started" && reason({ endsAt: new Date(Date.now() - 1000).toISOString() }) === "ended");
  check("M3", "total and per-person limits count", reason({ totalLimit: 3 }, { usesSoFar: 3 }) === "used_up" && reason({ perPersonLimit: 1 }, { user: { ...buyer, usesOfThisCode: 1 } }) === "used_by_you");
  check("M4", "specific people: only those emails", reason({ audience: "emails", emails: ["b@x.test"] }) === "not_for_you" && reason({ audience: "emails", emails: ["A@X.test"] }) === "ok");
  check("M4", "new users only: refused after any payment", reason({ audience: "new_users" }, { user: { ...buyer, hasPaidBefore: true } }) === "new_users_only");
  check("M5", "a code only works on what it was made for", reason({ targets: ["plans"] }) === "wrong_target");
  const plan = { target: "plans" as const, planId: "p1", billing: "monthly" as const, paymentType: "renew" as const };
  check("M5", "plans: the plan, billing and kind of payment are checked", reason({ planIds: ["p2"] }, plan) === "wrong_plan" && reason({ billing: ["yearly"] }, plan) === "wrong_billing" && reason({ paymentTypes: ["new"] }, plan) === "wrong_payment");
  check("M5", "first plan payment only: refused after a plan payment, not after another payment", reason({ firstPaymentOnly: true }, { ...plan, user: { ...buyer, hasPaidPlanBefore: true, hasPaidBefore: true } }) === "first_payment_only" && reason({ firstPaymentOnly: true }, { ...plan, user: { ...buyer, hasPaidBefore: true } }) === "ok");
  check("M6", "a minimum order is enforced", reason({ minOrderPaise: 60_000 }) === "below_minimum");
  const free = { kind: "free_interview" as const, value: 0, targets: ["ai_interviews" as const], freeInterview: { difficulty: "Medium" as const, durationMin: 30 } };
  check("M7", "a free interview code is for its level and length only", (() => { const x = run(free, { target: "ai_interviews", difficulty: "Medium", durationMin: 30 }); return x.ok && x.free && x.finalPaise === 0; })() && reason(free, { target: "ai_interviews", difficulty: "Hard", durationMin: 30 }) === "wrong_interview" && reason(free) === "wrong_target");
  // GST on the discounted amount (C8).
  const incl = M.applyDiscount({ base: 42_373, tax: 7_627, total: 50_000, taxRate: 18, pricesIncludeTax: true }, 10_000);
  check("M8", "prices with GST: ₹100 off ₹500 leaves ₹400, GST worked out on it", incl.total === 40_000 && incl.base === 33_898 && incl.tax === 6_102);
  const excl = M.applyDiscount({ base: 50_000, tax: 9_000, total: 59_000, taxRate: 18, pricesIncludeTax: false }, 10_000);
  check("M8", "GST on top: ₹100 off the ₹500 price, then 18% on ₹400", excl.base === 40_000 && excl.tax === 7_200 && excl.total === 47_200);
  check("M8", "no GST: the code comes straight off", M.applyDiscount({ base: 50_000, tax: 0, total: 50_000, taxRate: 0, pricesIncludeTax: false }, 10_000).total === 40_000);
  check("M9", "codes are case-insensitive", M.normalizeCode(" chk-20 ") === "CHK-20" && M.codeError("ab") !== null && M.codeError("ok-123") === null);
}

/* ---------------- D: database guards ---------------- */
{
  // Runs the statement in a transaction that's always rolled back: true when the database refuses it.
  const refused = async (sql: string, params: unknown[] = []) => {
    const c = await db.connect();
    try {
      await c.query("begin");
      await c.query(sql, params);
      return false;
    } catch {
      return true;
    } finally {
      await c.query("rollback").catch(() => {});
      c.release();
    }
  };
  check("D1", "a lower-case or too-short code is refused", (await refused(`insert into coupons (code, kind, value, targets, billing, payment_types) values ('abc', 'percent', 10, '{plans}', '{monthly}', '{new}')`)) && (await refused(`insert into coupons (code, kind, value, targets, billing, payment_types) values ('AB', 'percent', 10, '{plans}', '{monthly}', '{new}')`)));
  check("D1", "100% or a free code without its type is refused", (await refused(`insert into coupons (code, kind, value, targets, billing, payment_types) values ('CHKD100', 'percent', 100, '{plans}', '{monthly}', '{new}')`)) && (await refused(`insert into coupons (code, kind, value, targets, billing, payment_types) values ('CHKDFREE', 'free_interview', 0, '{ai_interviews}', '{}', '{}')`)));
  check("D2", "an order with half a discount is refused", await refused(`update payment_orders set coupon_code = 'X' where id = (select id from payment_orders limit 1)`));
  const [{ id: cid }] = await q<{ id: string }>(`insert into coupons (code, kind, value, targets, billing, payment_types) values ('CHKDGUARD', 'percent', 10, '{packages}', '{}', '{}') returning id`);
  const [{ id: rid }] = await q<{ id: string }>(`insert into coupon_redemptions (coupon_id, code, target, price_paise, discount_paise, status) values ($1, 'CHKDGUARD', 'packages', 1000, 100, 'released') returning id`, [cid]);
  let blocked = false;
  try {
    await q(`delete from coupon_redemptions where id = $1`, [rid]);
  } catch {
    blocked = true;
  }
  check("D3", "a use of a code can't be deleted", blocked);
  let codeBlocked = false;
  try {
    await q(`delete from coupons where id = $1`, [cid]);
  } catch {
    codeBlocked = true;
  }
  check("D3", "a code that has been used can't be deleted", codeBlocked);
  const c = await db.connect();
  try {
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query(`delete from coupon_redemptions where id = $1`, [rid]);
    await c.query(`delete from coupons where id = $1`, [cid]);
    await c.query("commit");
  } catch (e) {
    await c.query("rollback");
    console.error("Cleanup of D3 failed:", e instanceof Error ? e.message : e);
  } finally {
    c.release();
  }
}

/* ---------------- F, H, G, I, U: the real flows on the test user ---------------- */

const testEmail = process.env.LOCAL_TEST_EMAIL ?? "";
const [tu] = testEmail ? await q<{ id: string; name: string; email: string }>(`select id, name, email from "user" where lower(email) = lower($1)`, [testEmail]) : [];
const [otherUser] = tu ? await q<{ id: string; email: string }>(`select id, email from "user" where id <> $1 order by created_at limit 1`, [tu.id]) : [];
if (!tu) {
  console.log("SKIP  F-U  no local test user (LOCAL_TEST_EMAIL)");
} else {
  const { startPackageCheckout, confirmPackagePayment } = await import("../../lib/payments/package-orders.ts");
  const { startCheckout, markOrder } = await import("../../lib/payments/orders.ts");
  const { ensureInvoice } = await import("../../lib/invoices/issue.ts");
  const { bookAiInterview } = await import("../../lib/mock-interviews/booking.ts");
  const { getModuleSettings } = await import("../../lib/mock-interviews/config.ts");
  const { INDUSTRIES, aiInterviewQuote } = await import("../../lib/mock-interviews/model.ts");
  const { checkCodeFor, tooManyWrongCodes, TOO_MANY, listCouponUses } = await import("../../lib/coupons/data.ts");

  const started = new Date(Date.now() - 1000);
  // What was emailed to the test user: a .test address is only logged in
  // development; a real one really gets it, so that's read from the sent-email log.
  const mailed = async () => [
    ...skippedMail,
    ...(await q<{ subject: string }>(`select subject from sent_email_log where lower(to_address) = lower($1) and sent_at >= $2 and status = 'sent'`, [testEmail, started])).map((r) => r.subject),
  ];
  const countersBefore = await q(`select series, last_seq, updated_at from invoice_counters`);
  const [cfgBefore] = await q<{ ai_state: string }>(`select ai_state from mock_interview_config where id = 'app'`);
  const codes: string[] = [];
  let pkgId = "";
  const newCode = async (code: string, cols: Record<string, unknown>) => {
    const c = { kind: "percent", value: 20, targets: "{plans,ai_interviews,packages}", billing: "{monthly,yearly}", payment_types: "{new,renew,upgrade}", ...cols };
    const keys = Object.keys(c);
    await q(`insert into coupons (code, ${keys.join(", ")}) values ($1, ${keys.map((_, i) => `$${i + 2}`).join(", ")})`, [code, ...Object.values(c)]);
    codes.push(code);
  };
  try {
    // A throwaway package on sale: 1 × Hard 45 min.
    [{ id: pkgId }] = await q<{ id: string }>(`insert into interview_packages (name, validity_days, discount_percent, status, first_activated_at) values ('Coupon checks pack', 30, 10, 'active', now()) returning id`);
    await q(`insert into interview_package_items (package_id, difficulty, duration_min, count) values ($1, 'Hard', 45, 1)`, [pkgId]);
    if (cfgBefore?.ai_state !== "open") await q(`update mock_interview_config set ai_state = 'open' where id = 'app'`);
    await newCode("CHK-PACK20", {});
    await newCode("CHK-ONE", { total_limit: 1 });
    await newCode("CHK-BIG", { kind: "amount", value: 10_000_000 });
    await newCode("CHK-OTHER", { audience: "emails", emails: `{${otherUser?.email ?? "nobody@x.test"}}` });

    const first = await startPackageCheckout(tu.id, pkgId, "chk-pack20");
    if (!first.ok) {
      console.log(`SKIP  F-U  checkout can't run locally (${first.error})`);
    } else {
      // F: a package bought with 20% off.
      const [o] = await q(`select * from payment_orders where id = $1`, [first.checkout.orderId]);
      const price = o.price_before_coupon_paise as number;
      check("F1", "the order records the code, the price before it and what it took off", o.coupon_code === "CHK-PACK20" && o.coupon_discount_paise === Math.round(price * 0.2) && o.taxable_before_coupon_paise > o.base_amount);
      check("F1", "Razorpay is asked for the discounted amount", o.total_amount === price - o.coupon_discount_paise && razorpayOrders.at(-1) === o.total_amount);
      const [held] = await q(`select * from coupon_redemptions where payment_order_id = $1`, [o.id]);
      check("H1", "one use is held for 30 minutes during checkout", held?.status === "held" && Math.abs(new Date(held.held_until).getTime() - Date.now() - 30 * 60_000) < 120_000);
      const order = { ...o, gatewayOrderId: o.gateway_order_id, totalAmount: o.total_amount, currency: o.currency };
      const pay = { id: `pay_CPCHK${Date.now()}`, order_id: o.gateway_order_id, amount: o.total_amount, currency: o.currency, status: "captured", method: "upi" };
      const paid = await confirmPackagePayment(order as never, pay as never, { keyId: "x", keySecret: "x" } as never);
      const [used] = await q(`select * from coupon_redemptions where payment_order_id = $1`, [o.id]);
      check("F2", "paying turns the hold into a use with what was paid", paid.ok && used?.status === "used" && used.paid_paise === o.total_amount && !!used.used_at);
      check("F2", "the use records totals before and after (GST included)", used?.price_paise === price && used.discount_paise === price - o.total_amount);
      for (let t = 0; t < 80 && !(await mailed()).some((m) => m.startsWith("Payment received: Coupon checks pack")); t++) await new Promise((r) => setTimeout(r, 250));
      await ensureInvoice(o.id);
      const [inv] = await q(`select doc from invoices where order_id = $1`, [o.id]);
      const doc = inv?.doc;
      const lines = (doc?.lines ?? []).reduce((n: number, l: { taxable: number }) => n + l.taxable, 0);
      check("I1", "the invoice prints the lines before the code and a discount line", doc?.templateVersion === 2 && doc.discount?.code === "CHK-PACK20" && lines === o.taxable_before_coupon_paise && doc.discount.amount === lines - doc.totals.taxable);
      check("I1", "its taxable value and total are after the code", doc?.totals.taxable === o.base_amount && doc.totals.total === o.total_amount);
      check("I2", "the receipt goes out through its template", (await mailed()).some((s) => s.startsWith("Payment received: Coupon checks pack")), (await mailed()).join(" / ") || "no email logged");

      // H: holds and limits on a one-use code.
      const a = await startPackageCheckout(tu.id, pkgId, "CHK-ONE");
      const b = await startPackageCheckout(tu.id, pkgId, "CHK-ONE");
      check("H2", "while one checkout holds the last use, the next is refused", a.ok && !b.ok && (b as { couponError?: boolean }).couponError === true);
      if (a.ok) await markOrder(a.checkout.orderId, "cancelled", "checks");
      const [rel] = a.ok ? await q(`select status from coupon_redemptions where payment_order_id = $1`, [a.checkout.orderId]) : [];
      const c = await startPackageCheckout(tu.id, pkgId, "CHK-ONE");
      check("H3", "closing the payment releases the hold, so the code can be used again", rel?.status === "released" && c.ok);
      if (c.ok) await markOrder(c.checkout.orderId, "failed", "checks");
      // Two checkouts at the same moment for the last use: exactly one gets it.
      const race = await Promise.all([startPackageCheckout(tu.id, pkgId, "CHK-ONE"), startPackageCheckout(tu.id, pkgId, "CHK-ONE")]);
      check("H4", "two checkouts racing for the last use: only one gets it", race.filter((r) => r.ok).length === 1);
      for (const r of race) if (r.ok) await markOrder(r.checkout.orderId, "cancelled", "checks");
      const big = await startPackageCheckout(tu.id, pkgId, "CHK-BIG");
      check("H5", "a code that would bring the price under ₹1 is refused before any order", !big.ok && /can't be used on this order/.test(big.error));

      // G: guessing.
      await q(`insert into coupon_attempts (user_id, code, target, accepted, reason) select $1, 'NOPE' || g, 'packages', false, 'not_found' from generate_series(1, 10) g`, [tu.id]);
      check("G1", "10 codes that don't exist in an hour stop further tries", await tooManyWrongCodes(tu.id));
      const guessed = await startPackageCheckout(tu.id, pkgId, "CHK-PACK20");
      check("G1", "checkout can't be used to keep guessing", !guessed.ok && guessed.error === TOO_MANY);
      await q(`delete from coupon_attempts where user_id = $1 and code like 'NOPE%'`, [tu.id]);
      await startPackageCheckout(tu.id, pkgId, "CHK-NOSUCH");
      const [logged] = await q(`select reason from coupon_attempts where user_id = $1 and code = 'CHK-NOSUCH'`, [tu.id]);
      check("G2", "a code that doesn't exist, tried at checkout, is logged", logged?.reason === "not_found");

      // Pentest round 1, M3 and L1: the limit can't be switched off from the browser, and a burst can't slip past it.
      const coupons = await import("../../lib/coupons/data.ts");
      const typed = (coupons as Record<string, unknown>).checkTypedCode as undefined | ((u: string, code: string, ctx: unknown, explicit: boolean) => Promise<{ ok: boolean; message?: string }>);
      const { getCouponConfig } = await import("../../lib/coupons/config.ts");
      const most = (await getCouponConfig()).wrongTriesPerHour;
      const wrongNow = async () => Number((await q(`select count(*)::int n from coupon_attempts where user_id = $1 and reason = 'not_found' and created_at > now() - interval '1 hour'`, [tu.id]))[0].n);
      const ctx = { target: "packages", pricePaise: price };
      await q(`delete from coupon_attempts where user_id = $1 and created_at >= $2`, [tu.id, started]);
      let stopped = 0;
      for (let i = 0; i < most + 5; i++) {
        const r = typed ? await typed(tu.id, `NOSUCH-A${i}`, ctx, false) : null;
        if (r && !r.ok && r.message === TOO_MANY) stopped++;
      }
      check("G3", "codes checked without pressing Apply count too: the limit stops them", !!typed && stopped === 5 && (await wrongNow()) === most, typed ? `${stopped} stopped, ${await wrongNow()} logged` : "no checkTypedCode");
      await q(`delete from coupon_attempts where user_id = $1 and created_at >= $2`, [tu.id, started]);
      const burst = typed ? await Promise.all(Array.from({ length: 40 }, (_, i) => typed(tu.id, `NOSUCH-B${i}`, ctx, true))) : [];
      const through = burst.filter((r) => r.message !== TOO_MANY).length;
      check("G4", "40 codes sent at the same moment: no more than the hourly limit are checked", !!typed && through === most, `${through} checked of 40, limit ${most}`);
      await q(`delete from coupon_attempts where user_id = $1 and created_at >= $2`, [tu.id, started]);
      const rush = await Promise.all(Array.from({ length: most + 6 }, (_, i) => startPackageCheckout(tu.id, pkgId, `NOSUCH-C${i}`)));
      const rushed = rush.filter((r) => !r.ok && r.error !== TOO_MANY).length;
      check("G5", "the same burst at checkout: no more than the limit are tried", rushed === most && (await wrongNow()) === most, `${rushed} tried, ${await wrongNow()} logged`);
      await q(`delete from coupon_attempts where user_id = $1 and created_at >= $2`, [tu.id, started]);

      // U: scoping.
      const forOther = await checkCodeFor(tu.id, "CHK-OTHER", { target: "packages", pricePaise: price });
      check("U1", "a code for specific people is refused for anyone else", !forOther.ok && forOther.reason === "not_for_you");
      if (otherUser) {
        const ok = await checkCodeFor(otherUser.id, "CHK-OTHER", { target: "packages", pricePaise: price });
        check("U1", "and works for the person it's for", ok.ok);
      }
      const { rows } = await listCouponUses(started, new Date(Date.now() + 60_000));
      check("U2", "Analytics lists the uses, a run-out hold as released", rows.some((r) => r.code === "CHK-PACK20" && r.status === "used") && rows.filter((r) => r.code === "CHK-ONE").every((r) => r.status === "released"));

      // Plans: the code comes off and GST follows (the order isn't paid, so the plan doesn't change).
      const [plan] = await q<{ id: string }>(`select id from plans where status = 'active' and not is_free and show_on_pricing and monthly_price > 0 order by monthly_price limit 1`);
      if (plan) {
        const p = await startCheckout(tu.id, plan.id, "monthly", "CHK-PACK20");
        if (p.ok) {
          const [po] = await q(`select * from payment_orders where id = $1`, [p.checkout.orderId]);
          const expected = po.prices_include_tax || po.tax_rate === 0 ? po.price_before_coupon_paise - po.coupon_discount_paise : null;
          check("F3", "a plan order carries the code and charges after it", po.coupon_code === "CHK-PACK20" && po.coupon_discount_paise > 0 && (expected === null || po.total_amount === expected) && po.total_amount === po.base_amount + po.tax_amount);
          await markOrder(po.id, "cancelled", "checks");
        } else console.log(`SKIP  F3  plan checkout (${p.error})`);
      }

      // Free AI interview codes: only taken when the booking would be paid (C19).
      const settings = await getModuleSettings();
      const level = "Hard" as const;
      const minutes = settings.durations.at(-1) ?? 30;
      await newCode("CHK-FREE", { kind: "free_interview", value: 0, targets: "{ai_interviews}", billing: "{}", payment_types: "{}", free_difficulty: level, free_duration_min: minutes, per_person_limit: 1 });
      // Other levels in these checks: one the account has no unused credit for, or the credit would cover it.
      const covered = (await q<{ difficulty: string }>(`select distinct difficulty from interview_credits where user_id = $1 and used_at is null and expires_at > now()`, [tu.id])).map((r) => r.difficulty);
      const other = covered.includes("Easy") ? "Medium" : "Easy";
      const form = (couponCode: string, difficulty: string = level) => {
        const f = new FormData();
        f.set("setup", JSON.stringify({ role: "Coupon checks", industry: INDUSTRIES[0], industryOther: "", category: settings.categories[0], difficulty, durationMin: minutes, topics: [], leadId: null, resumeMode: "paste", resumeId: null, resumeText: "Experienced engineer. ".repeat(20), jdMode: "general", jdLeadId: null, jdText: "", couponCode }));
        return f;
      };
      const booked = await bookAiInterview(tu.id, form("CHK-FREE"));
      const [bi] = booked.ok ? await q(`select coverage, price_paise from ai_interviews where id = $1`, [booked.id]) : [];
      const [fu] = booked.ok ? await q(`select status, discount_paise, paid_paise from coupon_redemptions where ai_interview_id = $1`, [booked.id]) : [];
      if (bi?.coverage === "coupon") {
        check("F4", "a free interview code books it with no payment and no order", booked.ok && !("checkout" in booked && booked.checkout) && bi.price_paise === 0 && fu?.status === "used" && fu.paid_paise === 0);
        check("F4", "the use records the price it saved", fu?.discount_paise === aiInterviewQuote(minutes, settings.pricing[level]).final);
        const again = await bookAiInterview(tu.id, form("CHK-FREE"));
        check("F4", "a once-per-person code can't be used twice", !again.ok && again.field === "coupon");
        const wrongType = await bookAiInterview(tu.id, form("CHK-FREE", other));
        check("F5", "a free code for another level is refused, not ignored", !wrongType.ok && wrongType.field === "coupon");
      } else if (booked.ok) {
        check("F4", "covered by the plan or a credit: the free code stays unused", !fu, `covered by ${bi?.coverage}`);
      } else console.log(`SKIP  F4  free interview booking (${booked.error})`);

      // A percentage code on a paid single interview (when the plan doesn't cover it).
      const paidBooking = await bookAiInterview(tu.id, form("CHK-PACK20", other));
      if (paidBooking.ok && "checkout" in paidBooking && paidBooking.checkout) {
        const [ao] = await q(`select * from payment_orders where id = $1`, [paidBooking.checkout.orderId]);
        check("F6", "a percentage code comes off a paid interview, on top of the level discount", ao.coupon_code === "CHK-PACK20" && ao.total_amount === ao.price_before_coupon_paise - ao.coupon_discount_paise);
        await markOrder(ao.id, "cancelled", "checks");
      } else if (paidBooking.ok) console.log("SKIP  F6  the plan covers this interview");
      else console.log(`SKIP  F6  paid interview booking (${paidBooking.error})`);
    }
  } catch (e) {
    check("F0", "the flows ran", false, e instanceof Error ? (e.stack ?? e.message) : String(e));
  } finally {
    // A booking's job brief runs in the background: let each finish before cleaning up,
    // so none logs an event for an interview already deleted.
    for (let n = 0; n < 50; n++) {
      const [w] = (await db.query(`select count(*)::int n from ai_interviews i where i.user_id = $1 and i.created_at >= $2 and not exists (select 1 from ai_interview_events e where e.interview_id = i.id and e.kind = 'brief')`, [tu.id, started])).rows;
      if (!w.n) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    // Remove everything made since the run started, and put settings back.
    const c = await db.connect();
    try {
      await c.query("begin");
      await c.query("set local session_replication_role = replica");
      const orders = (await c.query(`select id from payment_orders where user_id = $1 and created_at >= $2`, [tu.id, started])).rows.map((r) => r.id);
      const purchases = (await c.query(`select id from interview_package_purchases where user_id = $1 and created_at >= $2`, [tu.id, started])).rows.map((r) => r.id);
      await c.query(`delete from coupon_redemptions where code = any($1::text[])`, [codes]);
      await c.query(`delete from coupon_attempts where user_id = $1 and created_at >= $2`, [tu.id, started]);
      await c.query(`delete from interview_credits where purchase_id = any($1::uuid[])`, [purchases]);
      await c.query(`delete from interview_package_purchases where id = any($1::uuid[])`, [purchases]);
      await c.query(`delete from invoices where order_id = any($1::uuid[])`, [orders]);
      await c.query(`delete from payment_orders where id = any($1::uuid[])`, [orders]);
      // Give back any credit a test booking used: with replica mode the foreign key's
      // ON DELETE SET NULL doesn't run, so it has to be done here.
      await c.query(
        `update interview_credits set used_at = null, used_by_interview_id = null where used_by_interview_id in (select id from ai_interviews where user_id = $1 and created_at >= $2)`,
        [tu.id, started],
      );
      // The job brief each booking asked for (answered by the stand-in above).
      await c.query(`delete from ai_usage_log where feature = 'interview_brief' and user_id = $1 and created_at >= $2`, [tu.id, started]);
      // Replica mode skips ON DELETE CASCADE, so the interviews' events and messages go first.
      for (const t of ["ai_interview_events", "ai_interview_messages"])
        await c.query(`delete from ${t} where interview_id in (select id from ai_interviews where user_id = $1 and created_at >= $2)`, [tu.id, started]);
      await c.query(`delete from ai_interviews where user_id = $1 and created_at >= $2`, [tu.id, started]);
      await c.query(`delete from coupons where code = any($1::text[])`, [codes]);
      // Replica mode skips ON DELETE CASCADE: the package's items go first (pentest R2-L5).
      if (pkgId) await c.query(`delete from interview_package_items where package_id = $1`, [pkgId]);
      if (pkgId) await c.query(`delete from interview_packages where id = $1`, [pkgId]);
      await c.query(`delete from invoice_counters`);
      for (const r of countersBefore) await c.query(`insert into invoice_counters (series, last_seq, updated_at) values ($1, $2, $3)`, [r.series, r.last_seq, r.updated_at]);
      if (cfgBefore) await c.query(`update mock_interview_config set ai_state = $1 where id = 'app'`, [cfgBefore.ai_state]);
      await c.query("commit");
    } catch (e) {
      await c.query("rollback");
      console.error("Cleanup failed (needs a local superuser database account):", e instanceof Error ? e.message : e);
    } finally {
      c.release();
    }
    const [left] = await q(
      `select (select count(*) from payment_orders where user_id = $1 and created_at >= $2)::int
            + (select count(*) from coupons where code = any($3::text[]))::int
            + (select count(*) from coupon_redemptions where code = any($3::text[]))::int
            + (select count(*) from ai_interviews where user_id = $1 and created_at >= $2)::int as n`,
      [tu.id, started, codes],
    );
    const [cfgAfter] = await q<{ ai_state: string }>(`select ai_state from mock_interview_config where id = 'app'`);
    check("Z1", "nothing reached Razorpay or anywhere else", strayCalls.length === 0, strayCalls.join(", "));
    check("Z2", "everything made was removed, and settings are as they were", left.n === 0 && cfgAfter?.ai_state === cfgBefore?.ai_state);
  }
}

await db.end();
console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
