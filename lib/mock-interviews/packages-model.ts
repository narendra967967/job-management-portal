// Interview packages: buy AI mock interviews in bulk (docs/interview-packs/spec.md).
// The shared rules for prices, profit and guardrails, used by the admin editor,
// the buyer pages and, later, the server. Pure functions, no I/O.

import {
  AI_DURATIONS,
  DIFFICULTIES,
  aiInterviewQuote,
  type Difficulty,
  type PricingByDifficulty,
} from "@/lib/mock-interviews/model";

export type PackageStatus = "draft" | "active" | "archived";
export const PACKAGE_STATUSES: PackageStatus[] = ["draft", "active", "archived"];
export const PACKAGE_STATUS_LABELS: Record<PackageStatus, string> = { draft: "Draft", active: "Active", archived: "Archived" };

/** One interview type in a package and how many of it (P1). */
export interface PackageItem {
  difficulty: Difficulty;
  durationMin: number;
  count: number;
}

export interface InterviewPackage {
  id: string;
  name: string;
  description: string;
  popular: boolean;
  sortOrder: number;
  validityDays: number;
  discountPercent: number;
  status: PackageStatus;
  items: PackageItem[];
  createdAt: string;
  /** Sales so far (admin list). */
  sold: number;
  revenuePaise: number;
  creditsUnused: number;
}

/** What a package was when checkout started (P23), stored on the payment order
 *  and copied onto the purchase, so later edits never change what was sold.
 *  Paise, as shown to the buyer (GST included when GST is on; the split is on
 *  the payment order). */
export interface PackageSnapshot {
  packageId: string;
  name: string;
  items: PackageItem[];
  /** List price of one interview of each item's type, in the same order as items:
   *  weights for the invoice lines and each credit's value. */
  itemListPaise?: number[];
  actualPaise: number;
  oneByOnePaise: number;
  pricePaise: number;
  validityDays: number;
}

/** Split `totalPaise` over the items' interviews in proportion to their list
 *  prices. Returns one value per interview (items expanded by count), whole
 *  paise; the rounding remainder goes to the first ones. */
export function splitByListPrice(items: PackageItem[], listPaise: number[], totalPaise: number): number[] {
  const weights = items.flatMap((it, i) => Array.from({ length: it.count }, () => Math.max(1, listPaise[i] ?? 1)));
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!weights.length || totalPaise <= 0) return weights.map(() => 0);
  const values = weights.map((w) => Math.floor((totalPaise * w) / sum));
  let left = totalPaise - values.reduce((a, b) => a + b, 0);
  for (let i = 0; left > 0; i = (i + 1) % values.length, left--) values[i]++;
  return values;
}

/** One purchase on admin's Sales → AI interview package sales (P28–P29). */
export interface PackagePurchase {
  id: string;
  user: { name: string; email: string };
  packageId: string | null;
  packageName: string;
  items: PackageItem[];
  /** What the buyer paid, GST included (0 for credits added by admin). */
  paidPaise: number;
  purchasedAt: string;
  expiresAt: string;
  source: "paid" | "admin";
  note: string | null;
  /** Credits used and in total. */
  used: number;
  total: number;
  invoiceNo: string | null;
  /** Per type: used, still usable, and expired without being used. */
  byType: { difficulty: Difficulty; durationMin: number; used: number; left: number; expired: number }[];
  /** Still owed in service: the pre-GST value of unused, unexpired credits (P28). */
  owedPaise: number;
  expiredUnused: number;
}

/** A buyer's credits of one type from one purchase (P17–P18). */
export interface MyCredit {
  purchaseId: string;
  difficulty: Difficulty;
  durationMin: number;
  /** Unused and not expired. */
  left: number;
  total: number;
  /** The soonest expiry among the ones left (or the purchase's, when none are). */
  expiresAt: string;
  packageName: string;
  /** When the package was bought, and its invoice: so the buyer sees these are paid for.
   *  Credits given by support have no invoice. */
  boughtAt: string;
  invoiceNumber: string | null;
  source: "paid" | "admin";
}

/**
 * One entry per level and length across all purchases: unused counts added,
 * the soonest expiry kept. For lists where the same type must appear once
 * (credit chips), since a buyer can hold one type from several purchases.
 */
export function mergeCreditsByType(credits: MyCredit[]): MyCredit[] {
  const merged = new Map<string, MyCredit>();
  for (const c of credits) {
    if (c.left <= 0) continue;
    const k = `${c.difficulty}-${c.durationMin}`;
    const m = merged.get(k);
    merged.set(k, m ? { ...m, left: m.left + c.left, total: m.total + c.total, expiresAt: c.expiresAt < m.expiresAt ? c.expiresAt : m.expiresAt } : c);
  }
  return [...merged.values()].sort((a, b) => DIFFICULTIES.indexOf(a.difficulty) - DIFFICULTIES.indexOf(b.difficulty) || a.durationMin - b.durationMin);
}

