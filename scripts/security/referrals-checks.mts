// Referral checks (docs/referrals/spec.md step 4, and the master settings in
// docs/settings-coupons-referrals.md), run before a deploy. From the repo root,
// against the local stack:
//
//   node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/referrals-checks.mts
//
// Covers the wiring, the commission and wallet maths, the database guards, and
// the real flows: a purchase with a referral code (live and test), commission
// before GST with the hold and the ceiling, no double commission, a partner's
// own code, paused partners, the master switches, what a partner can and can't
// see, private links, photos, and the monthly statement going once.
//
// It makes its own buyer and partners on .test addresses, so it doesn't use
// LOCAL_TEST_EMAIL and never emails anyone. Razorpay is stood in. Everything it
// makes is removed at the end and every setting is put back. The page checks
// (P) need the app on localhost:3000 and are skipped without it. Prints
// PASS/FAIL, exits non-zero on any FAIL.

import { randomUUID } from "node:crypto";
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
const APP = "http://localhost:3000";
const DAY = 86_400_000;

/* ---------------- stand-ins: Razorpay and stray calls ---------------- */

const realFetch = globalThis.fetch;
let razorpayOrders = 0;
const strayCalls: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  // A data: address is built in, never the network (the PDF library loads its layout engine this way).
  if (url.startsWith("data:")) return realFetch(input, init);
  const { hostname, pathname } = new URL(url);
  if (hostname === "localhost" || hostname === "127.0.0.1") return realFetch(input, init);
  if (hostname === "api.razorpay.com" && pathname.endsWith("/orders")) {
    const body = JSON.parse(String(init?.body ?? "{}")) as { amount: number; currency: string };
    return Response.json({ id: `order_REFCHK${Date.now()}${++razorpayOrders}`, amount: body.amount, currency: body.currency, status: "created" });
  }
  strayCalls.push(url);
  throw new Error(`blocked outbound call in checks: ${hostname}`);
}) as typeof fetch;
const skippedMail: string[] = [];
const realInfo = console.info;
console.info = (...args: unknown[]) => {
  const m = /^\[email\] dev: skipped "(.*)" to (\S+)/.exec(String(args[0] ?? ""));
  if (m) skippedMail.push(`${m[1]} -> ${m[2]}`);
  else realInfo(...args);
};

const M = await import("../../lib/referrals/model.ts");
type Sale = Parameters<typeof M.allocatePayouts>[0][number];
type Payout = Parameters<typeof M.allocatePayouts>[1][number];

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
// Raw rows are read loosely here; the checks compare plain values.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const q = async <T = Record<string, any>>(sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as T[];

