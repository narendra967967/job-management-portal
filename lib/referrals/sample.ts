// Referrals, build step 1 (docs/referrals/spec.md §4): sample partners, codes,
// sales and payouts so the screens can be reviewed before any data exists.
// Never used in production. Generated from a fixed seed, so the numbers stay
// the same between page loads.

import { allocatePayouts, commissionFor, defaultTerms, shortName, type Partner, type Payout, type ReferralCode, type Sale, type Target } from "./model";

export const SAMPLE_REFERRALS_ON = process.env.NODE_ENV !== "production";

const DAY = 86_400_000;
const ago = (d: number, h = 11) => new Date(Math.min(Date.now() - d * DAY - (Date.now() % DAY) + h * 3_600_000, Date.now() - d * DAY - 3_600_000)).toISOString();
const ahead = (d: number) => new Date(Date.now() + d * DAY).toISOString();

const partnerBase = { phone: "", note: "", status: "active" as const, holdDays: 7, linkActive: true, invitedAt: null, lastSignInAt: null };

export const SAMPLE_PARTNERS: Partner[] = [
  { ...partnerBase, id: "p-ananya", name: "Ananya Kulkarni", email: "ananya@example.com", phone: "9820012345", links: ["https://instagram.com/ananya.careers"], note: "Career coach, 40k followers", linkExpiresAt: ahead(150), invitedAt: ago(60), lastSignInAt: ago(2), createdAt: ago(95) },
  { ...partnerBase, id: "p-rohan", name: "Rohan Mehra", email: "rohan@example.com", links: ["https://youtube.com/@rohaninterviews"], note: "YouTube interview prep channel", holdDays: 14, linkExpiresAt: ahead(90), invitedAt: ago(40), createdAt: ago(70) },
  { ...partnerBase, id: "p-campus", name: "Campus Connect Club", email: "lead@campusconnect.example.com", links: ["https://campusconnect.example.com"], note: "College placement club partnership", linkExpiresAt: ahead(20), createdAt: ago(45) },
  { ...partnerBase, id: "p-meera", name: "Meera Joshi", email: "meera@example.com", links: [], note: "Paused while we renegotiate", status: "paused", linkActive: false, linkExpiresAt: null, createdAt: ago(120) },
];

const codeBase = {
  note: "",
  planIds: [] as string[],
  billing: ["monthly", "yearly"] as ("monthly" | "yearly")[],
  paymentTypes: ["new", "renew", "upgrade"] as ("new" | "renew" | "upgrade")[],
  firstPaymentOnly: false,
  audience: "anyone" as const,
  totalLimit: null,
  perPersonLimit: 1,
  startsAt: null,
  endsAt: null,
  minOrderPaise: null,
  paused: false,
};

export const SAMPLE_REFERRAL_CODES: ReferralCode[] = [
  { ...codeBase, id: "r-ananya", partnerId: "p-ananya", code: "ANANYA15", terms: { plans: { on: true, discountKind: "percent", discountValue: 15, capPaise: 50_000, commissionPercent: 20 }, packages: { on: true, discountKind: "percent", discountValue: 10, capPaise: null, commissionPercent: 15 }, ai_interviews: { on: true, discountKind: "percent", discountValue: 10, capPaise: null, commissionPercent: 10 } }, createdAt: ago(90) },
  { ...codeBase, id: "r-ananya-y", partnerId: "p-ananya", code: "ANANYA-YEARLY", note: "Yearly plans only", terms: { ...defaultTerms(), plans: { on: true, discountKind: "amount", discountValue: 60_000, capPaise: null, commissionPercent: 25 }, packages: { ...defaultTerms().packages, on: false }, ai_interviews: { ...defaultTerms().ai_interviews, on: false } }, billing: ["yearly"], createdAt: ago(40) },
  { ...codeBase, id: "r-rohan", partnerId: "p-rohan", code: "ROHAN10", terms: { plans: { on: false, discountKind: "percent", discountValue: 10, capPaise: null, commissionPercent: 10 }, packages: { on: true, discountKind: "percent", discountValue: 10, capPaise: null, commissionPercent: 20 }, ai_interviews: { on: true, discountKind: "percent", discountValue: 15, capPaise: null, commissionPercent: 15 } }, createdAt: ago(68) },
  { ...codeBase, id: "r-campus", partnerId: "p-campus", code: "CAMPUS20", audience: "new_users", firstPaymentOnly: true, totalLimit: 300, terms: { plans: { on: true, discountKind: "percent", discountValue: 20, capPaise: null, commissionPercent: 8 }, packages: { on: true, discountKind: "percent", discountValue: 20, capPaise: null, commissionPercent: 8 }, ai_interviews: { on: true, discountKind: "percent", discountValue: 20, capPaise: null, commissionPercent: 8 } }, endsAt: ahead(60), createdAt: ago(44) },
  { ...codeBase, id: "r-meera", partnerId: "p-meera", code: "MEERA5", paused: true, terms: defaultTerms(), createdAt: ago(118) },
];

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648;
}

