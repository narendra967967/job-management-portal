import { Suspense } from "react";
import { requireAdmin } from "@/lib/current-user";
import { loadPlans } from "@/lib/admin/plans-data";
import { siteUrl } from "@/lib/site-url";
import { CouponsAdmin } from "@/components/admin/coupons/coupons-admin";
import { listCouponsForAdmin } from "@/lib/coupons/data";
import { getCodeLimits } from "@/lib/coupons/config";

// Sales → Coupons & discounts (docs/coupons/spec.md C25–C36): every code, the
// code modal, and Analytics (loaded by date range from the client).
export const dynamic = "force-dynamic";

export default async function AdminCouponsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  // ?free_for=email from a ticket or a user's record opens "Free interview for one person" (C28).
  const freeFor = typeof sp.free_for === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sp.free_for) && sp.free_for.length <= 254 ? sp.free_for.toLowerCase() : null;
  const [coupons, plans, limits] = await Promise.all([listCouponsForAdmin(), loadPlans(), getCodeLimits()]);
  return (
    <Suspense>
      <CouponsAdmin coupons={coupons} plans={plans.filter((p) => !p.isFree).map((p) => ({ id: p.id, name: p.name }))} appUrl={siteUrl()} freeFor={freeFor} limits={limits} />
    </Suspense>
  );
}
