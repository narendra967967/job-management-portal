import { Suspense } from "react";
import { requireAdmin } from "@/lib/current-user";
import { PurchasesAdmin } from "@/components/admin/mock-interviews/packages-admin";
import { listPackagesForAdmin, listPurchasesForAdmin } from "@/lib/mock-interviews/packages-data";

// Sales → AI interview package sales (docs/interview-packs/spec.md P28–P29):
// every purchase with its credits, the sales figures, and Give credits.
export const dynamic = "force-dynamic";

export default async function AdminPackagePurchasesPage() {
  await requireAdmin();
  const [{ rows, capped }, packages] = await Promise.all([listPurchasesForAdmin(), listPackagesForAdmin()]);
  return (
    <Suspense>
      <PurchasesAdmin purchases={rows} packages={packages} capped={capped} />
    </Suspense>
  );
}
