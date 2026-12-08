import "server-only";

// "Your AI interview credits expire soon" (docs/interview-packs/spec.md P27):
// once per purchase, 7 days before its credits expire, and only while some are
// still unused. Run by the daily mock interviews job (engine.ts).

import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { interviewPackagePurchases } from "@/db/schema";
import { sendTemplateEmail } from "@/lib/email-templates";
import { greetingName } from "@/lib/email-templates-model";
import { absoluteUrl } from "@/lib/site-url";
import { DIFFICULTIES, type Difficulty } from "./model";
import { contentsLabel, sortItems, type PackageItem } from "./packages-model";

const REMIND_DAYS = 7;

export async function sendCreditExpiryReminders(now = new Date()): Promise<number> {
  const due = await db.execute(sql`
    select p.id, p.package_name, p.expires_at, u.name, u.email, c.difficulty, c.duration_min, count(*)::int as n
      from interview_package_purchases p
      join "user" u on u.id = p.user_id
      join interview_credits c on c.purchase_id = p.id and c.used_at is null and c.expires_at > ${now}
     where p.expiry_reminder_sent_at is null
       and p.expires_at > ${now}
       and p.expires_at <= ${now}::timestamptz + make_interval(days => ${REMIND_DAYS})
       and u.status <> 'inactive'
     group by p.id, p.package_name, p.expires_at, u.name, u.email, c.difficulty, c.duration_min`);
  type Row = { id: string; package_name: string; expires_at: Date | string; name: string; email: string; difficulty: string; duration_min: number; n: number };
  const byPurchase = new Map<string, { row: Row; left: PackageItem[] }>();
  for (const r of due.rows as Row[]) {
    if (!(DIFFICULTIES as readonly string[]).includes(r.difficulty)) continue;
    const g = byPurchase.get(r.id) ?? { row: r, left: [] };
    g.left.push({ difficulty: r.difficulty as Difficulty, durationMin: r.duration_min, count: r.n });
    byPurchase.set(r.id, g);
  }

  let sent = 0;
  for (const { row, left } of byPurchase.values()) {
    // Claim it first, so two runs can't both send.
    const claimed = await db
      .update(interviewPackagePurchases)
      .set({ expiryReminderSentAt: now })
      .where(and(eq(interviewPackagePurchases.id, row.id), isNull(interviewPackagePurchases.expiryReminderSentAt)))
      .returning({ id: interviewPackagePurchases.id });
    if (!claimed.length) continue;
    const expires = new Date(row.expires_at);
    const days = Math.max(1, Math.ceil((expires.getTime() - now.getTime()) / 86_400_000));
    try {
      // Wording: admin Engagement → Email templates ("AI interview credits expire soon").
      await sendTemplateEmail("interview_credits_expiring", {
        to: row.email,
        values: {
          user_name: greetingName(row.name),
          package_name: row.package_name,
          credits_left: contentsLabel(sortItems(left)),
          expires_on: expires.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Kolkata" }),
          expires_when: days === 1 ? "tomorrow" : `in ${days} days`,
        },
        buttonUrl: absoluteUrl("/mock-interviews/packages"),
      });
      sent++;
    } catch (err) {
      // Let the next run try again.
      await db.update(interviewPackagePurchases).set({ expiryReminderSentAt: null }).where(eq(interviewPackagePurchases.id, row.id));
      console.error("[packages] credit expiry reminder failed:", err instanceof Error ? err.message : err);
    }
  }
  return sent;
}

