import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/current-user";
import { PurchasesAdmin } from "@/components/admin/mock-interviews/packages-admin";
import { SAMPLE_PACKAGES, SAMPLE_PACKAGE_LIST, SAMPLE_PURCHASES } from "@/lib/mock-interviews/packages-sample";

// Admin → Sales → Package purchases (docs/interview-packs/spec.md P28–P29): who
// bought which interview package, their credits, and giving credits by hand.
// Build step 1: sample purchases.
export const dynamic = "force-dynamic";

export default async function AdminPackagePurchasesPage() {
  await requireAdmin();
  if (!SAMPLE_PACKAGES) notFound();
  return (
    <Suspense>
      <PurchasesAdmin purchases={SAMPLE_PURCHASES} packages={SAMPLE_PACKAGE_LIST} />
    </Suspense>
  );
}
