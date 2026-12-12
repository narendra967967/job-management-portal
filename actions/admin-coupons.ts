"use server";

// Admin → Sales → Coupons & discounts (docs/coupons/spec.md C25–C36). Every
// action checks for an admin session, validates with Zod, and re-runs the same
// field rules as the modal (couponErrors). What a code takes off is locked once
// it has been used or is held in a checkout (it's on orders and invoices).

import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { couponConfig, coupons } from "@/db/schema";
import { revalidatePath } from "next/cache";
import { getCouponConfig } from "@/lib/coupons/config";
import { requireAdmin } from "@/lib/current-user";
import { everUsed, listCouponAttempts, listCouponUses, listCouponsForAdmin, toCoupon, usesCounted } from "@/lib/coupons/data";
import { COUPON_CONFIG_RANGES, COUPON_LIMITS, couponErrors, normalizeCode, type Coupon, type CouponAttempt, type CouponConfig, type CouponUse } from "@/lib/coupons/model";
import { AI_DURATIONS, DIFFICULTIES } from "@/lib/mock-interviews/model";

const iso = z.string().datetime({ offset: true }).nullable();
const int = z.number().int().nullable();
const saveSchema = z.object({
  id: z.string().uuid().nullable(),
  code: z.string().trim().max(40),
  note: z.string().max(COUPON_LIMITS.noteMax),
  kind: z.enum(["percent", "amount", "free_interview"]),
  value: z.number().int().min(0).max(10_000_000),
  capPaise: int,
  targets: z.array(z.enum(["plans", "ai_interviews", "packages"])).max(3),
  planIds: z.array(z.string().uuid()).max(50),
  billing: z.array(z.enum(["monthly", "yearly"])).max(2),
  paymentTypes: z.array(z.enum(["new", "renew", "upgrade"])).max(3),
  firstPaymentOnly: z.boolean(),
  freeInterview: z.object({ difficulty: z.enum(DIFFICULTIES), durationMin: z.number().int().refine((n) => (AI_DURATIONS as readonly number[]).includes(n)) }).nullable(),
  audience: z.enum(["anyone", "emails", "new_users"]),
  emails: z.array(z.string().trim().toLowerCase().max(254)).max(COUPON_LIMITS.emailsMax + 1),
  totalLimit: int,
  perPersonLimit: int,
  startsAt: iso,
  endsAt: iso,
  minOrderPaise: int,
});

export type SaveCouponResult = { ok: true; coupon: Coupon } | { ok: false; error: string };

export async function saveCouponAction(raw: unknown): Promise<SaveCouponResult> {
  const adminId = await requireAdmin();
  const p = saveSchema.safeParse(raw);
  if (!p.success) return { ok: false, error: "Some of the details didn't come through. Reload the page and try again." };
  const v = { ...p.data, code: normalizeCode(p.data.code), note: p.data.note.trim(), emails: [...new Set(p.data.emails)] };
  const free = v.kind === "free_interview";
  // Fields that don't apply to this kind are cleared, so they can't linger.
  const c = {
    ...v,
    value: free ? 0 : v.value,
    capPaise: v.kind === "percent" ? v.capPaise : null,
    targets: free ? (["ai_interviews"] as const).slice() : v.targets,
    firstPaymentOnly: !free && v.targets.includes("plans") && v.firstPaymentOnly,
    freeInterview: free ? v.freeInterview : null,
    emails: v.audience === "emails" ? v.emails : [],
    minOrderPaise: free ? null : v.minOrderPaise,
  };
  if (free && !c.freeInterview) return { ok: false, error: "Pick the level and length of the free interview." };

  try {
    return await db.transaction(async (tx) => {
      const [saved] = v.id ? await tx.select().from(coupons).where(eq(coupons.id, v.id)).for("update") : [];
      if ((v.id && !saved) || saved?.kind === "referral") return { ok: false, error: "That code no longer exists. Reload the page." } as const;
      const others = await tx
        .select({ code: coupons.code })
        .from(coupons)
        .where(v.id ? sql`${coupons.id} <> ${v.id}` : sql`true`);
      const used = saved ? await usesCounted(tx, saved.id) : 0;
      const errors = couponErrors(c, {
        existingCodes: others.map((o) => o.code),
        usesSoFar: used,
        saved: saved ? { startsAt: saved.startsAt?.toISOString() ?? null, endsAt: saved.endsAt?.toISOString() ?? null } : undefined,
      });
      const first = Object.values(errors)[0];
      if (first) return { ok: false, error: first } as const;
      if (saved && (await everUsed(tx, saved.id))) {
        const same =
          saved.code === c.code &&
          saved.kind === c.kind &&
          saved.value === c.value &&
          saved.capPaise === c.capPaise &&
          saved.freeDifficulty === (c.freeInterview?.difficulty ?? null) &&
          saved.freeDurationMin === (c.freeInterview?.durationMin ?? null);
        if (!same) return { ok: false, error: "This code has been used, so its name and what it takes off can't change. End it and make a new one." } as const;
      }
      const values = {
        code: c.code,
        note: c.note,
        kind: c.kind,
        value: c.value,
        capPaise: c.capPaise,
        targets: c.targets,
        planIds: c.planIds,
        billing: c.billing,
        paymentTypes: c.paymentTypes,
        firstPaymentOnly: c.firstPaymentOnly,
        freeDifficulty: c.freeInterview?.difficulty ?? null,
        freeDurationMin: c.freeInterview?.durationMin ?? null,
        audience: c.audience,
        emails: c.emails,
        totalLimit: c.totalLimit,
        perPersonLimit: c.perPersonLimit,
        startsAt: c.startsAt ? new Date(c.startsAt) : null,
        endsAt: c.endsAt ? new Date(c.endsAt) : null,
        minOrderPaise: c.minOrderPaise,
        updatedBy: adminId,
      };
      const [row] = saved
        ? await tx.update(coupons).set(values).where(eq(coupons.id, saved.id)).returning()
        : await tx
            .insert(coupons)
            .values({ ...values, createdBy: adminId })
            .returning();
      const stats = (await listCouponsForAdminIn(row.id)) ?? undefined;
      return { ok: true, coupon: stats ?? toCoupon(row) } as const;
    });
  } catch (err) {
    // Two admins saving the same new name at once: the unique index decides.
    if (String(err).includes("coupons_code_uq")) return { ok: false, error: "Another code already uses this name." };
    console.error("[coupons] save:", err instanceof Error ? err.message : err);
    return { ok: false, error: "Couldn't save the code. Try again." };
  }
}

