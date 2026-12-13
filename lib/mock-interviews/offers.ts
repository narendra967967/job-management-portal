import "server-only";

// What's on sale and what it can cost us, for the loss warnings on packages,
// discount codes and referral codes (lib/coupons/profit.ts).

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { coupons, interviewPackageItems, interviewPackages } from "@/db/schema";
import { toCoupon } from "@/lib/coupons/data";
import { statusOf } from "@/lib/coupons/model";
import { termsOfCode, type CodeTerms, type Offers } from "@/lib/coupons/profit";
import { getModuleSettings } from "./config";
import { DIFFICULTIES, aiInterviewQuote, type Difficulty } from "./model";
import { getPackageSettings, getRealLevelCosts } from "./packages-data";
import { costBasis, packageCost, packagePrices } from "./packages-model";

/** Every single interview candidates can book and every package on sale. */
export async function loadOffers(): Promise<Offers> {
  const [settings, packageSettings, real, packages] = await Promise.all([
    getModuleSettings(),
    getPackageSettings(),
    getRealLevelCosts(),
    db.select().from(interviewPackages).where(eq(interviewPackages.status, "active")),
  ]);
  const items = packages.length ? await db.select().from(interviewPackageItems).where(inArray(interviewPackageItems.packageId, packages.map((p) => p.id))) : [];
  const basis = costBasis(real, packageSettings);
  const single = DIFFICULTIES.flatMap((d) =>
    settings.durations.map((m) => ({
      target: "ai_interviews" as const,
      label: `${d} ${m} min interview`,
      pricePaise: aiInterviewQuote(m, settings.pricing[d]).final,
      costPaise: Math.round(m * basis[d].paisePerMin),
    })),
  );
  const packs = packages.map((p) => {
    const its = items.filter((i) => i.packageId === p.id).map((i) => ({ difficulty: i.difficulty as Difficulty, durationMin: i.durationMin, count: i.count }));
    return { target: "packages" as const, label: p.name, pricePaise: packagePrices(its, settings.pricing, p.discountPercent).package, costPaise: packageCost(its, basis, "worst") };
  });
  return { offers: [...single, ...packs], gatewayFeePercent: packageSettings.gatewayFeePercent };
}

/** Codes that work on packages now or are set to start, discount and referral codes alike. */
export async function packageCodes(): Promise<CodeTerms[]> {
  const rows = await db.select().from(coupons).where(and(eq(coupons.paused, false)));
  return rows
    .map((r) => toCoupon(r))
    .filter((c) => ["active", "scheduled"].includes(statusOf(c)))
    .flatMap(termsOfCode)
    .filter((t) => t.target === "packages");
}