/** Module settings → Packages (spec §2). */
export interface PackageSettings {
  /** Payment gateway fee as a share of the price, GST on it included (P11). */
  gatewayFeePercent: number;
  /** Below this margin, activating asks to confirm (P12). */
  minMarginPercent: number;
  /** AI cost per minute used while a level has too few real interviews (P9). Paise. */
  costEstimatePaisePerMin: Record<Difficulty, number>;
  /** Real interviews needed before their average cost is trusted (P9). */
  minSample: number;
}

export const PACKAGE_DEFAULTS: PackageSettings = {
  gatewayFeePercent: 2.36,
  minMarginPercent: 30,
  // A spoken interview costs about ₹0.74 a minute, the voice's GST included (December 2026).
  costEstimatePaisePerMin: { Easy: 75, Medium: 75, Hard: 90 },
  minSample: 10,
};

/** Limits for the editor and, later, the server's validation. */
export const PACKAGE_LIMITS = {
  nameMin: 2,
  nameMax: 60,
  descriptionMax: 200,
  countMin: 1,
  countMax: 50,
  itemsMax: 12,
  discountMax: 90,
  validityMin: 7,
  validityMax: 730,
} as const;

/** What the last 30 days of real interviews say about one level's cost: the AI, and the voice with its GST. */
export interface RealLevelCost {
  /** Average cost per minute used, paise. */
  paisePerMin: number;
  /** Completed interviews it's based on. */
  interviews: number;
  /** Average minutes used ÷ minutes booked (0 to 1), for the "typical" case. */
  typicalShare: number;
}

/** By level, and `all`: every level together, interviews that ended early included. */
export type RealCosts = Partial<Record<Difficulty | "all", RealLevelCost>>;

export interface LevelCost {
  paisePerMin: number;
  /** real: this level's own average. recent: what any level has cost so far, because the estimate is lower than that. */
  source: "real" | "recent" | "estimate";
  interviews: number;
  typicalShare: number;
}
export type CostBasis = Record<Difficulty, LevelCost>;

/**
 * Real cost when there's enough of it, otherwise the admin estimate (P9), but
 * never less than interviews have really cost so far: an old estimate must not
 * make a package look more profitable than it is.
 */
export function costBasis(real: RealCosts, s: PackageSettings): CostBasis {
  const out = {} as CostBasis;
  for (const d of DIFFICULTIES) {
    const r = real[d];
    const seen = real.all;
    const low = !!seen && seen.paisePerMin > s.costEstimatePaisePerMin[d];
    out[d] =
      r && r.interviews >= s.minSample
        ? { paisePerMin: r.paisePerMin, source: "real", interviews: r.interviews, typicalShare: clamp01(r.typicalShare) }
        : { paisePerMin: low ? seen.paisePerMin : s.costEstimatePaisePerMin[d], source: low ? "recent" : "estimate", interviews: low ? seen.interviews : (r?.interviews ?? 0), typicalShare: clamp01(r?.typicalShare ?? 1) };
  }
  return out;
}

export interface PackagePrices {
  /** 1. List rate × minutes × count, added up (P7). */
  actual: number;
  /** 2. The same at each level's current discount: booking them one at a time today. */
  oneByOne: number;
  /** 3. Actual minus the package discount, rounded to ₹1: what the buyer pays. */
  package: number;
}

export function packagePrices(items: PackageItem[], pricing: PricingByDifficulty, discountPercent: number): PackagePrices {
  let actual = 0;
  let oneByOne = 0;
  for (const it of items) {
    const q = aiInterviewQuote(it.durationMin, pricing[it.difficulty]);
    actual += q.full * it.count;
    oneByOne += q.final * it.count;
  }
  const pct = Math.min(PACKAGE_LIMITS.discountMax, Math.max(0, Number.isFinite(discountPercent) ? discountPercent : 0));
  return { actual, oneByOne, package: roundRupee((actual * (100 - pct)) / 100) };
}

/** "Save 40%" for buyers: package price against the actual price (P15). */
export function savingPercent(p: Pick<PackagePrices, "actual" | "package">): number {
  return p.actual > 0 ? Math.round(((p.actual - p.package) / p.actual) * 100) : 0;
}

export const interviewCount = (items: PackageItem[]) => items.reduce((n, it) => n + it.count, 0);
export const totalMinutes = (items: PackageItem[]) => items.reduce((n, it) => n + it.count * it.durationMin, 0);

