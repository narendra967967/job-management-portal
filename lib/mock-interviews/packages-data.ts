import "server-only";

// AI interview packages, read on the server (docs/interview-packs/spec.md).
// Package settings, real AI cost per level, the admin list and the buyer's
// on-sale list. Writes live in actions/admin-packages.ts and the payment code.

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { interviewCredits, interviewPackageItems, interviewPackagePurchases, interviewPackages, mockInterviewConfig } from "@/db/schema";
import { getModuleSettings } from "./config";
import { DIFFICULTIES, type Difficulty } from "./model";
import { talkConfig, VOICE_PROVIDERS } from "./voices";
import {
  PACKAGE_DEFAULTS,
  sortItems,
  type InterviewPackage,
  type MyCredit,
  type PackagePurchase,
  type PackageItem,
  type PackageSettings,
  type PackageStatus,
  type RealCosts,
} from "./packages-model";

const isDifficulty = (d: string): d is Difficulty => (DIFFICULTIES as readonly string[]).includes(d);

/** Interview settings → Packages (P9–P12). Defaults until the settings row exists. */
export async function getPackageSettings(): Promise<PackageSettings> {
  const [r] = await db
    .select({
      fee: mockInterviewConfig.packageGatewayFeePercent,
      min: mockInterviewConfig.packageMinMarginPercent,
      est: mockInterviewConfig.packageCostEstimate,
      sample: mockInterviewConfig.packageMinSample,
    })
    .from(mockInterviewConfig)
    .where(eq(mockInterviewConfig.id, "app"));
  if (!r) return PACKAGE_DEFAULTS;
  return {
    gatewayFeePercent: r.fee,
    minMarginPercent: r.min,
    costEstimatePaisePerMin: { ...PACKAGE_DEFAULTS.costEstimatePaisePerMin, ...r.est },
    minSample: r.sample,
  };
}

/**
 * What the last 30 days of AI interviews cost, per level (P9): the AI, and the
 * voice with its GST. While interviews are spoken, only spoken ones count, so
 * cheap typed ones can't hide what the voice costs; and the other way round. The
 * rate is per minute actually used, so "worst case" (every interview runs its
 * full length) is the rate × the full length. typicalShare = minutes used ÷
 * minutes booked, for the "typical" case.
 */
export async function getRealLevelCosts(): Promise<RealCosts> {
  const spoken = !!talkConfig((await getModuleSettings()).talk)?.voices.length;
  const rows = await db.execute<{ difficulty: string; n: number; ppm: number | null; share: number | null }>(sql`
    with mine as (
      select difficulty, status, active_seconds, duration_min,
             ai_cost_paise + voice_cost_paise * ${VOICE_PROVIDERS[0].gstPercent}::float8 / 100 as paise
        from ai_interviews
       where status in ('completed', 'stopped')
         and ended_at >= now() - interval '30 days'
         and active_seconds >= 60
         and duration_min > 0
         and ${spoken ? sql`voice_chars > 0` : sql`voice_chars = 0`}
    ), parts as (
      select difficulty, active_seconds, duration_min, paise from mine where status = 'completed'
      union all
      select 'all', active_seconds, duration_min, paise from mine
    )
    select difficulty,
           count(*)::int as n,
           (sum(paise) / nullif(sum(active_seconds) / 60.0, 0))::float8 as ppm,
           avg(least(1.0, active_seconds / (duration_min * 60.0)))::float8 as share
      from parts
     group by difficulty`);
  const out: RealCosts = {};
  for (const r of rows.rows) {
    if (!(isDifficulty(r.difficulty) || r.difficulty === "all") || r.ppm === null) continue;
    out[r.difficulty as Difficulty | "all"] = { paisePerMin: Math.round(r.ppm * 100) / 100, interviews: r.n, typicalShare: r.share ?? 1 };
  }
  return out;
}

type PackageRow = typeof interviewPackages.$inferSelect;

async function itemsFor(ids: string[]): Promise<Map<string, PackageItem[]>> {
  const map = new Map<string, PackageItem[]>();
  if (!ids.length) return map;
  const rows = await db.select().from(interviewPackageItems).where(inArray(interviewPackageItems.packageId, ids));
  for (const r of rows) {
    if (!isDifficulty(r.difficulty)) continue;
    const list = map.get(r.packageId) ?? [];
    list.push({ difficulty: r.difficulty, durationMin: r.durationMin, count: r.count });
    map.set(r.packageId, list);
  }
  for (const [k, v] of map) map.set(k, sortItems(v));
  return map;
}

