"use server";

// Admin → Mock interviews → AI interview packages (docs/interview-packs/spec.md
// P1–P14, P22–P24) and Interview settings → Packages. Admin-guarded and
// Zod-validated; the price guardrails run here again, whatever the screen said.

import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/current-user";
import { interviewPackageItems, interviewPackages, mockInterviewConfig, user } from "@/db/schema";
import { grantPackage } from "@/lib/mock-interviews/package-purchases";
import { getModuleSettings } from "@/lib/mock-interviews/config";
import { getPackageForAdmin, getPackageSettings, getRealLevelCosts } from "@/lib/mock-interviews/packages-data";
import type { Offers } from "@/lib/coupons/profit";
import { DIFFICULTIES } from "@/lib/mock-interviews/model";
import { loadOffers } from "@/lib/mock-interviews/offers";
import {
  PACKAGE_LIMITS,
  costBasis,
  margin,
  packageChecks,
  packageCost,
  packageErrors,
  packagePrices,
  type PackageItem,
} from "@/lib/mock-interviews/packages-model";

/** What's on sale and what it can cost, for the loss warning in a code's window. */
export async function loadOffersAction(): Promise<Offers> {
  await requireAdmin();
  return loadOffers();
}

type Result = { ok: true; id?: string } | { ok: false; error: string; needsConfirm?: boolean };

const L = PACKAGE_LIMITS;
const itemSchema = z.object({
  difficulty: z.enum(DIFFICULTIES),
  durationMin: z.number().int(),
  count: z.number().int(`Counts must be whole numbers.`).min(L.countMin).max(L.countMax),
});

const saveSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(L.nameMin).max(L.nameMax),
  description: z.string().trim().max(L.descriptionMax),
  popular: z.boolean(),
  sortOrder: z.number().int().min(0).max(999),
  validityDays: z.number().int("Validity must be whole days.").min(L.validityMin).max(L.validityMax),
  discountPercent: z.number().int("The discount must be a whole number.").min(0).max(L.discountMax),
  items: z.array(itemSchema).min(1).max(L.itemsMax),
  // draft = save as draft; active = save and put on sale; keep = save without changing the status.
  intent: z.enum(["draft", "active", "keep"]),
  // Set once admin has confirmed a margin under the minimum (P12).
  confirmLowMargin: z.boolean().optional(),
});

const fail = (error: string, needsConfirm?: boolean): Result => ({ ok: false, error, needsConfirm });

/** The P12 guardrails for putting a package on sale, at today's rates and costs. */
async function activationProblem(items: PackageItem[], discountPercent: number, confirmLowMargin: boolean | undefined): Promise<Result | null> {
  const [moduleSettings, settings, real] = await Promise.all([getModuleSettings(), getPackageSettings(), getRealLevelCosts()]);
  const prices = packagePrices(items, moduleSettings.pricing, discountPercent);
  const worst = packageCost(items, costBasis(real, settings), "worst");
  const checks = packageChecks(prices, worst, settings);
  if (checks.belowCost) return fail("Its price doesn't cover the AI, the voice and the gateway fee. Raise the price or lower the discount.");
  if (checks.lowMargin && !confirmLowMargin) {
    const m = margin(prices.package, worst, settings.gatewayFeePercent);
    return fail(`Margin is ${m.percent.toFixed(0)}%, under your ${settings.minMarginPercent}% minimum.`, true);
  }
  return null;
}

const sameItems = (a: PackageItem[], b: PackageItem[]) =>
  a.length === b.length && a.every((x) => b.some((y) => y.difficulty === x.difficulty && y.durationMin === x.durationMin && y.count === x.count));

function revalidate() {
  revalidatePath("/jmp-admin/mock-interviews/packages", "layout");
  revalidatePath("/mock-interviews", "layout");
  revalidatePath("/ai-mock-interviews");
}

