import "server-only";

import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiKeys, aiSettings } from "@/db/schema";
import { AI_MODEL_GROUPS, type AiArea, type AiAreaSettings, type AiGroupModels, type AiKeySlot, type AiSlot } from "@/lib/central-ai-model";

// Admin Settings → AI (and Mock interviews → Module settings): each area's
// keys as admin sees them. Never the key itself, only its last 4 characters.
// The query doesn't even select the encrypted key: in development React sends
// awaited server values to the browser as debug info.

export async function loadAiAreas(): Promise<Record<AiArea, AiAreaSettings>> {
  const [rows, [state]] = await Promise.all([
    db
      .select({
        area: aiKeys.area,
        slot: aiKeys.slot,
        provider: aiKeys.provider,
        hasKey: sql<boolean>`${aiKeys.keyCiphertext} is not null`,
        keyLast4: aiKeys.keyLast4,
        models: aiKeys.models,
        lastTest: aiKeys.lastTest,
      })
      .from(aiKeys),
    db.select().from(aiSettings).where(eq(aiSettings.id, "app")),
  ]);
  const row = (area: AiArea, slot: AiSlot) => rows.find((r) => r.area === area && r.slot === slot);
  const slot = (area: AiArea, s: AiSlot): AiKeySlot => {
    const r = row(area, s);
    return { provider: r?.provider ?? (s === "backup" ? "openrouter" : "openai"), keyLast4: r?.hasKey ? r.keyLast4 : null, lastTest: r?.hasKey ? (r.lastTest ?? null) : null };
  };
  const model = (area: AiArea, s: AiSlot, group: string) => row(area, s)?.models?.[group] ?? "";
  const groups = Object.fromEntries(
    AI_MODEL_GROUPS.map((g) => [g.key, { primary: model("app", "primary", g.key), backup: model("app", "backup", g.key) }]),
  ) as AiGroupModels;
  const skip = (d: Date | null | undefined) => (d && d.getTime() > Date.now() ? d.toISOString() : null);
  return {
    app: { primary: slot("app", "primary"), backup: slot("app", "backup"), groups, skippingPrimaryUntil: skip(state?.appSkipPrimaryUntil) },
    interviews: {
      primary: slot("interviews", "primary"),
      backup: slot("interviews", "backup"),
      models: { primary: model("interviews", "primary", "default"), backup: model("interviews", "backup", "default") },
      skippingPrimaryUntil: skip(state?.interviewsSkipPrimaryUntil),
    },
  };
}
