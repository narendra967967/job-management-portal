import "server-only";

// Turning a package into credits (docs/interview-packs/spec.md P2, P23, P29).
// Used by a confirmed payment and by admin's "Give credits", so both make the
// same rows: one purchase with a frozen copy of what was sold, and one credit
// per interview in it.

import { interviewCredits, interviewPackagePurchases } from "@/db/schema";
import type { db } from "@/lib/db";
import { aiInterviewQuote, type PricingByDifficulty } from "./model";
import { splitByListPrice, type PackageSnapshot } from "./packages-model";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** List price of one interview of each item's type: frozen at checkout, else today's rates. */
export function itemListPrices(snap: PackageSnapshot, pricing: PricingByDifficulty): number[] {
  return snap.items.map((it, i) => snap.itemListPaise?.[i] ?? aiInterviewQuote(it.durationMin, pricing[it.difficulty]).full);
}

export interface GrantInput {
  userId: string;
  userName: string;
  userEmail: string;
  snapshot: PackageSnapshot;
  pricing: PricingByDifficulty;
  /** paid: from a payment order; admin: given by hand with a note (P29). */
  source: "paid" | "admin";
  paymentOrderId?: string;
  /** Paise earned before GST, spread over the credits (0 for admin credits). */
  earnedPaise: number;
  addedBy?: string;
  note?: string;
  now?: Date;
}

/** Create the purchase and its credits inside the caller's transaction. */
export async function grantPackage(tx: Tx, g: GrantInput): Promise<{ purchaseId: string; expiresAt: Date; credits: number }> {
  const now = g.now ?? new Date();
  const expiresAt = new Date(now.getTime() + g.snapshot.validityDays * 86_400_000);
  const [purchase] = await tx
    .insert(interviewPackagePurchases)
    .values({
      userId: g.userId,
      userName: g.userName,
      userEmail: g.userEmail,
      packageId: g.snapshot.packageId || null,
      paymentOrderId: g.paymentOrderId ?? null,
      packageName: g.snapshot.name,
      items: g.snapshot.items,
      actualPaise: g.snapshot.actualPaise,
      oneByOnePaise: g.snapshot.oneByOnePaise,
      pricePaise: g.source === "admin" ? 0 : g.snapshot.pricePaise,
      validityDays: g.snapshot.validityDays,
      purchasedAt: now,
      expiresAt,
      source: g.source,
      addedBy: g.addedBy ?? null,
      note: g.note ?? null,
    })
    .returning({ id: interviewPackagePurchases.id });

  // Each credit's share of what was earned, so the unused-credit liability (P28) adds up.
  const values = splitByListPrice(g.snapshot.items, itemListPrices(g.snapshot, g.pricing), g.earnedPaise);
  let n = 0;
  const rows = g.snapshot.items.flatMap((it) =>
    Array.from({ length: it.count }, () => ({
      purchaseId: purchase.id,
      userId: g.userId,
      difficulty: it.difficulty,
      durationMin: it.durationMin,
      expiresAt,
      valuePaise: values[n++] ?? 0,
    })),
  );
  if (rows.length) await tx.insert(interviewCredits).values(rows);
  return { purchaseId: purchase.id, expiresAt, credits: rows.length };
}
