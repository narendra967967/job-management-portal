import { Suspense } from "react";
import { requireAdmin } from "@/lib/current-user";
import { getModuleSettings } from "@/lib/mock-interviews/config";
import { PackagesAdmin } from "@/components/admin/mock-interviews/packages-admin";
import { getPackageSettings, getRealLevelCosts, listPackagesForAdmin } from "@/lib/mock-interviews/packages-data";

// Admin → Mock interviews → AI interview packages (docs/interview-packs/spec.md):
// what's for sale. Purchases are under Sales → AI interview package sales.
export const dynamic = "force-dynamic";

export default async function AdminPackagesPage() {
  await requireAdmin();
  const [settings, packageSettings, realCosts, packages] = await Promise.all([getModuleSettings(), getPackageSettings(), getRealLevelCosts(), listPackagesForAdmin()]);
  return (
    <Suspense>
      <PackagesAdmin packages={packages} pricing={settings.pricing} realCosts={realCosts} settings={packageSettings} />
    </Suspense>
  );
}
