import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiSettings, user, voiceProviderKeys } from "@/db/schema";
import { AI_AREA_LABELS, aiReasonText, type AiArea } from "@/lib/central-ai-model";
import { sendTemplateEmail } from "@/lib/email-templates";
import { siteUrl } from "@/lib/site-url";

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

export const adminEmails = async () =>
  (
    await db
      .select({ email: user.email })
      .from(user)
      .where(and(eq(user.role, "admin"), eq(user.status, "active")))
  ).map((a) => a.email);

/** Emails every admin, with the wording set in Engagement → Email templates. */
async function notifyAdmins(area: AiArea, kind: AiAlertKind, reason: string): Promise<void> {
  console.warn(`[ai-alerts] ${area}: ${kind === "backup" ? "running on the backup key" : "no working AI key"} (${reason})`);
  for (const to of await adminEmails()) {
    try {
      await sendTemplateEmail(kind === "backup" ? "ai_backup_used" : "ai_keys_failing", {
        to,
        values: { area_name: AI_AREA_LABELS[area], reason: aiReasonText(reason) },
        buttonUrl: `${siteUrl()}/jmp-admin/settings?section=ai`,
      });
    } catch (e) {
      console.error("[ai-alerts] couldn't email an admin:", e instanceof Error ? e.message : e);
    }
  }
}

/**
 * The interviewer's voice stopped working (lib/mock-interviews/voice-service.ts).
 * Kept on the provider's key for the dashboard until it works again; the email
 * goes out at most once every 6 hours for each service. `tell`: its name and the
 * service that speaks instead, or null when interviews don't use it.
 */
export async function onVoiceFailing(provider: string, reason: string, tell: { name: string; instead: string | null } | null): Promise<void> {
  try {
    const [row] = await db.select().from(voiceProviderKeys).where(eq(voiceProviderKeys.provider, provider));
    if (!row) return;
    const told = !tell || (row.alertAt && Date.now() - row.alertAt.getTime() < THROTTLE_MS);
    await db
      .update(voiceProviderKeys)
      .set({ failingReason: reason, failingAt: row.failingAt ?? new Date(), ...(told ? {} : { alertAt: new Date() }) })
      .where(eq(voiceProviderKeys.provider, provider));
    if (told) return;
    console.warn(`[ai-alerts] voice (${provider}) isn't working: ${reason}`);
    for (const to of await adminEmails()) {
      try {
        await sendTemplateEmail("voice_failing", { to, values: { service: tell.name, reason: aiReasonText(reason), now_speaking: tell.instead ?? "The browser's own voice" }, buttonUrl: `${siteUrl()}/jmp-admin/mock-interviews/settings?section=talk` });
      } catch (e) {
        console.error("[ai-alerts] couldn't email an admin:", e instanceof Error ? e.message : e);
      }
    }
  } catch (e) {
    console.error("[ai-alerts] couldn't record a voice alert:", e instanceof Error ? e.message : e);
  }
}

/** A call on this area was answered by the backup key. */
export function onAiBackupUsed(area: AiArea, reason: string): Promise<void> {
  return raise(area, "backup", reason);
}

/** A call on this area failed on every key it has. */
export function onAiKeysFailing(area: AiArea, reason: string): Promise<void> {
  return raise(area, "failing", reason);
}