/* ---------------- S: the code is wired the way the spec says ---------------- */
{
  const bodies = (src: string) => src.split(/^export async function /m).slice(1);
  const admin = read("actions/admin-referrals.ts");
  const all = bodies(admin);
  const guarded = all.filter((b) => /^\s+(const adminId = )?await requireAdmin\(\);/m.test(b.slice(b.indexOf("{\n") + 1).split("\n").slice(0, 2).join("\n")));
  check("S1", "every admin referral action starts with requireAdmin", all.length > 0 && guarded.length === all.length, `${guarded.length}/${all.length}`);
  check("S2", "a payout locks the partner, and never goes above Available", /recordPayoutAction[\s\S]*?\.for\("update"\)[\s\S]*?v\.amountPaise > b\.available/.test(admin));
  // In lib/referrals/balance.ts since refunds use it too (pentest R2-I5).
  check("S2", "the balance a payout is checked against leaves out test payments", /async function balance[\s\S]*?eq\(paymentOrders\.mode, "live"\)/.test(readFileSync("lib/referrals/balance.ts", "utf8")) && /from "@\/lib\/referrals\/balance"/.test(admin));

  check("S8", "a payout and its proof are saved together, and only admins can open a proof", /db\.transaction\(async \(tx\) => \{[\s\S]*?tx\.insert\(referralPayoutProofs\)/.test(admin) && /await requireAdmin\(\);/.test(read("app/api/admin/payout-proof/[payoutId]/route.ts")));

  const own = bodies(read("actions/partner-profile.ts"));
  check("S3", "a partner's photo actions take who it's for from the session only", own.length === 2 && own.every((b) => /const id = await getPartnerId\(\);\n\s+if \(!id\) return SIGNED_OUT;/.test(b)) && !/form\.get\("id"\)/.test(own.join("")));

  const data = read("lib/coupons/data.ts");
  check("S4", "commission is made inside the payment's own transaction", /export async function useForOrder\(\n\s+tx: Tx[\s\S]*?await commissionForOrder\(tx, order\)/.test(data));
  const auth = read("lib/auth-partner.ts");
  check("S5", "partners can't sign themselves up or edit their account through the auth API", /disableSignUp: true/.test(auth) && /disabledPaths: \["\/update-user"\]/.test(auth));
  const headers = read("next.config.ts");
  check("S6", "the camera is off except in the admin and partner areas", /value: permissions\(""\)/.test(headers) && /\["\/jmp-admin\/:path\*", "\/influencer\/:path\*"\]/.test(headers));
  check("S7", "the monthly statement runs in a scheduled job", /sendMonthlyStatements\(\)/.test(read("app/api/cron/plan-reminders/route.ts")));
}

/* ---------------- M: names, wallet maths, forms (pure) ---------------- */
{
  check("M1", "buyers show as first name and last initial", M.shortName("Priya  Anand Sharma") === "Priya S." && M.shortName("Priya") === "Priya" && M.shortName("  ") === "A buyer");
  check("M2", "commission is rounded down to the paisa", M.commissionFor(9_999, 10) === 999);

  const now = Date.now();
  const sale = (id: string, daysAgo: number, commissionPaise: number, extra: Partial<Sale> = {}): Sale => ({
    id, at: new Date(now - daysAgo * DAY).toISOString(), partnerId: "p", codeId: "c", code: "C", target: "plans", item: "", buyer: "B",
    priceBeforePaise: 0, discountPaise: 0, paidPaise: commissionPaise * 10, taxablePaise: commissionPaise * 10, commissionPercent: 10, commissionPaise,
    status: "available", availableOn: new Date(now - (daysAgo - 7) * DAY).toISOString(), ...extra,
  });
  const sales = [sale("old", 30, 1_000), sale("mid", 20, 2_000), sale("new", 1, 4_000), sale("rev", 25, 8_000, { status: "reversed" }), sale("test", 25, 16_000, { status: "test" })];
  const payouts: Payout[] = [{ id: "x", partnerId: "p", amountPaise: 1_000, paidOn: new Date(now).toISOString(), method: "upi", reference: "R123", note: "" }];
  const b = M.balances(sales, payouts, now);
  check("M3", "the wallet: earned, pending, available and paid add up", b.earnedPaise === 7_000 && b.pendingPaise === 4_000 && b.paidPaise === 1_000 && b.availablePaise === 2_000 && b.sales === 3);
  const st = Object.fromEntries(M.allocatePayouts(sales, payouts, now).map((s) => [s.id, s.status]));
  check("M4", "a payout covers the oldest available commission first", st.old === "paid" && st.mid === "available" && st.new === "pending" && st.rev === "reversed" && st.test === "test");
  const out = M.forPartner([sale("z", 1, 1, { buyerFull: { name: "Priya Sharma", email: "priya@x.test" } })]);
  check("M5", "a partner's copy of a sale has no full name or email", !JSON.stringify(out).includes("priya@x.test") && !JSON.stringify(out).includes("Priya Sharma"));

  const form = { name: "Asha", type: "coach" as const, typeOther: "", email: "a@x.test", phone: "", links: [], note: "", holdDays: 7 };
  check("M6", "a partner needs a type, and Other needs words", !Object.keys(M.partnerErrors(form)).length && !!M.partnerErrors({ ...form, type: "" }).type && !!M.partnerErrors({ ...form, type: "other" }).typeOther && M.partnerTypeLabel({ type: "other", typeOther: "Podcast host" }) === "Podcast host");
  check("M6", "two partners can't share an email", !!M.partnerErrors(form, { existingEmails: ["A@X.test"] }).email);

  const { lastMonth } = await import("../../lib/referrals/statements.ts");
  // 00:30 on January 1 in India is still December 31 in UTC.
  const jan = lastMonth(new Date("2026-12-31T19:00:00Z"));
  check("M7", "a statement's month follows India time, across the new year", jan.key === "2026-12" && jan.name === "December 2026" && jan.start.toISOString() === "2026-11-30T18:30:00.000Z" && jan.end.toISOString() === "2026-12-31T18:30:00.000Z");
}

/* ---------------- fixtures ---------------- */

const run = Date.now().toString(36).toUpperCase();
const started = new Date(Date.now() - 1000);
const buyerId = randomUUID();
const buyerEmail = `refcheck-buyer-${run.toLowerCase()}@jobtiva.test`;
const pid = randomUUID();
const pausedId = randomUUID();
const ownId = randomUUID();
// Pentest R2-L8: the buyer's own inbox under another spelling, and a Gmail buyer.
const plusId = randomUUID();
const gmailId = randomUUID();
const gmailBuyerId = randomUUID();
const partners = [pid, pausedId, ownId, plusId, gmailId];
const pEmail = `refcheck-partner-${run.toLowerCase()}@jobtiva.test`;
const NOTE = `secret note ${run}`;
const code = { main: `RC-MAIN-${run}`, paused: `RC-PAUSE-${run}`, own: `RC-OWN-${run}`, plus: `RC-PLUS-${run}`, gmail: `RC-GMAIL-${run}` };
const codes = Object.values(code);

const countersBefore = await q(`select series, last_seq, updated_at from invoice_counters`);
const [moduleBefore] = await q<{ ai_state: string }>(`select ai_state from mock_interview_config where id = 'app'`);
const [refBefore] = await q(`select * from referral_config where id = 'app'`);
const [coupBefore] = await q(`select * from coupon_config where id = 'app'`);
const restoreRow = (table: string, row: Record<string, unknown> | undefined) =>
  row ? { sql: `update ${table} set ${Object.keys(row).filter((k) => k !== "id").map((k, i) => `${k} = $${i + 1}`).join(", ")} where id = 'app'`, values: Object.keys(row).filter((k) => k !== "id").map((k) => row[k]) } : null;
const setRef = (set: string) => q(`update referral_config set ${set} where id = 'app'`);
const setCoup = (set: string) => q(`update coupon_config set ${set} where id = 'app'`);
let pkgId = "";
let proofPayout = "";

try {
  // Start from known settings, whatever this machine has.
  await q(`insert into referral_config (id) values ('app') on conflict do nothing`);
  await q(`insert into coupon_config (id) values ('app') on conflict do nothing`);
  const openRef = `program_enabled = true, targets = '{plans,ai_interviews,packages}', max_commission_tenths = 500, links_enabled = true, sign_in_enabled = true, statements_enabled = true, statement_day = 1`;
  const openCoup = `coupons_enabled = true, targets = '{plans,ai_interviews,packages}', max_percent = 99, max_off_paise = null, wrong_tries_per_hour = 10, hold_minutes = 30`;
  await setRef(openRef);
  await setCoup(openCoup);
  if (moduleBefore?.ai_state !== "open") await q(`update mock_interview_config set ai_state = 'open' where id = 'app'`);

  await q(`insert into "user" (id, name, email, email_verified) values ($1, 'Refcheck Buyer', $2, true)`, [buyerId, buyerEmail]);
  await q(`insert into billing_profiles (user_id, full_name, mobile, address_line, city, state_code, pin) values ($1, 'Refcheck Buyer', '9800000000', '1 Test Road', 'Bengaluru', '29', '560001')`, [buyerId]);
  const addPartner = (id: string, email: string, status = "active") =>
    q(`insert into referral_partners (id, name, email, note, status, hold_days, partner_type) values ($1, 'Refcheck Partner', $2, $3, $4, 10, 'coach')`, [id, email, NOTE, status]);
  await addPartner(pid, pEmail);
  await addPartner(pausedId, `refcheck-paused-${run.toLowerCase()}@jobtiva.test`, "paused");
  // This one is the buyer: their own code must not work on their own account.
  await addPartner(ownId, buyerEmail);
  await addPartner(plusId, buyerEmail.replace("@", "+shop@"));
  const gmailLocal = `refcheck${run.toLowerCase()}`;
  await addPartner(gmailId, `${gmailLocal}@googlemail.com`);
  await q(`insert into "user" (id, name, email, email_verified) values ($1, 'Refcheck Gmail Buyer', $2, true)`, [gmailBuyerId, `${gmailLocal.slice(0, 3)}.${gmailLocal.slice(3)}+deals@gmail.com`]);
  const t = { on: true, discountKind: "percent", discountValue: 10, capPaise: null, commissionPercent: 12.5 };
  const addCode = (c: string, partner: string) =>
    q(
      `insert into coupons (code, kind, value, targets, billing, payment_types, note, partner_id, referral_terms) values ($1, 'referral', 0, '{plans,ai_interviews,packages}', '{monthly,yearly}', '{new,renew,upgrade}', $2, $3, $4)`,
      [c, NOTE, partner, JSON.stringify({ plans: t, ai_interviews: { ...t, commissionPercent: 20 }, packages: t })],
    );
  await addCode(code.main, pid);
  await addCode(code.paused, pausedId);
  await addCode(code.own, ownId);
  await addCode(code.plus, plusId);
  await addCode(code.gmail, gmailId);
  [{ id: pkgId }] = await q<{ id: string }>(`insert into interview_packages (name, validity_days, discount_percent, status, first_activated_at) values ('Referral checks pack', 30, 10, 'active', now()) returning id`);
  await q(`insert into interview_package_items (package_id, difficulty, duration_min, count) values ($1, 'Hard', 45, 1)`, [pkgId]);

  /* ---------------- D: database guards ---------------- */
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
  check("D1", "a referral code without a partner is refused", await refused(`insert into coupons (code, kind, value, targets, billing, payment_types) values ('RC-NOBODY', 'referral', 0, '{plans}', '{monthly}', '{new}')`));
  check("D2", "a payout of nothing, or without a reference, is refused", (await refused(`insert into referral_payouts (partner_id, amount_paise, paid_on, method, reference) values ($1, 0, now(), 'upi', 'REF1234')`, [pid])) && (await refused(`insert into referral_payouts (partner_id, amount_paise, paid_on, method, reference) values ($1, 100, now(), 'upi', 'R')`, [pid])));
  check("D3", "Other without words, or a type we don't know, is refused", (await refused(`update referral_partners set partner_type = 'other' where id = $1`, [pid])) && (await refused(`update referral_partners set partner_type = 'wizard' where id = $1`, [pid])));
  check("D4", "two partners with one email are refused", await refused(`update referral_partners set email = $1 where id = $2`, [pEmail, pausedId]));
  check("D5", "settings outside their range are refused", (await refused(`update referral_config set max_commission_tenths = 501`)) && (await refused(`update referral_config set statement_day = 29`)) && (await refused(`update coupon_config set max_percent = 100`)));

  /* ---------------- F: buying with a referral code ---------------- */
  const { startPackageCheckout, confirmPackagePayment } = await import("../../lib/payments/package-orders.ts");
  const { markOrder } = await import("../../lib/payments/orders.ts");
  const { ensureInvoice } = await import("../../lib/invoices/issue.ts");
  const { checkCodeFor, tooManyWrongCodes } = await import("../../lib/coupons/data.ts");
  const { partnerView, partnerIdByLink, newLinkToken } = await import("../../lib/referrals/data.ts");
  const { sendMonthlyStatements } = await import("../../lib/referrals/statements.ts");
  const { savePartnerPhoto, partnerPhotoDataUrl } = await import("../../lib/referrals/photo.ts");

  const reasonFor = async (c: string, target: "packages" | "ai_interviews" = "packages") => {
    const r = await checkCodeFor(buyerId, c, target === "packages" ? { target, pricePaise: 50_000 } : { target, pricePaise: 50_000, difficulty: "Hard", durationMin: 45 });
    return r.ok ? "ok" : r.reason;
  };
  check("F1", "a partner's code works for a buyer", (await reasonFor(code.main)) === "ok");
  check("F1", "a paused partner's code is refused", (await reasonFor(code.paused)) === "paused");
  check("F1", "a partner can't use their own code", (await reasonFor(code.own)) === "not_for_you");
  // The same inbox under another spelling counts as the partner's own (pentest R2-L8).
  const plusOk = (await reasonFor(code.plus)) === "not_for_you";
  const gmailBuyer = async (c: string) => {
    const r = await checkCodeFor(gmailBuyerId, c, { target: "packages", pricePaise: 50_000 });
    return r.ok ? "ok" : r.reason;
  };
  const dotted = await gmailBuyer(code.gmail);
  const otherOk = await gmailBuyer(code.main);
  check("F1b", "a plus alias or a dotted Gmail spelling of the partner's inbox can't use their code, a different address still can", plusOk && dotted === "not_for_you" && otherOk === "ok", `plus ${plusOk ? "refused" : "accepted"}, gmail ${dotted}, other ${otherOk}`);
  const { sameInbox } = (await import("../../lib/coupons/data.ts")) as unknown as { sameInbox?: (a: string, b: string) => boolean };
  const pairs: [string, string, boolean][] = [
    ["Ravi+shop@Example.com", "ravi@example.com", true],
    ["r.a.v.i+x@googlemail.com", "RAVI@gmail.com", true],
    ["r.avi@example.com", "ravi@example.com", false],
    ["ravi@example.com", "ravi@example.org", false],
    ["ravi@gmail.com", "ravi2@gmail.com", false],
  ];
  const wrongPairs = sameInbox ? pairs.filter(([a, b, same]) => sameInbox(a, b) !== same).map(([a, b]) => `${a}~${b}`) : ["no sameInbox"];
  check("F1c", "addresses are compared the way the inbox is: case, plus aliases, and Gmail's dots and two domains", wrongPairs.length === 0, wrongPairs.join(", "));

  const buy = async (mode: "live" | "test") => {
    const s = await startPackageCheckout(buyerId, pkgId, code.main);
    if (!s.ok) return { error: s.error } as const;
    // The local gateway is in test mode; a live sale is the same order marked live.
    await q(`update payment_orders set mode = $1 where id = $2`, [mode, s.checkout.orderId]);
    const [o] = await q(`select * from payment_orders where id = $1`, [s.checkout.orderId]);
    const order = { ...o, gatewayOrderId: o.gateway_order_id, totalAmount: o.total_amount, currency: o.currency } as never;
    const payment = { id: `pay_REFCHK${mode}${Date.now()}`, order_id: o.gateway_order_id, amount: o.total_amount, currency: o.currency, status: "captured", method: "upi" } as never;
    const pay = () => confirmPackagePayment(order, payment, { keyId: "x", keySecret: "x" } as never);
    const mailBefore = skippedMail.length;
    const paid = await pay();
    for (let i = 0; i < 40 && skippedMail.length === mailBefore; i++) await new Promise((r) => setTimeout(r, 250));
    await ensureInvoice(o.id);
    return { o, paid, pay } as const;
  };

  const live = await buy("live");
  if ("error" in live) {
    console.log(`SKIP  F2-T  checkout can't run locally (${live.error})`);
  } else {
    const { o } = live;
    const rows = await q(`select * from referral_commissions where payment_order_id = $1`, [o.id]);
    const c = rows[0];
    check("F2", "a paid sale makes one commission, on what was paid before GST", live.paid.ok && rows.length === 1 && c.base_paise === o.base_amount && c.percent_tenths === 125 && c.commission_paise === Math.floor((o.base_amount * 125) / 1000), c && `${c.commission_paise} of ${o.base_amount} paise`);
    check("F2", "the buyer's discount came off first", o.coupon_discount_paise > 0 && o.total_amount === o.price_before_coupon_paise - o.coupon_discount_paise);
    check("F3", "it's held for that partner's own days", !!c && Math.abs(new Date(c.available_from).getTime() - Date.now() - 10 * DAY) < 120_000);
    await live.pay();
    check("F4", "confirming the same payment again adds nothing", (await q(`select 1 from referral_commissions where payment_order_id = $1`, [o.id])).length === 1);
    check("D6", "a commission can't be deleted", await refused(`delete from referral_commissions where id = $1`, [c.id]));
    const [{ id: payoutId }] = await q<{ id: string }>(`insert into referral_payouts (partner_id, amount_paise, paid_on, method, reference, note) values ($1, 100, now(), 'upi', 'REFCHK1', $2) returning id`, [pid, NOTE]);
    check("D6", "a payout can't be deleted", await refused(`delete from referral_payouts where id = $1`, [payoutId]));
    await q(`insert into referral_payout_proofs (payout_id, content_type, data) values ($1, 'image/png', '\\x89504e47')`, [payoutId]);
    proofPayout = payoutId;
    check("D7", "a proof over 1 MB, or not an image, is refused", (await refused(`update referral_payout_proofs set data = decode(repeat('00', 1048577), 'hex') where payout_id = $1`, [payoutId])) && (await refused(`update referral_payout_proofs set content_type = 'image/svg+xml' where payout_id = $1`, [payoutId])));
    const { readProof } = await import("../../lib/referrals/payout-proof.ts");
    const fakePng = await readProof(new File(["<svg onload=alert(1)>"], "x.png", { type: "image/png" }));
    const tooBig = await readProof(new File([new Uint8Array(1024 * 1024 + 1)], "x.png", { type: "image/png" }));
    check("D7", "the server checks the file itself, whatever the browser says", !fakePng.ok && !tooBig.ok);

    // The ceiling in Settings wins over the code's own percent.
    await setRef(`max_commission_tenths = 50`);
    const capped = await buy("live");
    if (!("error" in capped)) {
      const [k] = await q(`select * from referral_commissions where payment_order_id = $1`, [capped.o.id]);
      check("F5", "the highest commission in Settings caps the code's own", k?.percent_tenths === 50 && k.commission_paise === Math.floor((capped.o.base_amount * 50) / 1000));
    } else check("F5", "the highest commission in Settings caps the code's own", false, capped.error);
    await setRef(`max_commission_tenths = 500`);

    // Pentest R2-I5: a refund in Razorpay reaches the app. The admins' email goes to a stand-in here.
    const { recordRefund } = await import("../../lib/payments/refunds.ts");
    const { balance } = await import("../../lib/referrals/balance.ts");
    const told: string[] = [];
    const tell = async (o: { number: number }, note: string) => void told.push(`${o.number}:${note}`);
    const sale = await buy("live");
    if (!("error" in sale)) {
      const id = sale.o.id;
      const commission = async () => (await q<{ reversed_at: Date | null; reversed_reason: string | null }>(`select reversed_at, reversed_reason from referral_commissions where payment_order_id = $1`, [id]))[0];
      const half = await recordRefund(id, Math.floor(sale.o.total_amount / 2), tell);
      const [afterHalf] = await q<{ refunded_paise: number; status: string }>(`select refunded_paise, status from payment_orders where id = $1`, [id]);
      check("K1", "a partial refund is recorded on the order, which stays paid, and the commission stays", half.recorded && !half.full && afterHalf.refunded_paise === Math.floor(sale.o.total_amount / 2) && afterHalf.status === "paid" && !(await commission()).reversed_at);
      const full = await recordRefund(id, sale.o.total_amount, tell);
      const again = await recordRefund(id, sale.o.total_amount, tell);
      const c2 = await commission();
      check("K2", "a full refund takes back a commission that isn't paid out, once, and the admins are told", full.recorded && full.full && full.reversed === 1 && !!c2.reversed_at && /refunded/.test(c2.reversed_reason ?? "") && !again.recorded && told.length === 2 && /taken back/.test(told[1]));
    } else check("K1", "a refund is recorded", false, sale.error);
    // A commission already paid out stays, and the admins are told to settle it.
    const settled = await buy("live");
    if (!("error" in settled)) {
      await q(`update referral_commissions set available_from = now() - interval '1 day' where payment_order_id = $1`, [settled.o.id]);
      const { db: appDb } = await import("../../lib/db.ts");
      const left = (await balance(appDb as never, pid)).available;
      if (left > 0) await q(`insert into referral_payouts (partner_id, amount_paise, paid_on, method, reference, note) values ($1, $2, now(), 'upi', 'REFCHKPAID', $3)`, [pid, left, NOTE]);
      const r = await recordRefund(settled.o.id, settled.o.total_amount, tell);
      const [kept] = await q<{ reversed_at: Date | null }>(`select reversed_at from referral_commissions where payment_order_id = $1`, [settled.o.id]);
      check("K3", "a full refund on a commission already paid out leaves it, and says so", r.recorded && r.keptPaidOut === 1 && r.reversed === 0 && !kept.reversed_at && /already paid out/.test(told.at(-1) ?? ""));
    } else check("K3", "a refund on a paid-out commission", false, settled.error);

    const before = await partnerView(pid, { signedIn: true });
    const walletBefore = M.balances(before!.sales, before!.payouts);
    const test = await buy("test");
    if (!("error" in test)) {
      const view = await partnerView(pid, { signedIn: true });
      const wallet = M.balances(view!.sales, view!.payouts);
      check("F6", "a test payment shows as a sale but never as money", view!.sales.filter((s) => s.status === "test").length === 1 && wallet.earnedPaise === walletBefore.earnedPaise && wallet.sales === walletBefore.sales);
    } else check("F6", "a test payment shows as a sale but never as money", false, test.error);

    /* ---------------- V: what a partner can see ---------------- */
    const signedIn = JSON.stringify(await partnerView(pid, { signedIn: true }));
    const byLink = JSON.stringify(await partnerView(pid, { signedIn: false }));
    check("V1", "the partner's page data has no buyer email or full name", ![signedIn, byLink].some((j) => j.includes(buyerEmail) || j.includes("Refcheck Buyer")) && signedIn.includes("Refcheck B."));
    check("V2", "they aren't told whether a payout has a proof", !signedIn.includes("hasProof") && !byLink.includes("hasProof"));
    check("V2", "admin-only notes are never in it", ![signedIn, byLink].some((j) => j.includes(NOTE)));
    check("V3", "their own email is there only when signed in", signedIn.includes(pEmail) && !byLink.includes(pEmail));

    /* ---------------- T: the monthly statement ---------------- */
    // Moved to a month long gone, so no other partner on this machine can be in it.
    await q(`update referral_commissions set created_at = '2001-01-15' where id = $1`, [c.id]);
    const feb = (day: number) => new Date(Date.UTC(2001, 1, day, 6));
    const statements = () => skippedMail.filter((m) => m.endsWith(`-> ${pEmail}`)).length;
    await setRef(`statement_day = 5`);
    const early = await sendMonthlyStatements(feb(4));
    await setRef(`statements_enabled = false`);
    const off = await sendMonthlyStatements(feb(6));
    check("T1", "no statement before its day, or when switched off", early.statements === 0 && off.statements === 0 && statements() === 0);
    await setRef(`statements_enabled = true`);
    const first = await sendMonthlyStatements(feb(5));
    const second = await sendMonthlyStatements(feb(6));
    check("T2", "a partner who earned gets it once, and only once", first.statements === 1 && second.statements === 0 && statements() === 1);
    const none = await sendMonthlyStatements(new Date(Date.UTC(2001, 3, 10)));
    check("T3", "nobody gets one for a month without earnings", none.statements === 0);
    await setRef(openRef);
  }

  /* ---------------- G: the master settings at checkout ---------------- */
  await setRef(`program_enabled = false`);
  check("G1", "program off: referral codes are refused", (await reasonFor(code.main)) === "switched_off");
  const started1 = await startPackageCheckout(buyerId, pkgId, code.main);
  if (started1.ok) await markOrder(started1.checkout.orderId, "cancelled", "checks");
  check("G1", "and checkout refuses them too, not just the box", !started1.ok && (started1 as { couponError?: boolean }).couponError === true, started1.ok ? "" : started1.error);
  await setRef(`program_enabled = true, targets = '{ai_interviews}'`);
  check("G2", "codes turned off in one place still work in another", (await reasonFor(code.main)) === "switched_off" && (await reasonFor(code.main, "ai_interviews")) === "ok");
  await setRef(openRef);
  await setCoup(`coupons_enabled = false`);
  check("G3", "coupon codes off leaves referral codes working", (await reasonFor(code.main)) === "ok");
  await setCoup(`coupons_enabled = true, max_percent = 4`);
  const cut = await checkCodeFor(buyerId, code.main, { target: "packages", pricePaise: 50_000 });
  check("G4", "the largest discount in Settings cuts a 10% code to 4%", cut.ok && cut.discountPaise === 2_000);
  await setCoup(`max_percent = 99`);
  await q(`update coupons set referral_terms = jsonb_set(referral_terms, '{packages}', '{"on": true, "discountKind": "amount", "discountValue": 49990, "capPaise": null, "commissionPercent": 10}') where code = $1`, [code.own]);
  await q(`update referral_partners set email = $1 where id = $2`, [`refcheck-own-${run.toLowerCase()}@jobtiva.test`, ownId]);
  check("G4", "with no limit set, a code that would leave under ₹1 is refused, not trimmed", (await reasonFor(code.own)) === "below_charge");
  await setCoup(`max_off_paise = 1500`);
  const cutR = await checkCodeFor(buyerId, code.main, { target: "packages", pricePaise: 50_000 });
  check("G4", "and the rupee limit per order does too", cutR.ok && cutR.discountPaise === 1_500);
  await setCoup(`max_off_paise = null, wrong_tries_per_hour = 3`);
  await q(`insert into coupon_attempts (user_id, code, target, accepted, reason) select $1, 'NOPE' || g, 'packages', false, 'not_found' from generate_series(1, 3) g`, [buyerId]);
  check("G5", "the wrong-code limit follows Settings", await tooManyWrongCodes(buyerId));
  await setCoup(openCoup);

  /* ---------------- L: private links and photos ---------------- */
  const tok = newLinkToken();
  await q(`update referral_partners set link_token_hash = $1, link_active = true, link_expires_at = now() + interval '1 day' where id = $2`, [tok.hash, pid]);
  check("L1", "a private link opens its own partner", (await partnerIdByLink(tok.token)) === pid);
  check("L1", "a wrong one opens nothing", (await partnerIdByLink(newLinkToken().token)) === null && (await partnerIdByLink("' or 1=1 --")) === null);
  check("L2", "only a hash of the link is stored", (await q(`select 1 from referral_partners where link_token_hash = $1`, [tok.token])).length === 0 && tok.hash !== tok.token);
  await setRef(`links_enabled = false`);
  const switchedOff = await partnerIdByLink(tok.token);
  await setRef(`links_enabled = true`);
  await q(`update referral_partners set link_active = false where id = $1`, [pid]);
  const turnedOff = await partnerIdByLink(tok.token);
  await q(`update referral_partners set link_active = true, link_expires_at = now() - interval '1 minute' where id = $1`, [pid]);
  const expired = await partnerIdByLink(tok.token);
  check("L3", "off in Settings, off for the partner, or expired: it stops working", switchedOff === null && turnedOff === null && expired === null);
  await q(`update referral_partners set link_expires_at = now() + interval '1 day' where id = $1`, [pid]);

  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const file = (b: Buffer, name: string) => new File([new Uint8Array(b)], name);
  const svg = await savePartnerPhoto(pid, file(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), "x.png"));
  const big = await savePartnerPhoto(pid, file(Buffer.concat([png, Buffer.alloc(400_000)]), "x.png"));
  check("L4", "a photo that isn't really an image, or is too large, is refused", !svg.ok && !big.ok);
  const saved = await savePartnerPhoto(pid, file(png, "x.png"));
  check("L4", "a real one is saved", saved.ok && ((await partnerPhotoDataUrl(pid)) ?? "").startsWith("data:image/png;base64,"));

  /* ---------------- P: the pages, signed out ---------------- */
  const up = await realFetch(`${APP}/login`, { signal: AbortSignal.timeout(20_000) }).then((r) => r.ok).catch(() => false);
  if (!up) console.log(`SKIP  P     the app isn't running on ${APP}`);
  else {
    const get = (path: string) => realFetch(`${APP}${path}`, { redirect: "manual", signal: AbortSignal.timeout(90_000) });
    const page = await get(`/influencer/r/${tok.token}`);
    const html = await page.text();
    check("P1", "the private link page opens, with the photo", page.status === 200 && html.includes("data:image/png;base64,"));
    check("P1", "and holds no note, partner email or buyer email", !html.includes(NOTE) && !html.includes(pEmail) && !html.includes(buyerEmail));
    check("P1", "it's kept out of search engines", /<meta name="robots" content="noindex/.test(html));
    check("P2", "a wrong link is a plain 404", (await get(`/influencer/r/${newLinkToken().token}`)).status === 404);
    check("P3", "the dashboard needs a sign-in", (await get("/influencer/dashboard")).headers.get("location")?.endsWith("/influencer") === true);
    if (proofPayout) {
      const proof = await get(`/api/admin/payout-proof/${proofPayout}`);
      check("P4", "a transfer proof needs an admin", proof.status >= 300 && proof.status < 400 && !!proof.headers.get("location")?.includes("/jmp-admin/login"), `status ${proof.status}`);
    }
    check("P4", "a photo's own address needs a sign-in", (await get(`/api/partner-photo/${pid}`)).status === 404);
    const post = (path: string, body: unknown) => realFetch(`${APP}/api/partner-auth${path}`, { method: "POST", headers: { "content-type": "application/json", origin: APP }, body: JSON.stringify(body) });
    const signUp = await post("/sign-up/email", { name: "X", email: `refcheck-new-${run.toLowerCase()}@jobtiva.test`, password: "Checks-12345!" });
    const made = await q(`select 1 from referral_partners where email = $1`, [`refcheck-new-${run.toLowerCase()}@jobtiva.test`]);
    check("P5", "nobody can sign up as a partner", !signUp.ok && made.length === 0, `status ${signUp.status}`);
    await setRef(`sign_in_enabled = false`);
    const closed = await post("/sign-in/email", { email: pEmail, password: "x" });
    await setRef(`sign_in_enabled = true`);
    check("P6", "partner sign-in off refuses sign-ins", closed.status === 403);
    const camera = async (path: string) => /camera=\(self\)/.test((await get(path)).headers.get("permissions-policy") ?? "");
    check("P7", "the camera stays off on public pages", (await camera("/influencer")) && !(await camera("/login")));
  }
} catch (e) {
  check("X0", "the checks ran to the end", false, e instanceof Error ? (e.stack ?? e.message) : String(e));
} finally {
  // Remove everything made here, and put every setting back.
  const c = await db.connect();
  try {
    await c.query("begin");
    // Skips the never-delete guards; also foreign-key actions, so order matters.
    await c.query("set local session_replication_role = replica");
    const orders = (await c.query(`select id from payment_orders where user_id = $1`, [buyerId])).rows.map((r) => r.id);
    const purchases = (await c.query(`select id from interview_package_purchases where user_id = $1`, [buyerId])).rows.map((r) => r.id);
    await c.query(`delete from referral_commissions where partner_id = any($1::text[])`, [partners]);
    await c.query(`delete from referral_payout_proofs where payout_id in (select id from referral_payouts where partner_id = any($1::text[]))`, [partners]);
    await c.query(`delete from referral_payouts where partner_id = any($1::text[])`, [partners]);
    await c.query(`delete from coupon_redemptions where code = any($1::text[])`, [codes]);
    await c.query(`delete from coupon_attempts where user_id = $1`, [buyerId]);
    await c.query(`delete from interview_credits where purchase_id = any($1::uuid[])`, [purchases]);
    await c.query(`delete from interview_package_purchases where id = any($1::uuid[])`, [purchases]);
    await c.query(`delete from invoices where order_id = any($1::uuid[])`, [orders]);
    await c.query(`delete from payment_orders where id = any($1::uuid[])`, [orders]);
    await c.query(`delete from coupons where code = any($1::text[])`, [codes]);
    await c.query(`delete from referral_partner_photos where partner_id = any($1::text[])`, [partners]);
    await c.query(`delete from referral_partners where id = any($1::text[])`, [partners]);
    await c.query(`delete from "user" where id = $1`, [gmailBuyerId]);
    if (pkgId) {
      await c.query(`delete from interview_package_items where package_id = $1`, [pkgId]);
      await c.query(`delete from interview_packages where id = $1`, [pkgId]);
    }
    await c.query(`delete from billing_profiles where user_id = $1`, [buyerId]);
    await c.query(`delete from "user" where id = $1`, [buyerId]);
    await c.query(`delete from invoice_counters`);
    for (const r of countersBefore) await c.query(`insert into invoice_counters (series, last_seq, updated_at) values ($1, $2, $3)`, [r.series, r.last_seq, r.updated_at]);
    if (moduleBefore) await c.query(`update mock_interview_config set ai_state = $1 where id = 'app'`, [moduleBefore.ai_state]);
    for (const [table, row] of [["referral_config", refBefore], ["coupon_config", coupBefore]] as const) {
      const back = restoreRow(table, row);
      if (back) await c.query(back.sql, back.values);
      else await c.query(`delete from ${table} where id = 'app'`);
    }
    await c.query("commit");
  } catch (e) {
    await c.query("rollback");
    console.error("Cleanup failed (needs a local superuser database account):", e instanceof Error ? e.message : e);
  } finally {
    c.release();
  }
  const [left] = await q(
    `select (select count(*) from "user" where id = $1)::int + (select count(*) from referral_partners where id = any($2::text[]))::int
          + (select count(*) from coupons where code = any($3::text[]))::int + (select count(*) from payment_orders where user_email = $4)::int
          + (select count(*) from interview_package_purchases where user_id = $1)::int + (select count(*) from invoices where created_at >= $5 and doc::text like '%Referral checks pack%')::int as n`,
    [buyerId, partners, codes, buyerEmail, started],
  );
  const same = async (table: string, row: unknown) => JSON.stringify((await q(`select * from ${table} where id = 'app'`))[0]) === JSON.stringify(row);
  check("Z1", "nothing reached Razorpay or anywhere else", strayCalls.length === 0, strayCalls.join(", "));
  check("Z2", "everything made was removed", left.n === 0, left.n ? `${left.n} left` : "");
  check("Z3", "every setting is exactly as it was", (await same("referral_config", refBefore)) && (await same("coupon_config", coupBefore)) && (await q<{ ai_state: string }>(`select ai_state from mock_interview_config where id = 'app'`))[0]?.ai_state === moduleBefore?.ai_state);
  const countersAfter = await q(`select series, last_seq, updated_at from invoice_counters`);
  check("Z3", "invoice numbering is as it was", JSON.stringify([...countersAfter].sort((a, b) => a.series.localeCompare(b.series))) === JSON.stringify([...countersBefore].sort((a, b) => a.series.localeCompare(b.series))));
}

await db.end();
console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
