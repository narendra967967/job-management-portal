// Plan-switch credit checks (security pentest round 2, R2-L7), run before a
// deploy. No database, no app server:
//
//   node --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/plan-credit-checks.mts
//
// When a running paid plan is switched, its days left turn into days on the new
// plan. Each day is worth what was paid for it (lib/billing-model.ts
// paidTermValue): a one-month renewal can't re-price a year of days, a discount
// code isn't carried over at the list price, and days no payment covers are
// worth nothing. The cases are the report's, with Pro ₹399 / ₹3,499 and Premium
// ₹199 / ₹1,799.

import { readFileSync } from "node:fs";

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(3)} ${name}${detail ? `  (${detail})` : ""}`);
}
const read = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");

const M = await import("../../lib/billing-model.ts");
const DAY = 86_400_000;
const now = new Date("2027-03-01T10:00:00Z");
const at = (days: number) => new Date(now.getTime() + days * DAY).toISOString();
const noTax = { gstRegistered: false, taxRate: 0, pricesIncludeTax: false };
const gstIn = { gstRegistered: true, taxRate: 18, pricesIncludeTax: true };

const pro = { id: "pro", name: "Pro", currency: "INR", monthlyPrice: 399, yearlyPrice: 3499 };
const premium = { id: "premium", name: "Premium", currency: "INR", monthlyPrice: 199, yearlyPrice: 1799 };
type Term = { startsAt: string; endsAt: string; paidPaise: number; period: "monthly" | "yearly" };
const onPro = (expiresInDays: number, paidTerms: Term[]) => ({ planId: "pro", name: "Pro", isFree: false, monthlyPrice: 399, yearlyPrice: 3499, expiresAt: at(expiresInDays), paidTerms });
const credit = (current: ReturnType<typeof onPro>, tax = noTax) =>
  M.quote({ plan: premium as never, period: "monthly", current: current as never, tax, now }).creditDays;

const yearly: Term = { startsAt: at(-65), endsAt: at(300), paidPaise: 349_900, period: "yearly" };
const renewal: Term = { startsAt: at(300), endsAt: at(330), paidPaise: 39_900, period: "monthly" };

const a = credit(onPro(300, [yearly]));
check("C1", "Pro yearly with 300 days left switches to 433 Premium monthly days, as before", a === 433, String(a));
const b = credit(onPro(330, [yearly, renewal]));
check("C2", "a one-month renewal adds its own month's worth, not a re-priced year (493, was 662)", b === 493, String(b));
const c = credit(onPro(365, []));
check("C3", "days an admin gave, with no payment behind them, are worth nothing (was 732)", c === 0, String(c));
const extended = credit(onPro(400, [yearly]));
check("C4", "days an admin added past a paid term are worth nothing either", extended === 433, String(extended));
const half = credit(onPro(300, [{ ...yearly, paidPaise: 174_950 }]));
check("C5", "a discount code counts at what was paid, not the list price", half === 216, String(half));
const both = credit(onPro(300, [yearly, { ...yearly, paidPaise: 100_000 }]));
check("C6", "a day two orders cover counts once, at the lower value", both === Math.floor((300 * 100_000) / 365 / (19_900 / 30)), String(both));
// A yearly term carrying 40 credit days in: all 405 days at what the year cost per day.
const carried = credit(onPro(405, [{ startsAt: at(0), endsAt: at(405), paidPaise: 349_900, period: "yearly" }]));
check("C7", "credit days carried in with an order count at that order's daily value", carried === Math.floor((405 * 349_900) / 365 / (19_900 / 30)), String(carried));
// With GST inside the price, both sides are before GST, so the answer is the same.
const gstPaid = { ...yearly, paidPaise: Math.round(349_900 / 1.18) };
const g = credit(onPro(300, [gstPaid]), gstIn);
check("C8", "with GST included in prices, both sides are counted before GST", g === 433, String(g));
const renew = M.quote({ plan: pro as never, period: "monthly", current: onPro(300, [yearly]) as never, tax: noTax, now });
check("C9", "renewing the same plan gives no credit and starts at the current end", renew.kind === "renew" && renew.creditDays === 0 && renew.startsAt === at(300));

// R2-L9: Pro yearly → Premium monthly → Pro monthly → Premium again. At the last switch only
// the Pro monthly order counts: the yearly one's days were carried into Premium already.
const roundTrip = [
  { planId: "pro", paidAt: at(-3), startsAt: at(-3), endsAt: at(362), paidPaise: 349_900, period: "yearly" as const },
  { planId: "premium", paidAt: at(-2), startsAt: at(-2), endsAt: at(525), paidPaise: 19_900, period: "monthly" as const },
  { planId: "pro", paidAt: at(-1), startsAt: at(-1), endsAt: at(277), paidPaise: 39_900, period: "monthly" as const },
];
const stretch = M.currentStretch(roundTrip, "pro");
const fair = Math.floor((277 * 39_900) / 30 / (19_900 / 30));
const rt = credit(onPro(277, stretch));
const allPro = credit(onPro(277, roundTrip.filter((o) => o.planId === "pro")));
check("C11", "a plan round trip counts only the current stretch, so the last switch gets the fair credit", stretch.length === 1 && rt === fair, `${rt} days, fair ${fair}, counting every Pro order ${allPro}`);
const straight = M.currentStretch([roundTrip[0], { ...roundTrip[0], paidAt: at(-1), startsAt: at(362), endsAt: at(392), paidPaise: 39_900, period: "monthly" }], "pro");
const gone = M.currentStretch([{ ...roundTrip[1], planId: null }, roundTrip[2]], "pro");
check("C12", "renewals of the same plan all count, and an order for a deleted plan still marks a switch", straight.length === 2 && gone.length === 1);

const orders = read("lib/payments/orders.ts");
check(
  "C10",
  "checkout and the payment both count what was paid, and the payment uses the same tax as checkout showed",
  (orders.match(/paidTerms: cur && !cur\.isFree \? await paidTermsFor\(/g) ?? []).length === 2 && /tax: taxOf\(await getBillingProfile\(\)\),\s*now,/.test(orders) && !/lastPaidPeriod|lastPeriod/.test(orders),
);
check(
  "C13",
  "paidTermsFor reads every paid plan order and keeps the current stretch",
  /return stretchSince\(orders, planId, planSince \? planSince\.toISOString\(\) : null\);/.test(orders) && !/eq\(paymentOrders\.planId, planId\)/.test(orders),
);

// R2-L11: switches that aren't a paid order for another plan. stretchSince takes when the
// account moved onto the plan (user.plan_since), stamped at every plan change.
const since = (M as unknown as { stretchSince?: (o: typeof roundTrip, p: string, s: string | null) => Term[] }).stretchSince;
// Pro yearly → an admin sets Premium (no order) → Pro monthly → switching to Premium now.
const adminMid = [
  { planId: "pro", paidAt: at(-3), startsAt: at(-3), endsAt: at(362), paidPaise: 349_900, period: "yearly" as const },
  { planId: "pro", paidAt: at(-1), startsAt: at(-1), endsAt: at(29), paidPaise: 39_900, period: "monthly" as const },
];
const fairAdmin = Math.floor((29 * 39_900) / 30 / (19_900 / 30));
const inferred = credit(onPro(29, M.currentStretch(adminMid, "pro")));
const stamped = since ? credit(onPro(29, since(adminMid, "pro", at(-1)))) : -1;
check("C14", "after an admin plan move, only orders since the move onto the plan count, so the switch gets the fair credit", stamped === fairAdmin, `${stamped} days, fair ${fairAdmin}, inferred from orders ${inferred}`);
// Two payments at once: the Pro one is saved last but its time was taken a moment earlier.
const race = [
  { planId: "premium", paidAt: new Date(new Date(at(-1)).getTime() + 5).toISOString(), startsAt: at(-1), endsAt: at(29), paidPaise: 19_900, period: "monthly" as const },
  { planId: "pro", paidAt: at(-1), startsAt: at(-1), endsAt: at(29), paidPaise: 39_900, period: "monthly" as const },
];
const raceOld = credit(onPro(29, M.currentStretch(race, "pro")));
const raceNew = since ? credit(onPro(29, since(race, "pro", at(-1)))) : -1;
check("C15", "two payments in the same instant: the order that made the switch still counts at the next one", raceNew === fairAdmin, `${raceNew} days, fair ${fairAdmin}, inferred from orders ${raceOld}`);
const same = (x: Term[], y: Term[]) => JSON.stringify(x) === JSON.stringify(y);
check(
  "C17",
  "an account with no plan_since yet gets exactly the credit it got before",
  !!since && same(since(roundTrip, "pro", null), M.currentStretch(roundTrip, "pro")) && same(since(adminMid, "pro", null), M.currentStretch(adminMid, "pro")),
);
const admin = read("actions/admin-users.ts");
const signup = read("actions/signup.ts");
check(
  "C16",
  "every place that sets a user's plan also stamps plan_since (a payment only when the plan changes)",
  /\.\.\.\(o\.planId !== u\?\.planId \? \{ planSince: now \} : \{\}\)/.test(orders) &&
    /planSince: user\.planSince \}\)\s*\.from\(user\)\s*\.where\(eq\(user\.id, o\.userId\)\)\s*\.for\("update"\)/.test(orders) &&
    /planExpiresAt,\s*planSince: new Date\(\),/.test(admin) &&
    /\.\.\.\(planChanged\s*\?\s*\{[^}]*planSince: new Date\(\),/.test(admin) &&
    /planId: def\.id,\s*planExpiresAt: [^\n]*\n\s*planSince: now,/.test(signup),
);

console.log(failures ? `\n${failures} check(s) failed` : "\nAll plan credit checks passed");
process.exit(failures ? 1 : 0);