/** Create or edit a package (P22–P24). */
export async function savePackageAction(input: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const p = saveSchema.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the package details.");
  const v = p.data;
  const moduleSettings = await getModuleSettings();
  const errors = packageErrors({ name: v.name, description: v.description, validityDays: v.validityDays, discountPercent: v.discountPercent, items: v.items }, moduleSettings.durations);
  if (errors.length) return fail(errors[0]);

  const current = v.id ? await getPackageForAdmin(v.id) : null;
  if (v.id && !current) return fail("That package no longer exists.");
  // Once on sale, its interviews and discount are fixed (P24).
  if (current?.locked && (!sameItems(current.items, v.items) || current.discountPercent !== v.discountPercent))
    return fail("This package has been on sale, so its interviews and discount can't change. Duplicate it instead.");

  const status = v.intent === "keep" ? (current?.status ?? "draft") : v.intent;
  if (status === "active" && current?.status !== "active") {
    const problem = await activationProblem(v.items, v.discountPercent, v.confirmLowMargin);
    if (problem) return problem;
  }

  const id = await db.transaction(async (tx) => {
    const fields = {
      name: v.name,
      description: v.description,
      // Archived packages aren't for sale, so they can't be Popular.
      popular: status === "archived" ? false : v.popular,
      sortOrder: v.sortOrder,
      validityDays: v.validityDays,
      discountPercent: v.discountPercent,
      status,
      updatedBy: adminId,
    };
    let pid = v.id;
    if (pid) {
      await tx
        .update(interviewPackages)
        .set({ ...fields, firstActivatedAt: status === "active" ? sql`coalesce(${interviewPackages.firstActivatedAt}, now())` : undefined })
        .where(eq(interviewPackages.id, pid));
    } else {
      const [row] = await tx
        .insert(interviewPackages)
        .values({ ...fields, createdBy: adminId, firstActivatedAt: status === "active" ? new Date() : null })
        .returning({ id: interviewPackages.id });
      pid = row.id;
    }
    if (!current?.locked) {
      await tx.delete(interviewPackageItems).where(eq(interviewPackageItems.packageId, pid));
      await tx.insert(interviewPackageItems).values(v.items.map((it) => ({ packageId: pid!, ...it })));
    }
    return pid;
  });
  revalidate();
  return { ok: true, id };
}

/** Put packages on sale or take them off (P12, P22). Activation checks each one. */
export async function setPackagesStatusAction(input: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const p = z
    .object({ ids: z.array(z.string().uuid()).min(1).max(200), status: z.enum(["active", "archived"]), confirmLowMargin: z.boolean().optional() })
    .safeParse(input);
  if (!p.success) return fail("Pick at least one package.");
  const { ids, status, confirmLowMargin } = p.data;

  if (status === "archived") {
    await db
      .update(interviewPackages)
      .set({ status: "archived", popular: false, updatedBy: adminId })
      .where(inArray(interviewPackages.id, ids));
    revalidate();
    return { ok: true };
  }
  for (const id of ids) {
    const pk = await getPackageForAdmin(id);
    if (!pk) return fail("That package no longer exists.");
    if (pk.status === "active") continue;
    const problem = await activationProblem(pk.items, pk.discountPercent, confirmLowMargin);
    if (problem) return problem.ok ? problem : { ...problem, error: `"${pk.name}": ${problem.error}` };
    await db
      .update(interviewPackages)
      .set({ status: "active", updatedBy: adminId, firstActivatedAt: sql`coalesce(${interviewPackages.firstActivatedAt}, now())` })
      .where(eq(interviewPackages.id, id));
  }
  revalidate();
  return { ok: true };
}

/** Popular badge on or off (P16). Only for packages that aren't archived. */
export async function setPackagePopularAction(input: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const p = z.object({ id: z.string().uuid(), popular: z.boolean() }).safeParse(input);
  if (!p.success) return fail("Unknown package.");
  const res = await db
    .update(interviewPackages)
    .set({ popular: p.data.popular, updatedBy: adminId })
    .where(and(eq(interviewPackages.id, p.data.id), sql`${interviewPackages.status} <> 'archived'`))
    .returning({ id: interviewPackages.id });
  if (!res.length) return fail("Archived packages can't be Popular.");
  revalidate();
  return { ok: true };
}

