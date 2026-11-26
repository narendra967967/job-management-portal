import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiSettings } from "@/db/schema";
import type { AiArea } from "@/lib/central-ai-model";

// Central AI alerts (docs/central-ai/spec.md D8): an area running on its
// backup key, or with no working key at all. The state is kept on ai_settings
// for the dashboard's Needs attention; the admin email goes out at most once
// per area and problem every 6 hours. Never in the way of the AI call: errors
// are logged and swallowed.

export type AiAlertKind = "backup" | "failing";

const THROTTLE_MS = 6 * 60 * 60 * 1000;
const COLS = {
  app: { at: "appAlertAt", kind: "appAlertKind" },
  interviews: { at: "interviewsAlertAt", kind: "interviewsAlertKind" },
} as const;

// Per server: the last alert raised for each area, so a busy backup doesn't
// read the database on every call.
const lastRaised: Partial<Record<AiArea, { kind: AiAlertKind; at: number }>> = {};

async function raise(area: AiArea, kind: AiAlertKind, reason: string): Promise<void> {
  try {
    const mem = lastRaised[area];
    if (mem && mem.kind === kind && Date.now() - mem.at < THROTTLE_MS) return;
    const [row] = await db.select().from(aiSettings).where(eq(aiSettings.id, "app"));
    const at = row?.[COLS[area].at];
    const was = row?.[COLS[area].kind];
    lastRaised[area] = { kind, at: Date.now() };
    if (at && was === kind && Date.now() - at.getTime() < THROTTLE_MS) {
      lastRaised[area] = { kind, at: at.getTime() };
      return;
    }
    const set = { [COLS[area].at]: new Date(), [COLS[area].kind]: kind };
    await db.insert(aiSettings).values({ id: "app", ...set }).onConflictDoUpdate({ target: aiSettings.id, set });
    await notifyAdmins(area, kind, reason);
  } catch (e) {
    console.error("[ai-alerts] couldn't record an AI alert:", e instanceof Error ? e.message : e);
  }
}

/** Emails the admins (phase 3b registers the email in Email templates). */
async function notifyAdmins(area: AiArea, kind: AiAlertKind, reason: string): Promise<void> {
  console.warn(`[ai-alerts] ${area}: ${kind === "backup" ? "running on the backup key" : "no working AI key"} (${reason})`);
}

/** A call on this area was answered by the backup key. */
export function onAiBackupUsed(area: AiArea, reason: string): Promise<void> {
  return raise(area, "backup", reason);
}

/** A call on this area failed on every key it has. */
export function onAiKeysFailing(area: AiArea, reason: string): Promise<void> {
  return raise(area, "failing", reason);
}