const BUYERS = ["Priya Sharma", "Vikram Shah", "Neha Gupta", "Arjun Mehta", "Sneha Iyer", "Karan Singh", "Divya Menon", "Rohit Jain", "Meera Pillai", "Aman Khanna", "Ishaan Bose", "Tanvi Rao", "Kabir Das", "Pooja Nair"];
const ITEMS: Record<Target, { item: string; price: number }[]> = {
  plans: [
    { item: "Pro plan, monthly", price: 39_900 },
    { item: "Pro plan, yearly", price: 399_900 },
    { item: "Premium plan, monthly", price: 59_900 },
  ],
  packages: [
    { item: "Test Your Water", price: 13_500 },
    { item: "Hard and Easy Waters", price: 28_500 },
  ],
  ai_interviews: [
    { item: "Medium · 30 min", price: 7_200 },
    { item: "Hard · 45 min", price: 16_200 },
    { item: "Easy · 15 min", price: 4_500 },
  ],
};
const GST = 18;

export const SAMPLE_SALES_RAW: Sale[] = (() => {
  const r = rng(11);
  const live = SAMPLE_REFERRAL_CODES.filter((c) => c.id !== "r-meera");
  const out: Sale[] = [];
  for (let i = 0; i < 150; i++) {
    const c = live[Math.floor(r() * live.length)];
    const partner = SAMPLE_PARTNERS.find((p) => p.id === c.partnerId)!;
    const targets = (Object.keys(c.terms) as Target[]).filter((t) => c.terms[t].on);
    const target = targets[Math.floor(r() * targets.length)];
    const choice = ITEMS[target][Math.floor(r() * ITEMS[target].length)];
    const t = c.terms[target];
    let off = t.discountKind === "amount" ? t.discountValue : Math.round((choice.price * t.discountValue) / 100);
    if (t.capPaise) off = Math.min(off, t.capPaise);
    off = Math.min(off, choice.price - 100);
    const paid = choice.price - off;
    const taxable = Math.round((paid * 100) / (100 + GST));
    const created = Math.floor((Date.now() - new Date(c.createdAt).getTime()) / DAY);
    const days = Math.floor(r() * Math.max(1, Math.min(created, 120)));
    const at = ago(days, 8 + Math.floor(r() * 14));
    const full = BUYERS[Math.floor(r() * BUYERS.length)];
    out.push({
      id: `s-${i}`,
      at,
      partnerId: partner.id,
      codeId: c.id,
      code: c.code,
      target,
      item: choice.item,
      buyer: shortName(full),
      buyerFull: { name: full, email: `${full.split(" ")[0].toLowerCase()}@example.com` },
      priceBeforePaise: choice.price,
      discountPaise: off,
      paidPaise: paid,
      taxablePaise: taxable,
      commissionPercent: t.commissionPercent,
      commissionPaise: commissionFor(taxable, t.commissionPercent),
      status: r() < 0.03 ? "reversed" : "available",
      availableOn: new Date(new Date(at).getTime() + partner.holdDays * DAY).toISOString(),
      reversedReason: null,
    });
  }
  for (const s of out) if (s.status === "reversed") s.reversedReason = "Payment disputed by the buyer's bank (chargeback)";
  return out.sort((a, b) => b.at.localeCompare(a.at));
})();

