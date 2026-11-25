"use server";

// Admin → Settings → AI model prices: add, change or remove what a model costs,
// used to estimate the cost of AI calls (Monitoring → AI usage). Admin-gated,
// Zod-validated. Prices come in rupees per million tokens and are kept in paise.

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/current-user";
import { aiModelPrices } from "@/db/schema";
import { clearAiPriceCache } from "@/lib/ai-usage";
import { loadAiPrices, type AiPricesData } from "@/lib/admin/ai-prices-data";

// Each change sends back the updated list, so the card shows it at once.
type Result = { ok: true; data: AiPricesData } | { ok: false; error: string };

const rupees = (label: string) =>
  z.coerce
    .number({ message: `${label}: enter a price in rupees.` })
    .min(0, `${label} can't be negative.`)
    .max(1_000_000, `${label} looks too high. Prices are per million tokens.`);

const priceSchema = z.object({
  provider: z.enum(["openai", "anthropic", "openrouter"], { message: "Pick the provider." }),
  model: z.string().trim().min(1, "Enter the model name, exactly as the provider spells it.").max(200, "Keep the model name under 200 characters."),
  input: rupees("Input price"),
  cached: rupees("Cached input price"),
  output: rupees("Output price"),
});

const keySchema = priceSchema.pick({ provider: true, model: true });

const paise = (r: number) => Math.round(r * 100);

export async function saveAiModelPriceAction(input: unknown): Promise<Result> {
  const adminId = await requireAdmin();
  const p = priceSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the price." };
  const v = p.data;
  const values = { inputPerMTokPaise: paise(v.input), cachedPerMTokPaise: paise(v.cached), outputPerMTokPaise: paise(v.output), updatedBy: adminId };
  await db
    .insert(aiModelPrices)
    .values({ provider: v.provider, model: v.model, ...values })
    .onConflictDoUpdate({ target: [aiModelPrices.provider, aiModelPrices.model], set: { ...values, updatedAt: new Date() } });
  clearAiPriceCache();
  revalidatePath("/jmp-admin/settings");
  return { ok: true, data: await loadAiPrices() };
}

export async function deleteAiModelPriceAction(input: unknown): Promise<Result> {
  await requireAdmin();
  const p = keySchema.safeParse(input);
  if (!p.success) return { ok: false, error: "That price wasn't found." };
  await db.delete(aiModelPrices).where(and(eq(aiModelPrices.provider, p.data.provider), eq(aiModelPrices.model, p.data.model)));
  clearAiPriceCache();
  revalidatePath("/jmp-admin/settings");
  return { ok: true, data: await loadAiPrices() };
}
