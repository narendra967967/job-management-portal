// AI interview package checks (docs/interview-packs/spec.md, step 4), run
// before a deploy. From the repo root, against the local stack:
//
//   node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/interview-packs-checks.mts
//
// Covers prices and guardrails, the database guards, buying (with Razorpay
// stood in), frozen purchases, using credits (exact match, order of use, no
// double use when two bookings race), expiry and the reminder, user scoping
// and admin-only actions. Works on the local test user (LOCAL_TEST_EMAIL) and
// a throwaway package; everything it makes is removed at the end (a superuser
// session skips the never-delete guard) and every setting it changes is put
// back as it was. If the test user has a real address, it really gets the
// receipt and reminder (owner's choice, December 12, 2026); a .test address is
// only logged. Nothing reaches Razorpay. Prints PASS/FAIL, exits non-zero on
// any FAIL.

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
    return Response.json({ id: `order_PKCHK${Date.now()}${razorpayOrders.length}`, amount: body.amount, currency: body.currency, status: "created" });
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

const model = await import("../../lib/mock-interviews/packages-model.ts");
const { aiInterviewQuote } = await import("../../lib/mock-interviews/model.ts");

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
// Raw rows from many tables are read loosely here; the checks compare plain values.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const q = async <T = Record<string, any>>(sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as T[];

