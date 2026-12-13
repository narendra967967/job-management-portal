import { requireAdmin } from "@/lib/current-user";
import { ModuleSettingsClient } from "@/components/admin/mock-interviews/module-settings";
import { getModuleSettings } from "@/lib/mock-interviews/config";
import { loadAiAreas } from "@/lib/admin/ai-keys-data";
import { loadAiPrices } from "@/lib/admin/ai-prices-data";
import { loadVoiceUse } from "@/lib/mock-interviews/admin-data";
import { getPackageSettings, getRealLevelCosts } from "@/lib/mock-interviews/packages-data";
import { voiceKeyStatuses } from "@/lib/mock-interviews/voice-service";

// Admin → Mock interviews → Module settings (docs/interview-prep/spec.md §4).
export const dynamic = "force-dynamic";

export default async function MockInterviewSettingsPage({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  await requireAdmin();
  const [settings, sp, areas, prices, packageSettings, voiceKeys, realCosts, voiceUse] = await Promise.all([getModuleSettings(), searchParams, loadAiAreas(), loadAiPrices(), getPackageSettings(), voiceKeyStatuses(), getRealLevelCosts(), loadVoiceUse()]);
  return <ModuleSettingsClient initial={settings} section={sp.section} aiArea={areas.interviews} prices={prices} packageSettings={packageSettings} voiceKeys={voiceKeys} realCosts={realCosts} voiceUse={voiceUse} />;
}
