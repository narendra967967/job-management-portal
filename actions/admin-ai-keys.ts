"use server";

// Admin Settings → AI (and Mock interviews → Module settings): save an area's
// primary and backup keys and models, and test one key (docs/central-ai/spec.md
// D2–D9). Admin-gated, Zod-validated. Keys are encrypted before they're stored
// and never sent back; only their last 4 characters are.

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/current-user";
import { aiKeys, aiSettings } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import { clearAiKeyCache } from "@/lib/ai-keys";
import { AI_KEY_NOT_SAVED, testAiKey } from "@/lib/ai";
import { loadAiAreas } from "@/lib/admin/ai-keys-data";
import { saveActionLimits } from "@/lib/ai-action-limits";
import { ACTION_LIMIT_MAX, AI_ACTION_KEYS, type AiAction } from "@/lib/ai-action-limits-model";
import { AI_MODEL_GROUPS, MODEL_NAME_RE, type AiArea, type AiAreaSettings, type AiKeyTestResult, type AiSlot } from "@/lib/central-ai-model";

type AreasResult = { ok: true; areas: Record<AiArea, AiAreaSettings> } | { ok: false; error: string };

const provider = z.enum(["openai", "anthropic", "openrouter"], { message: "Pick the provider." });
const model = z.string().trim().regex(MODEL_NAME_RE, "Model names use letters, numbers and . _ / : - only, up to 120 characters.");
const apiKey = z
  .string()
  .trim()
  .max(500, "That key is too long.")
  .refine((k) => k === "" || k.length >= 20, "That doesn't look like a full API key.");

const slotSchema = z.object({ provider, key: apiKey.default(""), remove: z.boolean().default(false) });

const saveSchema = z.discriminatedUnion("area", [
  z.object({
    area: z.literal("app"),
    primary: slotSchema,
    backup: slotSchema,
    groups: z.object(Object.fromEntries(AI_MODEL_GROUPS.map((g) => [g.key, z.object({ primary: model, backup: model })])) as Record<string, z.ZodObject<{ primary: typeof model; backup: typeof model }>>),
  }),
  z.object({
    area: z.literal("interviews"),
    primary: slotSchema,
    backup: slotSchema,
    models: z.object({ primary: model, backup: model }),
  }),
]);

function revalidate() {
  revalidatePath("/jmp-admin/settings");
  revalidatePath("/jmp-admin/mock-interviews/settings");
}

export async function saveAiAreaAction(input: unknown): Promise<AreasResult> {
  const adminId = await requireAdmin();
  const p = saveSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the AI settings." };
  const v = p.data;
  if (v.primary.remove) return { ok: false, error: "The primary key can be replaced but not removed." };

  const current = await db.select().from(aiKeys).where(eq(aiKeys.area, v.area));
  const has = (slot: AiSlot) => !!current.find((r) => r.slot === slot)?.keyCiphertext;
  const backupKept = v.backup.remove ? false : !!v.backup.key || has("backup");
  if (!v.primary.key && !has("primary") && (v.backup.key || has("backup")) && !v.backup.remove) {
    return { ok: false, error: "Add the primary key first; the backup is only used when the primary fails." };
  }

  const modelsFor = (slot: AiSlot): Record<string, string> =>
    v.area === "app"
      ? Object.fromEntries(AI_MODEL_GROUPS.map((g) => [g.key, (v.groups[g.key] as { primary: string; backup: string })[slot]]))
      : { default: v.models[slot] };

  await db.transaction(async (tx) => {
    for (const slot of ["primary", "backup"] as const) {
      const s = v[slot];
      if (slot === "backup" && s.remove) {
        await tx.delete(aiKeys).where(and(eq(aiKeys.area, v.area), eq(aiKeys.slot, "backup")));
        continue;
      }
      if (slot === "backup" && !backupKept) continue; // no backup key and none typed: nothing to keep
      const keyPatch = s.key ? { keyCiphertext: encryptSecret(s.key), keyLast4: s.key.slice(-4), lastTest: null } : {};
      // A new key or provider makes the last test stale.
      const old = current.find((r) => r.slot === slot);
      const providerChanged = old && old.provider !== s.provider;
      const values = { provider: s.provider, models: modelsFor(slot), updatedBy: adminId, ...keyPatch, ...(providerChanged ? { lastTest: null } : {}) };
      await tx
        .insert(aiKeys)
        .values({ area: v.area, slot, ...values })
        .onConflictDoUpdate({ target: [aiKeys.area, aiKeys.slot], set: { ...values, updatedAt: new Date() } });
    }
    // A saved change ends any skip window: the next call tries the primary again.
    const skipCol = v.area === "app" ? { appSkipPrimaryUntil: null } : { interviewsSkipPrimaryUntil: null };
    await tx.insert(aiSettings).values({ id: "app", ...skipCol }).onConflictDoUpdate({ target: aiSettings.id, set: skipCol });
  });
  clearAiKeyCache();
  revalidate();
  return { ok: true, areas: await loadAiAreas() };
}

const actionLimit = z.number().int().min(0).max(ACTION_LIMIT_MAX, `Use ${ACTION_LIMIT_MAX} or less.`).nullable();
const tierSchema = z.object(Object.fromEntries(AI_ACTION_KEYS.map((a) => [a, actionLimit])) as Record<AiAction, typeof actionLimit>);
const actionLimitsSchema = z.object({ free: tierSchema, paid: tierSchema });

/** Settings → AI → Button limits: tries per AI button for Free and paid users. */
export async function saveAiActionLimitsAction(input: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireAdmin();
  const p = actionLimitsSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the limits." };
  await saveActionLimits(p.data);
  revalidatePath("/jmp-admin/settings");
  return { ok: true };
}

const testSchema = z.object({ area: z.enum(["app", "interviews"]), slot: z.enum(["primary", "backup"]) });

export async function testAiAreaKeyAction(input: unknown): Promise<{ ok: true; result: AiKeyTestResult } | { ok: false; error: string }> {
  await requireAdmin();
  const p = testSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Unknown key." };
  try {
    const result = await testAiKey(p.data.area, p.data.slot);
    await db.update(aiKeys).set({ lastTest: result }).where(and(eq(aiKeys.area, p.data.area), eq(aiKeys.slot, p.data.slot)));
    revalidate();
    return { ok: true, result };
  } catch (e) {
    if (e instanceof Error && e.message === AI_KEY_NOT_SAVED) return { ok: false, error: "Save a key first." };
    console.error("[admin-ai-keys] key test failed:", e instanceof Error ? e.message : e);
    return { ok: false, error: "The test couldn't run. Try again." };
  }
}
