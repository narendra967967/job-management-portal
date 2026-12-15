"use server";

// Admin Settings → ATS reports.

import { z } from "zod";
import { db } from "@/lib/db";
import { atsConfig } from "@/db/schema";
import { requireAdmin } from "@/lib/current-user";
import { getAtsConfig } from "@/lib/ats-reports/public";
import { ATS_CONFIG_RANGES as R, type AtsConfig } from "@/lib/ats-reports/config-model";

const schema = z.object({
  holdMinutes: z.number().int().min(R.holdMinutes[0]).max(R.holdMinutes[1]),
  confirmMinutes: z.number().int().min(R.confirmMinutes[0]).max(R.confirmMinutes[1]),
});

export async function getAtsConfigAction(): Promise<AtsConfig> {
  await requireAdmin();
  return getAtsConfig();
}

/** Applies to uploads and sign-ups from now on; ones already waiting keep their time. */
export async function saveAtsConfigAction(raw: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const adminId = await requireAdmin();
  const p = schema.safeParse(raw);
  if (!p.success) return { ok: false, error: "Check the values marked in red." };
  const row = { ...p.data, updatedBy: adminId, updatedAt: new Date() };
  await db.insert(atsConfig).values({ id: "app", ...row }).onConflictDoUpdate({ target: atsConfig.id, set: row });
  return { ok: true };
}