function toPackage(r: PackageRow, items: PackageItem[], sales?: { sold: number; revenuePaise: number; creditsUnused: number }): InterviewPackage & { locked: boolean } {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    popular: r.popular,
    sortOrder: r.sortOrder,
    validityDays: r.validityDays,
    discountPercent: r.discountPercent,
    status: r.status as PackageStatus,
    items,
    createdAt: r.createdAt.toISOString(),
    sold: sales?.sold ?? 0,
    revenuePaise: sales?.revenuePaise ?? 0,
    creditsUnused: sales?.creditsUnused ?? 0,
    // Types and discount are fixed once it has been on sale (P24).
    locked: r.firstActivatedAt !== null,
  };
}

/** Admin list: every package with what it has sold. Revenue is before GST; admin-added purchases don't count as sales. */
export async function listPackagesForAdmin(): Promise<(InterviewPackage & { locked: boolean })[]> {
  const rows = await db.select().from(interviewPackages).orderBy(asc(interviewPackages.sortOrder), desc(interviewPackages.createdAt));
  const ids = rows.map((r) => r.id);
  const [items, sales, unused] = await Promise.all([
    itemsFor(ids),
    ids.length
      ? db
          .select({
            id: interviewPackagePurchases.packageId,
            sold: sql<number>`count(*)::int`,
            revenue: sql<number>`coalesce(sum(${interviewPackagePurchases.pricePaise}), 0)::int`,
          })
          .from(interviewPackagePurchases)
          .where(and(inArray(interviewPackagePurchases.packageId, ids), eq(interviewPackagePurchases.source, "paid")))
          .groupBy(interviewPackagePurchases.packageId)
      : [],
    ids.length
      ? db
          .select({ id: interviewPackagePurchases.packageId, n: sql<number>`count(*)::int` })
          .from(interviewCredits)
          .innerJoin(interviewPackagePurchases, eq(interviewCredits.purchaseId, interviewPackagePurchases.id))
          .where(and(inArray(interviewPackagePurchases.packageId, ids), sql`${interviewCredits.usedAt} is null and ${interviewCredits.expiresAt} > now()`))
          .groupBy(interviewPackagePurchases.packageId)
      : [],
  ]);
  const soldBy = new Map(sales.map((s) => [s.id, s]));
  const unusedBy = new Map(unused.map((u) => [u.id, u.n]));
  return rows.map((r) =>
    toPackage(r, items.get(r.id) ?? [], {
      sold: soldBy.get(r.id)?.sold ?? 0,
      revenuePaise: soldBy.get(r.id)?.revenue ?? 0,
      creditsUnused: unusedBy.get(r.id) ?? 0,
    }),
  );
}

export async function getPackageForAdmin(id: string): Promise<(InterviewPackage & { locked: boolean }) | null> {
  const [r] = await db.select().from(interviewPackages).where(eq(interviewPackages.id, id));
  if (!r) return null;
  const items = await itemsFor([r.id]);
  return toPackage(r, items.get(r.id) ?? []);
}

/** Packages on sale, in display order (P6, P15). `popularOnly` for the public page (P6a). */
export async function listPackagesOnSale(opts: { popularOnly?: boolean } = {}): Promise<InterviewPackage[]> {
  const rows = await db
    .select()
    .from(interviewPackages)
    .where(and(eq(interviewPackages.status, "active"), opts.popularOnly ? eq(interviewPackages.popular, true) : undefined))
    .orderBy(asc(interviewPackages.sortOrder), asc(interviewPackages.createdAt));
  const items = await itemsFor(rows.map((r) => r.id));
  return rows.map((r) => toPackage(r, items.get(r.id) ?? [])).filter((p) => p.items.length > 0);
}

/**
 * The buyer's credits from purchases that still have any left, one row per
 * purchase and type (P17–P18). Scoped to `userId`; nothing else is read.
 */
