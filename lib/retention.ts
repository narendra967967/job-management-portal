import "server-only";

// Applies admin Settings → Data retention: deletes log-like rows older than
// each type's window. Called by the daily purge cron (/api/cron/purge-leads).

import { and, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  actionCodes,
  aiInterviewEvents,
  aiUsageLog,
  couponAttempts,
  signInFailures,
  broadcastRecipients,
  gmailIngestErrors,
  gmailProcessedMessages,
  inboundEmailLog,
  kbConversations,
  leadAutoActions,
  leadPurgeLog,
  notifications,
  retentionConfig,
  aiActionUses,
  sentEmailLog,
} from "@/db/schema";
import { RETENTION_DEFAULTS, RETENTION_TYPES, type RetentionConfig, type RetentionKey } from "@/lib/retention-model";
import { deleteAbandonedSignups } from "@/lib/abandoned-signups";

export async function getRetentionConfig(): Promise<RetentionConfig> {
  const [row] = await db.select().from(retentionConfig).limit(1);
  const out = { ...RETENTION_DEFAULTS };
  for (const t of RETENTION_TYPES) {
    const v = row?.[t.key];
    // Clamp to the allowed range even if the row was edited by hand; 0 stays 0 (off) where allowed.
    if (typeof v === "number") out[t.key] = t.allowOff && v <= 0 ? 0 : Math.min(t.max, Math.max(t.min, v));
  }
  return out;
}

const cutoff = (days: number) => new Date(Date.now() - days * 24 * 60 * 60_000);

/** Old automatic-move history. Undone moves stay: they're what keeps that rule
 *  off the lead, and they go when the lead does. */
export async function trimAutoActions(days: number): Promise<number> {
  const rows = await db
    .delete(leadAutoActions)
    .where(and(lt(leadAutoActions.createdAt, cutoff(days)), isNull(leadAutoActions.undoneAt)))
    .returning({ id: leadAutoActions.id });
  return rows.length;
}

/** Delete everything past its window. Returns rows removed per type. */
export async function runRetention(): Promise<Record<RetentionKey, number>> {
  const c = await getRetentionConfig();
  // Expired one-time confirmation codes (lib/action-codes.ts) — no setting needed.
  await db.delete(actionCodes).where(lt(actionCodes.expiresAt, new Date()));
  // AI button counters only matter for the current day or week (a fixed window, not a log).
  await db.delete(aiActionUses).where(lt(aiActionUses.usedAt, new Date(Date.now() - 15 * 24 * 60 * 60 * 1000)));
  const removed = async (q: Promise<{ id?: unknown }[]>) => (await q).length;
  return {
    inboundLogDays: await removed(
      db.delete(inboundEmailLog).where(lt(inboundEmailLog.receivedAt, cutoff(c.inboundLogDays))).returning({ id: inboundEmailLog.id }),
    ),
    ingestIssueDays: await removed(
      db.delete(gmailIngestErrors).where(lt(gmailIngestErrors.createdAt, cutoff(c.ingestIssueDays))).returning({ id: gmailIngestErrors.id }),
    ),
    processedLedgerDays: await removed(
      db
        .delete(gmailProcessedMessages)
        .where(lt(gmailProcessedMessages.processedAt, cutoff(c.processedLedgerDays)))
        .returning({ id: gmailProcessedMessages.messageId }),
    ),
    leadPurgeLogDays: await removed(
      db.delete(leadPurgeLog).where(lt(leadPurgeLog.runAt, cutoff(c.leadPurgeLogDays))).returning({ id: leadPurgeLog.id }),
    ),
    notificationDays: await removed(
      db.delete(notifications).where(lt(notifications.createdAt, cutoff(c.notificationDays))).returning({ id: notifications.id }),
    ),
    autoActionDays: await trimAutoActions(c.autoActionDays),
    kbConversationDays: await removed(
      db.delete(kbConversations).where(lt(kbConversations.updatedAt, cutoff(c.kbConversationDays))).returning({ id: kbConversations.id }),
    ),
    // Only lists of broadcasts that are done; one still sending keeps its queue.
    broadcastQueueDays: await removed(
      db
        .delete(broadcastRecipients)
        .where(
          and(
            lt(broadcastRecipients.createdAt, cutoff(c.broadcastQueueDays)),
            inArray(
              broadcastRecipients.broadcastId,
              sql`(select id from broadcasts where status in ('sent', 'canceled'))`,
            ),
          ),
        )
        .returning({ id: broadcastRecipients.id }),
    ),
    sentEmailLogDays: await removed(
      db.delete(sentEmailLog).where(lt(sentEmailLog.sentAt, cutoff(c.sentEmailLogDays))).returning({ id: sentEmailLog.id }),
    ),
    aiInterviewEventDays: await removed(
      db.delete(aiInterviewEvents).where(lt(aiInterviewEvents.createdAt, cutoff(c.aiInterviewEventDays))).returning({ id: aiInterviewEvents.id }),
    ),
    aiUsageLogDays: await removed(
      db.delete(aiUsageLog).where(lt(aiUsageLog.createdAt, cutoff(c.aiUsageLogDays))).returning({ id: aiUsageLog.id }),
    ),
    couponAttemptDays: await removed(
      db.delete(couponAttempts).where(lt(couponAttempts.createdAt, cutoff(c.couponAttemptDays))).returning({ id: couponAttempts.id }),
    ),
    signInFailureDays: await removed(
      db.delete(signInFailures).where(lt(signInFailures.createdAt, cutoff(c.signInFailureDays))).returning({ id: signInFailures.id }),
    ),
    // Accounts, not logs: only abandoned self sign-ups (every rule in lib/abandoned-signups.ts).
    unconfirmedSignupDays: await deleteAbandonedSignups(c.unconfirmedSignupDays),
  };
}