/** Cost of every interview in the package, the AI and the voice: full length (worst) or as used (typical) (P10). Paise. */
export function packageCost(items: PackageItem[], basis: CostBasis, mode: "worst" | "typical"): number {
  return Math.round(
    items.reduce((n, it) => {
      const c = basis[it.difficulty];
      return n + it.count * it.durationMin * (mode === "typical" ? c.typicalShare : 1) * c.paisePerMin;
    }, 0),
  );
}

export interface Margin {
  price: number;
  cost: number;
  fee: number;
  profit: number;
  /** Profit as a share of the price, %. */
  percent: number;
}

/** Profit on a price after the AI and voice cost and the gateway fee (P8, P11). */
export function margin(price: number, cost: number, gatewayFeePercent: number): Margin {
  const fee = Math.round((price * gatewayFeePercent) / 100);
  const profit = price - cost - fee;
  return { price, cost, fee, profit, percent: price > 0 ? (profit / price) * 100 : 0 };
}

export interface PackageChecks {
  /** Can't be activated: priced below worst-case AI cost plus the gateway fee (P12). */
  belowCost: boolean;
  /** Activating asks to confirm: margin under the minimum (P12). */
  lowMargin: boolean;
  /** Warning: costs more than booking the same interviews one by one today (P13). */
  dearerThanOneByOne: boolean;
}

export function packageChecks(prices: PackagePrices, worstCost: number, s: PackageSettings): PackageChecks {
  const m = margin(prices.package, worstCost, s.gatewayFeePercent);
  return {
    belowCost: m.profit < 0,
    lowMargin: m.profit >= 0 && m.percent < s.minMarginPercent,
    dearerThanOneByOne: prices.package > prices.oneByOne,
  };
}

/** Problems that stop a package being saved at all, in plain words. */
export function packageErrors(p: Pick<InterviewPackage, "name" | "description" | "validityDays" | "discountPercent" | "items">, durations: readonly number[] = AI_DURATIONS): string[] {
  const out: string[] = [];
  const L = PACKAGE_LIMITS;
  const name = p.name.trim();
  if (name.length < L.nameMin || name.length > L.nameMax) out.push(`Give it a name of ${L.nameMin} to ${L.nameMax} characters.`);
  if (p.description.length > L.descriptionMax) out.push(`Keep the description under ${L.descriptionMax} characters.`);
  if (!Number.isInteger(p.validityDays) || p.validityDays < L.validityMin || p.validityDays > L.validityMax)
    out.push(`Validity must be ${L.validityMin} to ${L.validityMax} days.`);
  if (!Number.isFinite(p.discountPercent) || p.discountPercent < 0 || p.discountPercent > L.discountMax) out.push(`Discount must be 0 to ${L.discountMax}%.`);
  if (p.items.length === 0) out.push("Add at least one interview type.");
  if (p.items.length > L.itemsMax) out.push(`Up to ${L.itemsMax} interview types per package.`);
  const seen = new Set<string>();
  for (const it of p.items) {
    const key = `${it.difficulty}-${it.durationMin}`;
    if (seen.has(key)) out.push(`${typeLabel(it)} is listed twice; add to its count instead.`);
    seen.add(key);
    if (!durations.includes(it.durationMin)) out.push(`${it.durationMin} min isn't an allowed length.`);
    if (!Number.isInteger(it.count) || it.count < L.countMin || it.count > L.countMax) out.push(`${typeLabel(it)}: count must be ${L.countMin} to ${L.countMax}.`);
  }
  return [...new Set(out)];
}

/** "Medium · 30 min" */
export const typeLabel = (it: Pick<PackageItem, "difficulty" | "durationMin">) => `${it.difficulty} · ${it.durationMin} min`;

/** "2 × Easy · 15 min, 3 × Medium · 30 min" */
export const contentsLabel = (items: PackageItem[]) => items.map((it) => `${it.count} × ${typeLabel(it)}`).join(", ");

/** Items in a steady order: by level, then length. */
export function sortItems(items: PackageItem[]): PackageItem[] {
  return [...items].sort((a, b) => DIFFICULTIES.indexOf(a.difficulty) - DIFFICULTIES.indexOf(b.difficulty) || a.durationMin - b.durationMin);
}

/** "90 days", "6 months", "1 year" for buyers. */
export function validityLabel(days: number): string {
  if (days % 365 === 0) return days === 365 ? "1 year" : `${days / 365} years`;
  if (days % 30 === 0 && days >= 60) return `${days / 30} months`;
  return `${days} days`;
}

const roundRupee = (paise: number) => Math.round(paise / 100) * 100;
const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1);
