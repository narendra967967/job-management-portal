// SAMPLE DATA for the interview packages screens (docs/interview-packs/spec.md,
// build step 1). Delete this file when the backend step wires real data in.
// Only shown outside production (SAMPLE_PACKAGES).

import type { InterviewPackage, PackageItem, RealLevelCost } from "@/lib/mock-interviews/packages-model";
import type { BookingRow, Difficulty } from "@/lib/mock-interviews/model";
import type { PaymentRow } from "@/lib/invoices/payments-model";

/** The package screens run on sample data, so production doesn't show them yet. */
export const SAMPLE_PACKAGES = process.env.NODE_ENV !== "production";

const days = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const ahead = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

export const SAMPLE_PACKAGE_LIST: InterviewPackage[] = [
  {
    id: "pk-starter",
    name: "Starter pack",
    description: "A gentle start: two easy warm-ups, then two proper rounds.",
    popular: true,
    sortOrder: 1,
    validityDays: 90,
    discountPercent: 35,
    status: "active",
    items: [
      { difficulty: "Easy", durationMin: 15, count: 2 },
      { difficulty: "Medium", durationMin: 30, count: 2 },
    ],
    createdAt: days(40),
    sold: 18,
    revenuePaise: 18 * 27_000,
    creditsUnused: 23,
  },
  {
    id: "pk-switch",
    name: "Job switch pack",
    description: "For a serious search: steady practice plus two tough rounds.",
    popular: true,
    sortOrder: 2,
    validityDays: 180,
    discountPercent: 40,
    status: "active",
    items: [
      { difficulty: "Medium", durationMin: 30, count: 3 },
      { difficulty: "Hard", durationMin: 45, count: 2 },
    ],
    createdAt: days(32),
    sold: 9,
    revenuePaise: 9 * 59_400,
    creditsUnused: 17,
  },
  {
    id: "pk-week",
    name: "Interview week",
    description: "One a day before the big one.",
    popular: false,
    sortOrder: 3,
    validityDays: 30,
    discountPercent: 30,
    status: "active",
    items: [
      { difficulty: "Medium", durationMin: 30, count: 5 },
      { difficulty: "Hard", durationMin: 60, count: 2 },
    ],
    createdAt: days(12),
    sold: 3,
    revenuePaise: 3 * 105_000,
    creditsUnused: 11,
  },
  {
    id: "pk-hard",
    name: "Hard mode",
    description: "",
    popular: false,
    sortOrder: 4,
    validityDays: 90,
    discountPercent: 70,
    status: "draft",
    items: [{ difficulty: "Hard", durationMin: 60, count: 5 }],
    createdAt: days(2),
    sold: 0,
    revenuePaise: 0,
    creditsUnused: 0,
  },
  {
    id: "pk-diwali",
    name: "Diwali offer",
    description: "Festive bundle, now off sale.",
    popular: false,
    sortOrder: 5,
    validityDays: 60,
    discountPercent: 45,
    status: "archived",
    items: [
      { difficulty: "Easy", durationMin: 30, count: 3 },
      { difficulty: "Medium", durationMin: 45, count: 2 },
    ],
    createdAt: days(60),
    sold: 26,
    revenuePaise: 26 * 41_800,
    creditsUnused: 14,
  },
];

/** Sample "last 30 days" AI cost: Hard has too few interviews, so it falls back to the estimate. */
export const SAMPLE_REAL_COSTS: Partial<Record<Difficulty, RealLevelCost>> = {
  Easy: { paisePerMin: 34, interviews: 41, typicalShare: 0.82 },
  Medium: { paisePerMin: 52, interviews: 63, typicalShare: 0.88 },
  Hard: { paisePerMin: 81, interviews: 6, typicalShare: 0.93 },
};

export interface PackagePurchase {
  id: string;
  user: { name: string; email: string };
  packageId: string | null;
  packageName: string;
  items: PackageItem[];
  /** Paid (0 for credits added by admin). */
  paidPaise: number;
  purchasedAt: string;
  expiresAt: string;
  source: "paid" | "admin";
  note: string | null;
  /** Credits used and in total. */
  used: number;
  total: number;
  invoiceNo: string | null;
}

const P = (
  id: string,
  name: string,
  email: string,
  pk: InterviewPackage,
  paidPaise: number,
  boughtDaysAgo: number,
  used: number,
  invoiceNo: string | null,
  source: "paid" | "admin" = "paid",
  note: string | null = null,
): PackagePurchase => ({
  id,
  user: { name, email },
  packageId: pk.id,
  packageName: pk.name,
  items: pk.items,
  paidPaise,
  purchasedAt: days(boughtDaysAgo),
  expiresAt: ahead(pk.validityDays - boughtDaysAgo),
  source,
  note,
  used,
  total: pk.items.reduce((n, it) => n + it.count, 0),
  invoiceNo,
});

const [starter, sw, week, , diwali] = SAMPLE_PACKAGE_LIST;

