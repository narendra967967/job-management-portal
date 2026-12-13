import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/current-user";
import { getModuleSettings } from "@/lib/mock-interviews/config";
import { packageCodes } from "@/lib/mock-interviews/offers";
import { PackageEditor } from "@/components/admin/mock-interviews/package-editor";
import { getPackageForAdmin, getPackageSettings, getRealLevelCosts } from "@/lib/mock-interviews/packages-data";

// Admin → Mock interviews → AI interview packages → New / Edit (spec §2).
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminPackageEditorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ copy?: string }> }) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const sourceId = id === "new" ? sp.copy : id;
  if (id !== "new" && !UUID.test(id)) notFound();
  const [settings, packageSettings, realCosts, source, codes] = await Promise.all([
    getModuleSettings(),
    getPackageSettings(),
    getRealLevelCosts(),
    sourceId && UUID.test(sourceId) ? getPackageForAdmin(sourceId) : null,
    packageCodes(),
  ]);
  if (id !== "new" && !source) notFound();
  return (
    <PackageEditor
      mode={id === "new" ? (source ? "copy" : "new") : "edit"}
      initial={source}
      pricing={settings.pricing}
      durations={settings.durations}
      realCosts={realCosts}
      settings={packageSettings}
      codes={codes}
    />
  );
}
