"use server";

// "Have a code?" at checkout (docs/coupons/spec.md C16–C20). The browser sends
// the code and what's being bought (ids only); the price is worked out here,
// the same way checkout does, so what the box shows is what's charged.

import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { plans, user } from "@/db/schema";
import { getSessionUser } from "@/lib/current-user";
import { getBillingProfile } from "@/lib/billing-data";
import { priceFor, quote } from "@/lib/billing-model";
import { toPublicPlan } from "@/lib/pricing";
import { currentPlanInfo, taxOf } from "@/lib/payments/orders";
import { aiInterviewsOpen, getModuleSettings } from "@/lib/mock-interviews/config";
import { DIFFICULTIES, aiInterviewQuote } from "@/lib/mock-interviews/model";
import { getPackageForAdmin } from "@/lib/mock-interviews/packages-data";
import { packagePrices } from "@/lib/mock-interviews/packages-model";
import { TOO_MANY, checkCodeFor, logAttempt, tooManyWrongCodes, type CheckCtx } from "@/lib/coupons/data";
import { shownPrice, type CouponCheck } from "@/lib/coupons/model";

const code = z.string().trim().regex(/^[A-Za-z0-9-]{3,30}$/);
const schema = z.discriminatedUnion("target", [
  z.object({ target: z.literal("plans"), code, explicit: z.boolean(), planId: z.string().uuid(), period: z.enum(["monthly", "yearly"]) }),
  z.object({ target: z.literal("ai_interviews"), code, explicit: z.boolean(), difficulty: z.enum(DIFFICULTIES), durationMin: z.number().int().min(5).max(60) }),
  z.object({ target: z.literal("packages"), code, explicit: z.boolean(), packageId: z.string().uuid() }),
]);

const refused = (message: string): CouponCheck => ({ ok: false, reason: "not_found", message });

/** The price this user would pay, and what checkCoupon needs to know about it. */
async function contextFor(userId: string, r: z.infer<typeof schema>): Promise<CheckCtx | string> {
  if (r.target === "plans") {
    const [[pl], [u]] = await Promise.all([db.select().from(plans).where(eq(plans.id, r.planId)), db.select({ planId: user.planId }).from(user).where(eq(user.id, userId))]);
    if (!pl || pl.status !== "active" || pl.isFree || !(pl.showOnPricing || pl.id === u?.planId) || priceFor(pl, r.period) <= 0) return "That plan isn't available.";
    const q = quote({ plan: toPublicPlan(pl), period: r.period, current: await currentPlanInfo(userId), tax: taxOf(await getBillingProfile()) });
    return { target: "plans", pricePaise: shownPrice(q), planId: pl.id, billing: r.period, paymentType: q.kind };
  }
  const settings = await getModuleSettings();
  if (!aiInterviewsOpen(settings)) return "AI interviews aren't open yet.";
  if (r.target === "ai_interviews") {
    if (!settings.durations.includes(r.durationMin)) return "Pick one of the lengths offered.";
    return { target: "ai_interviews", pricePaise: aiInterviewQuote(r.durationMin, settings.pricing[r.difficulty]).final, difficulty: r.difficulty, durationMin: r.durationMin };
  }
  const pk = await getPackageForAdmin(r.packageId);
  if (!pk || pk.status !== "active" || pk.items.length === 0) return "That AI interview package isn't on sale right now.";
  return { target: "packages", pricePaise: packagePrices(pk.items, settings.pricing, pk.discountPercent).package };
}

/**
 * Check a code for what's being bought. `explicit` is true when the person
 * typed it and pressed Apply: only then is it logged and counted towards the
 * guessing limit (re-checks when they change level or plan aren't).
 */
export async function checkCouponAction(raw: unknown): Promise<CouponCheck> {
  const u = await getSessionUser();
  if (!u) return refused("Please sign in again.");
  const p = schema.safeParse(raw);
  if (!p.success) return refused("Use 3 to 30 letters, digits or hyphens.");
  const r = p.data;
  if (r.explicit && (await tooManyWrongCodes(u.id))) return refused(TOO_MANY);
  const ctx = await contextFor(u.id, r);
  if (typeof ctx === "string") return refused(ctx);
  const result = await checkCodeFor(u.id, r.code, ctx);
  if (r.explicit) await logAttempt(u.id, r.code, r.target, result);
  return result;
}
