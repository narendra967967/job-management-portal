"use server";

// Buying an AI interview package (docs/interview-packs/spec.md P6a, P25). The
// signed-in user starts checkout here; the payment is confirmed by the shared
// verifyCheckoutAction / webhook, which hands package orders to
// lib/payments/package-orders.ts.

import { z } from "zod";
import { enabledUser } from "@/lib/current-user";
import { startPackageCheckout } from "@/lib/payments/package-orders";
import type { AiCheckoutStart } from "@/lib/payments/ai-interview-orders";

export type PackageCheckoutResult = { ok: true; checkout: AiCheckoutStart } | { ok: false; error: string; needsBilling?: boolean; couponError?: boolean };

const codeSchema = z.string().trim().regex(/^[A-Za-z0-9-]{3,30}$/).optional();

export async function startPackageCheckoutAction(packageId: unknown, couponCode?: unknown): Promise<PackageCheckoutResult> {
  const me = await enabledUser();
  if ("error" in me) return { ok: false, error: me.error };
  const { userId } = me;
  const p = z.string().uuid().safeParse(packageId);
  if (!p.success) return { ok: false, error: "That AI interview package isn't on sale right now." };
  // A discount code (coupons spec C16); checked and priced on the server.
  const c = codeSchema.safeParse(couponCode ?? undefined);
  if (!c.success) return { ok: false, couponError: true, error: "That code doesn't look right." };
  try {
    return await startPackageCheckout(userId, p.data, c.data);
  } catch (err) {
    console.error("[packages] start checkout:", err instanceof Error ? err.message : err);
    return { ok: false, error: "We couldn't start the payment. Please try again in a moment." };
  }
}