// Payouts that add up: each pays out most of what the partner had earned by then.
export const SAMPLE_PAYOUTS: Payout[] = (() => {
  const earnedBy = (partnerId: string, daysAgo: number) =>
    SAMPLE_SALES_RAW.filter((x) => x.partnerId === partnerId && x.status !== "reversed" && new Date(x.availableOn).getTime() <= Date.now() - daysAgo * DAY).reduce((n, x) => n + x.commissionPaise, 0);
  const round = (paise: number) => Math.floor(paise / 10_000) * 10_000;
  const out: Payout[] = [];
  const a1 = round(earnedBy("p-ananya", 30) * 0.9);
  const a2 = round(earnedBy("p-ananya", 8) * 0.9) - a1;
  if (a1 > 0) out.push({ id: "po-1", partnerId: "p-ananya", amountPaise: a1, paidOn: ago(30), method: "bank", reference: "UTR 4021 7781 1123", note: "" });
  if (a2 > 0) out.push({ id: "po-2", partnerId: "p-ananya", amountPaise: a2, paidOn: ago(8), method: "upi", reference: "UPI 6650 1182 9930", note: "Last month" });
  const r1 = round(earnedBy("p-rohan", 10) * 0.9);
  if (r1 > 0) out.push({ id: "po-3", partnerId: "p-rohan", amountPaise: r1, paidOn: ago(10), method: "upi", reference: "UPI 6650 2291 4410", note: "" });
  const c1 = round(earnedBy("p-campus", 12) * 0.8);
  if (c1 > 0) out.push({ id: "po-4", partnerId: "p-campus", amountPaise: c1, paidOn: ago(12), method: "bank", reference: "UTR 4021 9902 5561", note: "First payout" });
  return out;
})();

/** Sales with each commission's status worked out from the payouts (oldest paid first), per partner. */
export const SAMPLE_SALES: Sale[] = SAMPLE_PARTNERS.flatMap((p) =>
  allocatePayouts(
    SAMPLE_SALES_RAW.filter((s) => s.partnerId === p.id),
    SAMPLE_PAYOUTS.filter((x) => x.partnerId === p.id),
  ),
).sort((a, b) => b.at.localeCompare(a.at));

/** What a partner sees: no buyer contact details (F24). */
export const forPartner = (sales: Sale[]): Sale[] =>
  sales.map((s) => {
    const { buyerFull, ...rest } = s;
    void buyerFull;
    return rest;
  });

/** Everything one partner's dashboard shows, buyer contact details removed. */
export function samplePartnerView(partnerId: string) {
  const partner = SAMPLE_PARTNERS.find((p) => p.id === partnerId);
  if (!partner) return null;
  return {
    partner,
    codes: SAMPLE_REFERRAL_CODES.filter((c) => c.partnerId === partnerId),
    sales: forPartner(SAMPLE_SALES.filter((s) => s.partnerId === partnerId)),
    payouts: SAMPLE_PAYOUTS.filter((p) => p.partnerId === partnerId).sort((a, b) => b.paidOn.localeCompare(a.paidOn)),
  };
}

/** Sample private links: /influencer/r/sample-ananya and so on. */
export const SAMPLE_LINK_TOKENS: Record<string, string> = { "sample-ananya": "p-ananya", "sample-rohan": "p-rohan", "sample-campus": "p-campus" };

/** Settings → Referrals (F30), sample values until the backend step. */
export const SAMPLE_REFERRAL_CONFIG = { defaultHoldDays: 7, linkLifetimeDays: 180 };

export const SAMPLE_REFERRAL_DATA = { partners: SAMPLE_PARTNERS, codes: SAMPLE_REFERRAL_CODES, sales: SAMPLE_SALES, payouts: SAMPLE_PAYOUTS };