async function listCouponsForAdminIn(id: string): Promise<Coupon | null> {
  return (await listCouponsForAdmin()).find((c) => c.id === id) ?? null;
}

const ids = z.array(z.string().uuid()).min(1).max(500);

export async function setCouponsPausedAction(raw: unknown, paused: unknown): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const p = ids.safeParse(raw);
  const b = z.boolean().safeParse(paused);
  if (!p.success || !b.success) return { ok: false, error: "Nothing to change." };
  await db.update(coupons).set({ paused: b.data }).where(and(inArray(coupons.id, p.data), ne(coupons.kind, "referral")));
  return { ok: true };
}

/** End a code now: nobody can use it after this; its uses stay on record. */
export async function endCouponNowAction(raw: unknown): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const p = z.string().uuid().safeParse(raw);
  if (!p.success) return { ok: false, error: "That code no longer exists." };
  const now = new Date();
  // A code that hasn't started yet simply never starts.
  await db
    .update(coupons)
    .set({ endsAt: now, startsAt: sql`case when ${coupons.startsAt} > ${now} then null else ${coupons.startsAt} end` })
    .where(and(eq(coupons.id, p.data), ne(coupons.kind, "referral"), sql`(${coupons.endsAt} is null or ${coupons.endsAt} > ${now})`));
  return { ok: true };
}

export async function listCouponsAction(): Promise<Coupon[]> {
  await requireAdmin();
  return listCouponsForAdmin();
}

const rangeSchema = z.object({ from: z.string().datetime(), to: z.string().datetime() });

/** Analytics for [from, to] (ISO instants: the screen sends the viewer's local
 *  day bounds, as Orders & payments does). */
export async function couponAnalyticsAction(raw: unknown): Promise<{ uses: CouponUse[]; attempts: CouponAttempt[]; capped: boolean } | null> {
  await requireAdmin();
  const p = rangeSchema.safeParse(raw);
  if (!p.success) return null;
  const from = new Date(p.data.from);
  const to = new Date(p.data.to);
  if (from > to) return null;
  const [{ rows, capped }, attempts] = await Promise.all([listCouponUses(from, to), listCouponAttempts(from, to)]);
  return { uses: rows, attempts, capped };
}

/* ---------------- Settings → Coupons & discounts (master values) ---------------- */

export async function getCouponConfigAction(): Promise<CouponConfig> {
  await requireAdmin();
  return getCouponConfig();
}

const R = COUPON_CONFIG_RANGES;
const configSchema = z.object({
  couponsEnabled: z.boolean(),
  targets: z.array(z.enum(["plans", "ai_interviews", "packages"])).max(3),
  freeInterviewEnabled: z.boolean(),
  maxPercent: z.number().int().min(R.maxPercent[0]).max(R.maxPercent[1]),
  maxOffPaise: z.number().int().min(R.maxOffPaise[0]).max(R.maxOffPaise[1]).nullable(),
  linksEnabled: z.boolean(),
  linkDays: z.number().int().min(R.linkDays[0]).max(R.linkDays[1]),
  holdMinutes: z.number().int().min(R.holdMinutes[0]).max(R.holdMinutes[1]),
  wrongTriesPerHour: z.number().int().min(R.wrongTriesPerHour[0]).max(R.wrongTriesPerHour[1]),
});

export async function saveCouponConfigAction(raw: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const adminId = await requireAdmin();
  const p = configSchema.safeParse(raw);
  if (!p.success) return { ok: false, error: "Check the values marked in red." };
  const row = { ...p.data, targets: [...new Set(p.data.targets)], updatedBy: adminId };
  await db.insert(couponConfig).values({ id: "app", ...row }).onConflictDoUpdate({ target: couponConfig.id, set: row });
  // Checkout, the code box and the admin code lists all read these.
  revalidatePath("/", "layout");
  return { ok: true };
}