export async function listMyCredits(userId: string): Promise<MyCredit[]> {
  const rows = await db.execute(sql`
    select c.purchase_id, p.package_name, p.purchased_at, p.source, i.number as invoice,
           c.difficulty, c.duration_min,
           count(*)::int as total,
           (count(*) filter (where c.used_at is null and c.expires_at > now()))::int as left_n,
           min(c.expires_at) filter (where c.used_at is null and c.expires_at > now()) as soonest,
           max(c.expires_at) as latest
      from interview_credits c
      join interview_package_purchases p on p.id = c.purchase_id
      left join invoices i on i.order_id = p.payment_order_id
     where c.user_id = ${userId}
     group by c.purchase_id, p.package_name, p.purchased_at, p.source, i.number, c.difficulty, c.duration_min`);
  type Row = {
    purchase_id: string;
    package_name: string;
    purchased_at: Date | string;
    source: string;
    invoice: string | null;
    difficulty: string;
    duration_min: number;
    total: number;
    left_n: number;
    soonest: Date | string | null;
    latest: Date | string;
  };
  const iso = (d: Date | string) => new Date(d).toISOString();
  const all = (rows.rows as Row[]).filter((r) => isDifficulty(r.difficulty));
  // Only purchases with something left; a used-up type still shows inside one.
  const live = new Set(all.filter((r) => r.left_n > 0).map((r) => r.purchase_id));
  return all
    .filter((r) => live.has(r.purchase_id))
    .map((r) => ({
      purchaseId: r.purchase_id,
      difficulty: r.difficulty as Difficulty,
      durationMin: r.duration_min,
      left: r.left_n,
      total: r.total,
      expiresAt: iso(r.soonest ?? r.latest),
      packageName: r.package_name,
      boughtAt: iso(r.purchased_at),
      invoiceNumber: r.invoice,
      source: r.source === "admin" ? "admin" : "paid",
    }));
}

const ADMIN_PURCHASES_MAX = 5000;

/** Sales → AI interview package sales: every purchase, newest first, with exact credit counts. */
export async function listPurchasesForAdmin(): Promise<{ rows: PackagePurchase[]; capped: boolean }> {
  const purchases = await db.execute(sql`
    select p.id, p.user_name, p.user_email, p.package_id, p.package_name, p.items, p.purchased_at, p.expires_at,
           p.source, p.note, o.total_amount, i.number as invoice
      from interview_package_purchases p
      left join payment_orders o on o.id = p.payment_order_id
      left join invoices i on i.order_id = p.payment_order_id
     order by p.purchased_at desc
     limit ${ADMIN_PURCHASES_MAX + 1}`);
  type P = {
    id: string;
    user_name: string;
    user_email: string;
    package_id: string | null;
    package_name: string;
    items: PackageItem[];
    purchased_at: Date | string;
    expires_at: Date | string;
    source: string;
    note: string | null;
    total_amount: number | null;
    invoice: string | null;
  };
  const list = (purchases.rows as P[]).slice(0, ADMIN_PURCHASES_MAX);
  const ids = list.map((p) => p.id);
  const credits = ids.length
    ? await db.execute(sql`
        select purchase_id, difficulty, duration_min,
               (count(*) filter (where used_at is not null))::int as used,
               (count(*) filter (where used_at is null and expires_at > now()))::int as left_n,
               (count(*) filter (where used_at is null and expires_at <= now()))::int as expired,
               coalesce(sum(value_paise) filter (where used_at is null and expires_at > now()), 0)::int as owed
          from interview_credits
         where purchase_id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
         group by purchase_id, difficulty, duration_min`)
    : { rows: [] };
  type C = { purchase_id: string; difficulty: string; duration_min: number; used: number; left_n: number; expired: number; owed: number };
  const byPurchase = new Map<string, C[]>();
  for (const c of credits.rows as C[]) byPurchase.set(c.purchase_id, [...(byPurchase.get(c.purchase_id) ?? []), c]);
  const iso = (d: Date | string) => new Date(d).toISOString();
  const rows = list.map((p): PackagePurchase => {
    const cs = (byPurchase.get(p.id) ?? []).filter((c) => isDifficulty(c.difficulty));
    const used = cs.reduce((n, c) => n + c.used, 0);
    const total = cs.reduce((n, c) => n + c.used + c.left_n + c.expired, 0);
    return {
      id: p.id,
      user: { name: p.user_name, email: p.user_email },
      packageId: p.package_id,
      packageName: p.package_name,
      items: sortItems(p.items),
      paidPaise: p.source === "paid" ? (p.total_amount ?? 0) : 0,
      purchasedAt: iso(p.purchased_at),
      expiresAt: iso(p.expires_at),
      source: p.source === "admin" ? "admin" : "paid",
      note: p.note,
      used,
      total,
      invoiceNo: p.invoice,
      byType: cs.map((c) => ({ difficulty: c.difficulty as Difficulty, durationMin: c.duration_min, used: c.used, left: c.left_n, expired: c.expired })),
      owedPaise: cs.reduce((n, c) => n + c.owed, 0),
      expiredUnused: cs.reduce((n, c) => n + c.expired, 0),
    };
  });
  return { rows, capped: (purchases.rows as P[]).length > ADMIN_PURCHASES_MAX };
}