/** Delete a draft that never went on sale. Anything sold stays (money records). */
export async function deletePackageDraftAction(input: unknown): Promise<Result> {
  await requireAdmin();
  const p = z.string().uuid().safeParse(input);
  if (!p.success) return fail("Unknown package.");
  const res = await db
    .delete(interviewPackages)
    .where(and(eq(interviewPackages.id, p.data), eq(interviewPackages.status, "draft"), sql`${interviewPackages.firstActivatedAt} is null`))
    .returning({ id: interviewPackages.id });
  if (!res.length) return fail("Only a draft that was never on sale can be deleted. Archive it instead.");
  revalidate();
  return { ok: true };
}

/** Interview settings → Packages (P9, P11, P12). */
export async function savePackageSettingsAction(input: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const paise = z.number().int("Whole paise only.").min(1, "AI cost: at least 1 paisa a minute.").max(10_000, "AI cost: at most ₹100 a minute.");
  const p = z
    .object({
      gatewayFeePercent: z.number().min(0, "Gateway fee: 0% or more.").max(10, "Gateway fee: at most 10%."),
      minMarginPercent: z.number().int("Minimum margin: whole numbers only.").min(0).max(90, "Minimum margin: at most 90%."),
      costEstimatePaisePerMin: z.object({ Easy: paise, Medium: paise, Hard: paise }),
      minSample: z.number().int().min(1, "Interviews before real costs are used: at least 1.").max(500, "Interviews before real costs are used: at most 500."),
    })
    .safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the package settings.");
  const v = p.data;
  const row = {
    packageGatewayFeePercent: Math.round(v.gatewayFeePercent * 100) / 100,
    packageMinMarginPercent: v.minMarginPercent,
    packageCostEstimate: v.costEstimatePaisePerMin,
    packageMinSample: v.minSample,
    updatedBy: adminId,
  };
  // The settings row may not exist yet; the module's other defaults come from the schema.
  const moduleSettings = await getModuleSettings();
  await db
    .insert(mockInterviewConfig)
    .values({ id: "app", pricing: moduleSettings.pricing, weights: moduleSettings.weights, ...row })
    .onConflictDoUpdate({ target: mockInterviewConfig.id, set: row });
  revalidatePath("/jmp-admin/mock-interviews", "layout");
  return { ok: true };
}

/**
 * Give a user AI interview credits by hand, for support cases (P29): the same
 * interviews as one of the packages, free of charge, marked as added by admin,
 * with the reason kept on the purchase.
 */
export async function giveCreditsAction(input: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const p = z
    .object({
      email: z.string().trim().toLowerCase().email("Enter the person's email."),
      packageId: z.string().uuid("Pick which interviews to give."),
      validityDays: z.number().int().min(L.validityMin, `Between ${L.validityMin} and ${L.validityMax} days.`).max(L.validityMax, `Between ${L.validityMin} and ${L.validityMax} days.`),
      note: z.string().trim().min(10, "Say why, for the record (10 characters or more).").max(200, "Keep the reason under 200 characters."),
    })
    .safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the details.");
  const v = p.data;
  const [target] = await db.select({ id: user.id, name: user.name, email: user.email, role: user.role }).from(user).where(sql`lower(${user.email}) = ${v.email}`);
  if (!target || target.role === "admin") return fail("No user account has that email.");
  const pk = await getPackageForAdmin(v.packageId);
  if (!pk || pk.status === "draft" || pk.items.length === 0) return fail("Pick a package that has been on sale.");
  const moduleSettings = await getModuleSettings();
  const prices = packagePrices(pk.items, moduleSettings.pricing, pk.discountPercent);
  await db.transaction((tx) =>
    grantPackage(tx, {
      userId: target.id,
      userName: target.name,
      userEmail: target.email,
      source: "admin",
      addedBy: adminId,
      note: v.note,
      earnedPaise: 0,
      pricing: moduleSettings.pricing,
      snapshot: {
        packageId: pk.id,
        name: pk.name,
        items: pk.items,
        actualPaise: prices.actual,
        oneByOnePaise: prices.oneByOne,
        pricePaise: 0,
        validityDays: v.validityDays,
      },
    }),
  );
  revalidatePath("/jmp-admin/package-purchases");
  revalidatePath("/mock-interviews", "layout");
  return { ok: true };
}