export const SAMPLE_PURCHASES: PackagePurchase[] = [
  P("pp-1", "Aarav Mehta", "aarav.m@example.com", starter, 27_000, 1, 0, "JT/26-27/0141"),
  P("pp-2", "Diya Sharma", "diya.sharma@example.com", sw, 59_400, 3, 2, "JT/26-27/0139"),
  P("pp-3", "Kabir Rao", "kabir.rao@example.com", week, 105_000, 4, 5, "JT/26-27/0137"),
  P("pp-4", "Isha Verma", "isha.v@example.com", starter, 27_000, 6, 4, "JT/26-27/0131"),
  P("pp-5", "Rohan Iyer", "rohan.iyer@example.com", sw, 0, 8, 1, null, "admin", "Interview failed twice on our side (ticket #212)"),
  P("pp-6", "Meera Nair", "meera.nair@example.com", diwali, 41_800, 58, 3, "JT/26-27/0088"),
  P("pp-7", "Arjun Kapoor", "arjun.k@example.com", starter, 27_000, 85, 1, "JT/26-27/0061"),
  P("pp-8", "Sara Khan", "sara.khan@example.com", week, 105_000, 11, 7, "JT/26-27/0124"),
  P("pp-9", "Vikram Joshi", "vikram.j@example.com", diwali, 41_800, 64, 0, "JT/26-27/0079"),
];

/** The signed-in buyer's unused credits, by interview type (sample for the user screens). */
export type { MyCredit } from "./packages-model";
import type { MyCredit } from "./packages-model";

export const SAMPLE_MY_CREDITS: MyCredit[] = [
  // Job switch pack: 180 days, bought 27 days ago.
  { difficulty: "Medium", durationMin: 30, left: 2, total: 3, expiresAt: ahead(153), packageName: "Job switch pack", boughtAt: days(27), invoiceNumber: "JT/26-27/0139", purchaseId: "sample-0139", source: "paid" },
  { difficulty: "Hard", durationMin: 45, left: 2, total: 2, expiresAt: ahead(153), packageName: "Job switch pack", boughtAt: days(27), invoiceNumber: "JT/26-27/0139", purchaseId: "sample-0139", source: "paid" },
  // Starter pack: 90 days, bought 85 days ago, so it runs out soon; its Medium credits are used up.
  { difficulty: "Easy", durationMin: 15, left: 1, total: 2, expiresAt: ahead(5), packageName: "Starter pack", boughtAt: days(85), invoiceNumber: "JT/26-27/0131", purchaseId: "sample-0131", source: "paid" },
  { difficulty: "Medium", durationMin: 30, left: 0, total: 2, expiresAt: ahead(5), packageName: "Starter pack", boughtAt: days(85), invoiceNumber: "JT/26-27/0131", purchaseId: "sample-0131", source: "paid" },
  // Interview week: 30 days, bought 4 days ago (a third purchase, so the slider has more than fits).
  { difficulty: "Medium", durationMin: 30, left: 4, total: 5, expiresAt: ahead(26), packageName: "Interview week", boughtAt: days(4), invoiceNumber: "JT/26-27/0147", purchaseId: "sample-0147", source: "paid" },
  { difficulty: "Hard", durationMin: 60, left: 2, total: 2, expiresAt: ahead(26), packageName: "Interview week", boughtAt: days(4), invoiceNumber: "JT/26-27/0147", purchaseId: "sample-0147", source: "paid" },
];

/** Sample package purchases in the buyer's Orders & payments (P25–P26). */
export const SAMPLE_PACKAGE_PAYMENTS: PaymentRow[] = [
  {
    id: "sample-pp-6",
    at: days(4),
    invoiceNumber: "JT/26-27/0147",
    kind: "ai_interview_package",
    item: "AI interview package",
    detail: "Interview week: 5 × Medium · 30 min, 2 × Hard · 60 min",
    amount: 105_000,
    status: "paid",
    method: "UPI",
    paymentId: "pay_SAMPLE0147",
    orderNumber: "ORD-SAMPLE-0147",
    failureReason: null,
  },
  {
    id: "sample-pp-2",
    at: days(27),
    invoiceNumber: "JT/26-27/0139",
    kind: "ai_interview_package",
    item: "AI interview package",
    detail: "Job switch pack: 3 × Medium · 30 min, 2 × Hard · 45 min",
    amount: 48_600,
    status: "paid",
    method: "UPI",
    paymentId: "pay_SAMPLE0139",
    orderNumber: "ORD-SAMPLE-0139",
    failureReason: null,
  },
  {
    id: "sample-pp-4",
    at: days(85),
    invoiceNumber: "JT/26-27/0131",
    kind: "ai_interview_package",
    item: "AI interview package",
    detail: "Starter pack: 2 × Easy · 15 min, 2 × Medium · 30 min",
    amount: 21_500,
    status: "paid",
    method: "Card",
    paymentId: "pay_SAMPLE0131",
    orderNumber: "ORD-SAMPLE-0131",
    failureReason: null,
  },
];

/** Sample interviews booked with package credits, so the AI interviews page's
 *  "Package credits" box has usage to show (owner, December 7, 2026). */
export const SAMPLE_PACK_BOOKINGS: BookingRow[] = [
  {
    id: "sample-bk-1",
    role: "Product Manager",
    category: "Product management",
    industry: "Information technology",
    difficulty: "Medium",
    durationMin: 30,
    topics: ["Prioritization", "Metrics"],
    bookedAt: days(2),
    validUntil: ahead(28),
    payment: { kind: "pack", packageName: "Job switch pack" },
    status: "completed",
  },
  {
    id: "sample-bk-2",
    role: "Product Manager",
    category: "Behavioral interview",
    industry: "Information technology",
    difficulty: "Easy",
    durationMin: 15,
    topics: ["Teamwork"],
    bookedAt: days(5),
    validUntil: ahead(25),
    payment: { kind: "pack", packageName: "Starter pack" },
    status: "completed",
  },
];
