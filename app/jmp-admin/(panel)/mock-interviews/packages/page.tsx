import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/current-user";
import { getModuleSettings } from "@/lib/mock-interviews/config";
import { PackagesAdmin } from "@/components/admin/mock-interviews/packages-admin";
import { PACKAGE_DEFAULTS } from "@/lib/mock-interviews/packages-model";
import { SAMPLE_PACKAGES, SAMPLE_PACKAGE_LIST, SAMPLE_PURCHASES, SAMPLE_REAL_COSTS } from "@/lib/mock-interviews/packages-sample";

// Admin → Mock interviews → Packages (docs/interview-packs/spec.md). Build step 1:
// real interview rates, sample packages and purchases.
export const dynamic = "force-dynamic";

export default async function AdminPackagesPage() {
  await requireAdmin();
  if (!SAMPLE_PACKAGES) notFound();
  const settings = await getModuleSettings();
  return (
    <Suspense>
      <PackagesAdmin
        packages={SAMPLE_PACKAGE_LIST}
        purchases={SAMPLE_PURCHASES}
        pricing={settings.pricing}
        realCosts={SAMPLE_REAL_COSTS}
        settings={PACKAGE_DEFAULTS}
      />
    </Suspense>
  );
}