/* ---------------- S: the code is wired the way the spec says ---------------- */
{
  const admin = read("actions/admin-packages.ts");
  const exported = admin.match(/^export async function \w+/gm) ?? [];
  const guarded = admin.match(/^export async function \w+\([^)]*\)[^{]*\{\n\s+const adminId = await requireAdmin\(\);|^export async function \w+\([^)]*\)[^{]*\{\n\s+await requireAdmin\(\);/gm) ?? [];
  check("S1", "every admin package action starts with requireAdmin", exported.length > 0 && guarded.length === exported.length, `${guarded.length}/${exported.length}`);
  const buyer = read("actions/packages.ts");
  check("S1", "the buyer's checkout needs a session that isn't deactivated, and takes only a package id and a code, never a price", /const me = await enabledUser\(\);\s*if \("error" in me\) return/.test(buyer) && /startPackageCheckout\(userId, p\.data, c\.data\)/.test(buyer) && !/(price|amount|paise)\w*:/i.test(buyer));
  const orders = read("lib/payments/package-orders.ts");
  check("S2", "the price is worked out on the server from the package and today's rates", /packagePrices\(pk\.items, moduleSettings\.pricing, pk\.discountPercent\)/.test(orders));
  check("S2", "the payment is checked against the order's own amount", /payment\.amount !== order\.totalAmount/.test(orders));
  check("S2", "credits are made from the order's frozen copy", /const snap = o\.packageSnapshot/.test(orders) && /snapshot: snap/.test(orders));
  check("S2", "packages are only sold while AI interviews are open", /aiInterviewsOpen\(moduleSettings\)/.test(orders));
  const shared = read("lib/payments/orders.ts");
  check("S3", "the shared payment code hands package orders on", /order\.kind === "ai_interview_package"\) return confirmPackagePayment/.test(shared) && /o\.kind === "ai_interview_package"\) return sendPackageReceipt/.test(shared));
  check("S3", "both package emails go through Email templates", /sendTemplateEmail\("interview_package_receipt"/.test(orders) && /sendTemplateEmail\("interview_credits_expiring"/.test(read("lib/mock-interviews/package-reminders.ts")));
  check("S3", "the credit reminder runs in the daily mock interviews job", /sendCreditExpiryReminders\(now\)/.test(read("lib/mock-interviews/engine.ts")));
  const booking = read("lib/mock-interviews/booking.ts");
  check("S4", "booking looks for a credit only after the plan's interviews", booking.indexOf('coverage = "plan"') < booking.indexOf('coverage = "pack"') && booking.indexOf('coverage = "pack"') < booking.indexOf("aiInterviewQuote(v.durationMin"));
  check("S4", "a credit is claimed with a guarded update", /\.set\(\{ usedAt: new Date\(\), usedByInterviewId: row\.id \}\)[\s\S]{0,200}usedAt\} is null/.test(booking));
  check("S5", "data retention never touches purchases or credits", !/interview_package|interviewPackage|interview_credits|interviewCredits/.test(read("lib/retention.ts")));
  const data = read("lib/mock-interviews/packages-data.ts");
  check("S6", "the buyer's credits are read for that user only", /where c\.user_id = \$\{userId\}/.test(data));
}

/* ---------------- P: prices and guardrails (pure) ---------------- */
{
  const pricing = {
    Easy: { ratePerMinutePaise: 400, discountOn: true, discountPercent: 25 },
    Medium: { ratePerMinutePaise: 500, discountOn: true, discountPercent: 30 },
    Hard: { ratePerMinutePaise: 600, discountOn: false, discountPercent: 0 },
  } as const;
  const items = [
    { difficulty: "Easy" as const, durationMin: 15, count: 2 },
    { difficulty: "Medium" as const, durationMin: 30, count: 3 },
  ];
  const e = aiInterviewQuote(15, pricing.Easy);
  const m = aiInterviewQuote(30, pricing.Medium);
  const p = model.packagePrices(items, pricing, 30);
  check("P1", "actual price = list rate × minutes × count, added up", p.actual === e.full * 2 + m.full * 3, String(p.actual));
  check("P1", "one-by-one uses each level's discount", p.oneByOne === e.final * 2 + m.final * 3);
  check("P1", "package price = actual less the package discount, to the rupee", p.package === Math.round((p.actual * 0.7) / 100) * 100 && p.package % 100 === 0);
  check("P1", "Save % is against the actual price", model.savingPercent({ actual: p.actual, package: p.package }) === 30);
  const s = { gatewayFeePercent: 2.36, minMarginPercent: 30, costEstimatePaisePerMin: { Easy: 40, Medium: 60, Hard: 90 }, minSample: 10 };
  const cheap = model.packageChecks(p, p.package * 2, s);
  check("P2", "a price under AI cost + fee is below cost (can't go active)", cheap.belowCost && !cheap.lowMargin);
  const thin = model.packageChecks(p, Math.round(p.package * 0.8), s);
  check("P2", "a thin margin asks to confirm", !thin.belowCost && thin.lowMargin);
  check("P2", "a package dearer than one by one is flagged", model.packageChecks(model.packagePrices(items, pricing, 0), 0, s).dearerThanOneByOne);
  const basis = model.costBasis({ Easy: { paisePerMin: 55, interviews: 3, typicalShare: 0.5 } }, s);
  check("P3", "real cost is used only after enough interviews", basis.Easy.source === "estimate" && basis.Easy.paisePerMin === 40);
  const basis2 = model.costBasis({ Easy: { paisePerMin: 55, interviews: 12, typicalShare: 0.5 } }, s);
  check("P3", "then the real average takes over", basis2.Easy.source === "real" && basis2.Easy.paisePerMin === 55);
  check("P3", "worst case = full length × the rate", model.packageCost([{ difficulty: "Easy", durationMin: 15, count: 2 }], basis2, "worst") === 15 * 2 * 55);
  const basis3 = model.costBasis({ Easy: { paisePerMin: 55, interviews: 3, typicalShare: 0.5 }, all: { paisePerMin: 74, interviews: 2, typicalShare: 0.5 } }, s);
  check("P3", "an estimate below what interviews have cost so far isn't used", basis3.Easy.source === "recent" && basis3.Easy.paisePerMin === 74 && basis3.Medium.paisePerMin === 74 && basis3.Hard.source === "estimate" && basis3.Hard.paisePerMin === 90);
  {
    const { lossesWith, termsOfCode, withCode } = await import("../../lib/coupons/profit.ts");
    const offer = { target: "packages" as const, label: "Pack", pricePaise: 13500, costPaise: 11250 };
    const open = { on: true, discountKind: "percent" as const, discountValue: 15, capPaise: null, commissionPercent: 20 };
    const referral = termsOfCode({ code: "REF", kind: "referral", value: 0, capPaise: null, targets: [], minOrderPaise: null, referralTerms: { plans: open, packages: open, ai_interviews: { ...open, on: false } } });
    const half = { code: "HALF", kind: "percent" as const, value: 50, capPaise: 1000, targets: ["packages" as const], minOrderPaise: null };
    const r = withCode(offer, referral.find((t) => t.target === "packages")!, 2.36)!;
    check("P6", "a referral code takes off its discount, the partner's commission and the fee", r.paidPaise === 11475 && r.commissionPaise === 2295 && r.profitPaise === Math.round(11475 - 270.81 - 2295 - 11250), String(r.profitPaise));
    check("P6", "a switched-off target, a free interview code and an order under the minimum are left out", referral.length === 2 && termsOfCode({ ...half, kind: "free_interview" }).length === 0 && lossesWith([offer], termsOfCode({ ...half, value: 99, capPaise: null, minOrderPaise: 99_999 }), 2.36).length === 0);
    check("P6", "a cap is respected, and only sales at a loss are listed, the worst first", withCode(offer, termsOfCode(half)[0], 2.36)!.paidPaise === 12500 && lossesWith([offer, { ...offer, label: "Dear", costPaise: 1000 }], [...referral, ...termsOfCode({ ...half, capPaise: null })], 2.36).map((l) => l.code.code).join() === "HALF,REF");
  }
  const errs = model.packageErrors({ name: "X", description: "", validityDays: 3, discountPercent: 95, items: [...items, items[0]] });
  check("P4", "bad names, validity, discount and a type listed twice are refused", errs.length >= 4, errs.join(" / "));
  const split = model.splitByListPrice(items, [e.full, m.full], 12345);
  check("P5", "credit values add up to the amount exactly", split.length === 5 && split.reduce((a, b) => a + b, 0) === 12345);
  check("P5", "and follow the list prices", split[2] > split[0]);
}

/* ---------------- D: database guards (rolled back) ---------------- */
{
  const c = await db.connect();
  const tryIt = async (sql: string, params: unknown[] = []) => {
    await c.query("savepoint s");
    try {
      await c.query(sql, params);
      await c.query("release savepoint s");
      return "";
    } catch (e) {
      await c.query("rollback to savepoint s");
      return e instanceof Error ? e.message : String(e);
    }
  };
  try {
    await c.query("begin");
    const [u] = (await c.query(`select id from "user" order by created_at limit 1`)).rows;
    const [{ id: pk }] = (await c.query(`insert into interview_packages (name, validity_days, discount_percent) values ('Guard check', 90, 30) returning id`)).rows;
    await c.query(`insert into interview_package_items (package_id, difficulty, duration_min, count) values ($1, 'Easy', 15, 2)`, [pk]);
    check("D1", "the same type can't be listed twice", /duplicate key/.test(await tryIt(`insert into interview_package_items (package_id, difficulty, duration_min, count) values ($1, 'Easy', 15, 1)`, [pk])));
    check("D1", "Active needs the first-on-sale date (the lock)", /interview_packages_active_ck/.test(await tryIt(`update interview_packages set status = 'active' where id = $1`, [pk])));
    check("D1", "a count of 0 is refused", /interview_package_items_count_ck/.test(await tryIt(`insert into interview_package_items (package_id, difficulty, duration_min, count) values ($1, 'Hard', 60, 0)`, [pk])));
    const base = `insert into interview_package_purchases (user_id, package_name, items, actual_paise, one_by_one_paise, price_paise, validity_days, expires_at, source, note) values ($1, 'X', '[]', 0, 0, 0, 90, now() + interval '90 days', $2, $3)`;
    check("D2", "credits given by admin need a reason", /source_rules_ck/.test(await tryIt(base, [u?.id ?? null, "admin", null])));
    check("D2", "a paid purchase needs its payment", /source_rules_ck/.test(await tryIt(base, [u?.id ?? null, "paid", null])));
    const [{ id: pu }] = (await c.query(base + " returning id", [u?.id ?? null, "admin", "Guard check note"])).rows;
    const [{ id: cr }] = (await c.query(`insert into interview_credits (purchase_id, user_id, difficulty, duration_min, expires_at) values ($1, $2, 'Easy', 15, now() + interval '90 days') returning id`, [pu, u?.id ?? null])).rows;
    check("D3", "a credit can't be deleted", /never deleted/.test(await tryIt(`delete from interview_credits where id = $1`, [cr])));
    check("D3", "a purchase can't be deleted", /never deleted/.test(await tryIt(`delete from interview_package_purchases where id = $1`, [pu])));
    check("D4", "a package booking must name its credit and cost nothing", /ai_interviews_pack_ck/.test(await tryIt(`update ai_interviews set coverage = 'pack' where id = (select id from ai_interviews limit 1)`)) || (await q(`select 1 from ai_interviews limit 1`)).length === 0);
    check("D4", "a package order must carry its snapshot", /payment_orders_package_ck/.test(await tryIt(`update payment_orders set kind = 'ai_interview_package', period = null where id = (select id from payment_orders where kind = 'ai_interview' limit 1)`)) || (await q(`select 1 from payment_orders where kind = 'ai_interview' limit 1`)).length === 0);
  } finally {
    await c.query("rollback");
    c.release();
  }
}

/* ---------------- B, F, U, E, R: the real flows on the test user ---------------- */

const testEmail = process.env.LOCAL_TEST_EMAIL ?? "";
const [tu] = testEmail ? await q<{ id: string; name: string; email: string }>(`select id, name, email from "user" where lower(email) = lower($1)`, [testEmail]) : [];
const [otherUser] = tu ? await q<{ id: string }>(`select id from "user" where id <> $1 order by created_at limit 1`, [tu.id]) : [];
if (!tu) {
  console.log("SKIP  B-R  no local test user (LOCAL_TEST_EMAIL)");
} else {
  const { startPackageCheckout, confirmPackagePayment } = await import("../../lib/payments/package-orders.ts");
  const { ensureInvoice } = await import("../../lib/invoices/issue.ts");
  const { bookAiInterview } = await import("../../lib/mock-interviews/booking.ts");
  const { listMyCredits } = await import("../../lib/mock-interviews/packages-data.ts");
  const { sendCreditExpiryReminders } = await import("../../lib/mock-interviews/package-reminders.ts");
  const { getModuleSettings } = await import("../../lib/mock-interviews/config.ts");
  const { INDUSTRIES } = await import("../../lib/mock-interviews/model.ts");

  const started = new Date(Date.now() - 1000);
  // What was emailed to the test user: a .test address is only logged in
  // development; a real one really gets it, so that's read from the sent-email log.
  const mailed = async () => [
    ...skippedMail,
    ...(await q<{ subject: string }>(`select subject from sent_email_log where lower(to_address) = lower($1) and sent_at >= $2 and status = 'sent'`, [testEmail, started])).map((r) => r.subject),
  ];
  const countersBefore = await q(`select series, last_seq, updated_at from invoice_counters`);
  const [cfgBefore] = await q<{ ai_state: string }>(`select ai_state from mock_interview_config where id = 'app'`);
  let pkgId = "";
  try {
    // A throwaway package on sale: 2 × Hard 45 min (a type the test user is unlikely to have).
    [{ id: pkgId }] = await q<{ id: string }>(
      `insert into interview_packages (name, validity_days, discount_percent, status, first_activated_at) values ('Checks pack', 30, 20, 'active', now()) returning id`,
    );
    await q(`insert into interview_package_items (package_id, difficulty, duration_min, count) values ($1, 'Hard', 45, 2)`, [pkgId]);
    if (cfgBefore?.ai_state !== "open") await q(`update mock_interview_config set ai_state = 'open' where id = 'app'`);

    // B: buying
    const start = await startPackageCheckout(tu.id, pkgId);
    if (!start.ok) {
      console.log(`SKIP  B-R  checkout can't run locally (${start.error})`);
    } else {
      const [o] = await q(`select * from payment_orders where id = $1`, [start.checkout.orderId]);
      check("B1", "checkout makes an ai_interview_package order with a frozen copy", o.kind === "ai_interview_package" && o.package_snapshot?.name === "Checks pack" && o.package_snapshot.items.length === 1);
      check("B1", "the amount charged is the package price, GST included", o.total_amount === o.package_snapshot.pricePaise && razorpayOrders.at(-1) === o.total_amount);

      // F: the package changes after checkout; the purchase keeps what was sold (P23).
      await q(`update interview_packages set name = 'Renamed after checkout', validity_days = 90 where id = $1`, [pkgId]);
      const order = { ...o, gatewayOrderId: o.gateway_order_id, totalAmount: o.total_amount, currency: o.currency };
      const pay = { id: `pay_PKCHK${Date.now()}`, order_id: o.gateway_order_id, amount: o.total_amount, currency: o.currency, status: "captured", method: "upi" };
      const creds = { keyId: "x", keySecret: "x" };
      const r1 = await confirmPackagePayment(order as never, pay as never, creds as never);
      const r2 = await confirmPackagePayment(order as never, pay as never, creds as never);
      check("B2", "confirming the payment works, and twice changes nothing", r1.ok && !r1.alreadyPaid && r2.ok && r2.alreadyPaid);
      const wrong = await confirmPackagePayment(order as never, { ...pay, amount: pay.amount - 100 } as never, creds as never);
      check("B2", "a payment for the wrong amount is refused", !wrong.ok);
      const [purchase] = await q(`select * from interview_package_purchases where payment_order_id = $1`, [o.id]);
      const credits = await q(`select * from interview_credits where purchase_id = $1`, [purchase?.id]);
      check("B3", "one purchase and one credit per interview", !!purchase && credits.length === 2);
      check("B3", "credit values add up to what was earned before GST", credits.reduce((n, c) => n + c.value_paise, 0) === o.base_amount);
      check("F1", "the purchase keeps the name and validity that were sold", purchase?.package_name === "Checks pack" && purchase.validity_days === 30);
      // The invoice and receipt are made in the background after payment; wait for the receipt (up to 10 s).
      for (let t = 0; t < 80 && !(await mailed()).some((m) => m.startsWith("Payment received: Checks pack")); t++) await new Promise((r) => setTimeout(r, 250));
      const inv = await ensureInvoice(o.id);
      const [doc] = await q(`select doc from invoices where order_id = $1`, [o.id]);
      check("B4", "an invoice is issued with one line per type, adding up", !!inv && doc?.doc.lines.length === 1 && doc.doc.lines[0].quantity === 2 && doc.doc.lines[0].taxable === o.base_amount);
      check("B4", "the receipt goes out through its template", (await mailed()).some((s) => s.startsWith("Payment received: Checks pack")));

      // Not on sale: archived, or AI interviews closed.
      await q(`update interview_packages set status = 'archived' where id = $1`, [pkgId]);
      check("B5", "an archived package can't be bought", !(await startPackageCheckout(tu.id, pkgId)).ok);
      await q(`update interview_packages set status = 'active' where id = $1`, [pkgId]);
      await q(`update mock_interview_config set ai_state = 'coming_soon' where id = 'app'`);
      check("B5", "nothing is sold while AI interviews are Coming soon", !(await startPackageCheckout(tu.id, pkgId)).ok);
      await q(`update mock_interview_config set ai_state = 'open' where id = 'app'`);

      // S6 at runtime: another user never sees these credits.
      const mine = await listMyCredits(tu.id);
      check("S6", "the buyer sees their credits", mine.some((c) => c.purchaseId === purchase.id && c.left === 2));
      if (otherUser) check("S6", "another user doesn't", !(await listMyCredits(otherUser.id)).some((c) => c.purchaseId === purchase.id));

      // U: using credits
      const settings = await getModuleSettings();
      const form = (difficulty: string, durationMin: number) => {
        const f = new FormData();
        f.set("setup", JSON.stringify({ role: "Package checks", industry: INDUSTRIES[0], industryOther: "", category: settings.categories[0], difficulty, durationMin, topics: [], leadId: null, resumeMode: "paste", resumeId: null, resumeText: "Experienced engineer. ".repeat(20), jdMode: "general", jdLeadId: null, jdText: "" }));
        return f;
      };
      const coverageOf = async (r: { ok: boolean; id?: string }) => (r.ok && r.id ? (await q(`select coverage from ai_interviews where id = $1`, [r.id]))[0]?.coverage : "none");
      // The plan's own interviews come first: use them up (if any) with a type that has no credit.
      let drained = 0;
      for (; drained < 15; drained++) {
        const cov = await coverageOf(await bookAiInterview(tu.id, form("Easy", 15)));
        if (cov !== "plan" && cov !== "free") break;
      }
      check("U1", "a different level or length never uses a credit", !(await q(`select 1 from interview_credits where purchase_id = $1 and used_at is not null`, [purchase.id])).length);
      if (settings.durations.includes(45)) {
        // Two bookings at once with two credits left, then a third: the third isn't covered by a credit.
        const [a, b] = await Promise.all([bookAiInterview(tu.id, form("Hard", 45)), bookAiInterview(tu.id, form("Hard", 45))]);
        const covs = [await coverageOf(a), await coverageOf(b)];
        check("U2", "two bookings at once each take their own credit", covs.every((c) => c === "pack"), covs.join(", "));
        const used = await q(`select used_by_interview_id from interview_credits where purchase_id = $1 and used_at is not null`, [purchase.id]);
        check("U2", "no credit is used twice", used.length === 2 && new Set(used.map((r) => r.used_by_interview_id)).size === 2);
        const third = await coverageOf(await bookAiInterview(tu.id, form("Hard", 45)));
        check("U3", "with the credits used up, the next one isn't covered by a credit", third !== "pack", third);
      } else console.log("SKIP  U2-U3  45-minute interviews are switched off locally");

      // E: expiry. A fresh admin-style purchase whose credit has expired is never used.
      const { grantPackage } = await import("../../lib/mock-interviews/package-purchases.ts");
      const { db: appDb } = await import("../../lib/db.ts");
      const g = await appDb.transaction((tx: unknown) =>
        grantPackage(tx as never, {
          userId: tu.id,
          userName: tu.name,
          userEmail: tu.email,
          source: "admin",
          note: "Package checks: expiry",
          earnedPaise: 0,
          pricing: settings.pricing,
          snapshot: { packageId: pkgId, name: "Checks pack", items: [{ difficulty: "Medium", durationMin: 60, count: 1 }], actualPaise: 0, oneByOnePaise: 0, pricePaise: 0, validityDays: 30 },
        }),
      );
      check("E0", "admin-given credits are free and marked as added by admin", (await q(`select source, price_paise from interview_package_purchases where id = $1`, [g.purchaseId]))[0]?.source === "admin");
      await q(`update interview_credits set expires_at = now() - interval '1 minute' where purchase_id = $1`, [g.purchaseId]);
      if (settings.durations.includes(60)) {
        const cov = await coverageOf(await bookAiInterview(tu.id, form("Medium", 60)));
        check("E1", "an expired credit isn't used", cov !== "pack", cov);
      }
      check("E1", "and drops off the buyer's credits", !(await listMyCredits(tu.id)).some((c) => c.purchaseId === g.purchaseId));
      // R: the reminder, once.
      await q(`update interview_credits set expires_at = now() + interval '3 days' - interval '1 hour' where purchase_id = $1`, [g.purchaseId]);
      await q(`update interview_package_purchases set expires_at = now() + interval '3 days' - interval '1 hour' where id = $1`, [g.purchaseId]);
      await sendCreditExpiryReminders();
      for (let t = 0; t < 40 && !(await mailed()).some((s) => /expire in 3 days/.test(s)); t++) await new Promise((r) => setTimeout(r, 250));
      const [sent] = await q(`select expiry_reminder_sent_at from interview_package_purchases where id = $1`, [g.purchaseId]);
      check("R1", "credits expiring within 7 days get the reminder", !!sent?.expiry_reminder_sent_at && (await mailed()).some((s) => /expire in 3 days/.test(s)));
      const before = (await mailed()).filter((s) => /expire in/.test(s)).length;
      await sendCreditExpiryReminders();
      await new Promise((r) => setTimeout(r, 1500));
      check("R1", "only once", (await mailed()).filter((s) => /expire in/.test(s)).length === before);
    }
  } catch (e) {
    check("B0", "the flows ran", false, e instanceof Error ? e.stack ?? e.message : String(e));
  } finally {
    // Remove everything made for the test user since the run started, and put settings back.
    // A booking's job brief runs in the background: let each finish before cleaning up,
    // so none logs an event for an interview already deleted.
    for (let n = 0; n < 50; n++) {
      const [w] = (await db.query(`select count(*)::int n from ai_interviews i where i.user_id = $1 and i.created_at >= $2 and not exists (select 1 from ai_interview_events e where e.interview_id = i.id and e.kind = 'brief')`, [tu.id, started])).rows;
      if (!w.n) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const c = await db.connect();
    try {
      await c.query("begin");
      await c.query("set local session_replication_role = replica");
      const orders = (await c.query(`select id from payment_orders where user_id = $1 and created_at >= $2`, [tu.id, started])).rows.map((r) => r.id);
      const purchases = (await c.query(`select id from interview_package_purchases where user_id = $1 and created_at >= $2`, [tu.id, started])).rows.map((r) => r.id);
      await c.query(`delete from interview_credits where purchase_id = any($1::uuid[])`, [purchases]);
      await c.query(`delete from interview_package_purchases where id = any($1::uuid[])`, [purchases]);
      await c.query(`delete from invoices where order_id = any($1::uuid[])`, [orders]);
      await c.query(`delete from payment_orders where id = any($1::uuid[])`, [orders]);
      // Give back any credit of the account's own that a test booking used: in replica
      // mode the foreign key's ON DELETE SET NULL doesn't run, so it's done here.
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
    const left = await q(
      `select (select count(*) from payment_orders where user_id = $1 and created_at >= $2)::int
            + (select count(*) from interview_package_purchases where user_id = $1 and created_at >= $2)::int
            + (select count(*) from ai_interviews where user_id = $1 and created_at >= $2)::int
            + (select count(*) from interview_packages where id = $3)::int as n`,
      [tu.id, started, pkgId || null],
    );
    const [cfgAfter] = await q<{ ai_state: string }>(`select ai_state from mock_interview_config where id = 'app'`);
    check("Z1", "nothing reached Razorpay or anywhere else", strayCalls.length === 0, strayCalls.join(", "));
    check("Z2", "everything made was removed, and settings are as they were", left[0].n === 0 && cfgAfter?.ai_state === cfgBefore?.ai_state);
  }
}

await db.end();
// Replica mode skips the foreign key's ON DELETE CASCADE, so a package's items must
// be removed by hand; none may be left pointing at a package that's gone (pentest R2-L5).
{
  const o = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await o.connect();
  const [{ n }] = (await o.query(`select count(*)::int n from interview_package_items i where not exists (select 1 from interview_packages p where p.id = i.package_id)`)).rows;
  await o.end();
  check("Z9", "no package items are left without their package", n === 0, `${n} orphans`);
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
