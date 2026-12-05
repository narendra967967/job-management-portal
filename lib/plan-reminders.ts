import "server-only";

// Renewal reminders: one email a day in the last 7 days of a plan (paid plans
// and the free trial alike), personalized with what the user has in Jobtiva
// and pointing at the next plan up. Run daily (~10:00 IST) by
// POST /api/cron/plan-reminders. plan_reminders_sent's key (user, expiry, day)
// makes a second run the same day a no-op; failed sends are retried.
// Account email: no unsubscribe (spec: memory payments-plan).

import { and, asc, eq, gt, lte, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { planRemindersSent, plans, user } from "@/db/schema";
import { activeLeadCount } from "@/lib/entitlements";
import { toPublicPlan, type PublicPlan } from "@/lib/pricing";
import { upgradeSentence } from "@/lib/plan-highlights";
import { formatPrice } from "@/lib/billing-model";
import { SMTP_NOT_CONFIGURED } from "@/lib/email";
import { paragraphsBlock, sendTemplateEmail } from "@/lib/email-templates";
import { greetingName } from "@/lib/email-templates-model";
import { absoluteUrl } from "@/lib/site-url";

const DAY_MS = 86_400_000;

const longDate = (d: Date) =>
  d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Kolkata" });

/**
 * The reminder's values for one user on one day. Wording: admin Engagement →
 * Email templates ("Your plan ends soon"); the sentences that depend on the
 * user's situation are written here and fill its leads_line / upgrade_line.
 */
export function reminderValues(args: {
  firstName: string;
  plan: PublicPlan;
  expiresAt: Date;
  daysLeft: number;
  activeLeads: number;
  upsell: PublicPlan | null;
}): { values: Record<string, string>; buttonUrl: string } {
  const { firstName, plan, expiresAt, daysLeft, activeLeads, upsell } = args;
  const trial = plan.isFree;

  const leads =
    activeLeads > 0
      ? `You're tracking ${activeLeads.toLocaleString("en-IN")} job ${activeLeads === 1 ? "lead" : "leads"} right now. ${
          trial ? "Pick a plan" : "Renew"
        } before then and nothing changes: your leads, contacts and reminders stay right where they are.`
      : `${trial ? "Pick a plan" : "Renew"} before then to keep everything running without a break.`;
  let upgrade: string | null = null;
  if (upsell) {
    const adds = upgradeSentence([plan, upsell], 3);
    const price = upsell.monthlyPrice > 0 ? ` It's ${formatPrice(upsell.monthlyPrice, upsell.currency)} a month.` : "";
    upgrade = trial
      ? `${adds || `${upsell.name} is our most popular next step.`}${price}`
      : `Thinking about more room? ${adds || `${upsell.name} gives you more.`}${price} If you upgrade now, the days left on your current plan count toward it.`;
  }

  return {
    values: {
      user_name: firstName,
      plan_label: trial ? "free trial" : `${plan.name} plan`,
      ends_on: longDate(expiresAt),
      ends_when: daysLeft === 1 ? "tomorrow" : `in ${daysLeft} days`,
      leads_line: paragraphsBlock(leads),
      upgrade_line: paragraphsBlock(upgrade),
      button_text: trial ? "Choose a plan" : upsell ? "Renew or upgrade" : "Renew my plan",
    },
    buttonUrl: trial ? absoluteUrl("/upgrade") : absoluteUrl("/settings?tab=plan"),
  };
}

export interface ReminderRunResult {
  due: number;
  sent: number;
  failed: number;
  skipped: number;
}

export async function runPlanReminders(now = new Date()): Promise<ReminderRunResult> {
  const result: ReminderRunResult = { due: 0, sent: 0, failed: 0, skipped: 0 };

  // Plans ending within 7 days, for active non-admin accounts.
  const due = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      planId: user.planId,
      planExpiresAt: user.planExpiresAt,
    })
    .from(user)
    .where(
      and(
        gt(user.planExpiresAt, now),
        lte(user.planExpiresAt, new Date(now.getTime() + 7 * DAY_MS)),
        ne(user.status, "inactive"),
        ne(user.role, "admin"),
        // Never to an unconfirmed address: it may be a typo or someone else's
        // inbox, and bounces count against the email service's reputation.
        eq(user.emailVerified, true),
      ),
    );

  const paidOffers = (
    await db
      .select()
      .from(plans)
      .where(and(eq(plans.status, "active"), eq(plans.isFree, false), eq(plans.showOnPricing, true)))
      .orderBy(asc(plans.monthlyPrice), asc(plans.yearlyPrice))
  ).map(toPublicPlan);

  for (const u of due) {
    if (!u.planExpiresAt || !u.planId || !u.email) continue;
    const expiresAt = u.planExpiresAt;
    const daysLeft = Math.min(7, Math.max(1, Math.ceil((expiresAt.getTime() - now.getTime()) / DAY_MS)));
    result.due++;

    const [prev] = await db
      .select({ status: planRemindersSent.status })
      .from(planRemindersSent)
      .where(
        and(
          eq(planRemindersSent.userId, u.id),
          eq(planRemindersSent.expiresAt, expiresAt),
          eq(planRemindersSent.daysBefore, daysLeft),
        ),
      );
    if (prev?.status === "sent") {
      result.skipped++;
      continue;
    }

    const [row] = await db.select().from(plans).where(eq(plans.id, u.planId));
    if (!row) {
      result.skipped++;
      continue;
    }
    const plan = toPublicPlan(row);
    // The next plan up: cheapest listed plan priced above this one.
    const upsell = paidOffers.find((p) => p.id !== plan.id && p.monthlyPrice > plan.monthlyPrice) ?? null;

    const email = reminderValues({
      firstName: greetingName(u.name),
      plan,
      expiresAt,
      daysLeft,
      activeLeads: await activeLeadCount(u.id),
      upsell,
    });

    let error: string | null = null;
    try {
      await sendTemplateEmail("plan_ending", { to: u.email, ...email });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      error = msg === SMTP_NOT_CONFIGURED ? "Email (SMTP) isn't set up" : msg.slice(0, 500);
    }
    const values = {
      userId: u.id,
      expiresAt,
      daysBefore: daysLeft,
      planId: row.id,
      upsellPlanId: upsell?.id ?? null,
      sentAt: new Date(),
      status: error ? "failed" : "sent",
      error,
    };
    await db
      .insert(planRemindersSent)
      .values(values)
      .onConflictDoUpdate({
        target: [planRemindersSent.userId, planRemindersSent.expiresAt, planRemindersSent.daysBefore],
        set: { status: values.status, error: values.error, sentAt: values.sentAt, upsellPlanId: values.upsellPlanId },
      });
    if (error) result.failed++;
    else result.sent++;
  }
  return result;
}
