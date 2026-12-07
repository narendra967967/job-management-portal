import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/current-user";
import { getModuleSettings } from "@/lib/mock-interviews/config";
import { PackageEditor } from "@/components/admin/mock-interviews/package-editor";
import { PACKAGE_DEFAULTS } from "@/lib/mock-interviews/packages-model";
import { SAMPLE_PACKAGES, SAMPLE_PACKAGE_LIST, SAMPLE_REAL_COSTS } from "@/lib/mock-interviews/packages-sample";

// Admin → Mock interviews → Packages → New / Edit (spec §2). Build step 1: real
// rates and lengths, sample packages and costs; saving isn't wired yet.
export const dynamic = "force-dynamic";

export default async function AdminPackageEditorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ copy?: string }> }) {
  await requireAdmin();
  if (!SAMPLE_PACKAGES) notFound();
  const [{ id }, sp, settings] = await Promise.all([params, searchParams, getModuleSettings()]);
  const source = SAMPLE_PACKAGE_LIST.find((p) => p.id === (id === "new" ? sp.copy : id)) ?? null;
  if (id !== "new" && !source) notFound();
  return (
    <PackageEditor
      mode={id === "new" ? (source ? "copy" : "new") : "edit"}
      initial={source}
      pricing={settings.pricing}
      durations={settings.durations}
      realCosts={SAMPLE_REAL_COSTS}
      settings={PACKAGE_DEFAULTS}
    />
  );
}
