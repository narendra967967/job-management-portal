import "server-only";

// When a report that began on the public page is ready: an entry under the bell
// and an email, because the person may have closed the page by then.

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { atsReports, user } from "@/db/schema";
import { sendTemplateEmail } from "@/lib/email-templates";
import { greetingName } from "@/lib/email-templates-model";
import { createNotification } from "@/lib/notifications";
import { absoluteUrl } from "@/lib/site-url";
import { ATS_REPORTS_PATH } from "./model";

export async function tellAtsReportReady(userId: string, id: string): Promise<void> {
  try {
    const [r] = await db
      .select({ role: atsReports.role, score: atsReports.score, seenAt: atsReports.seenAt, name: user.name, email: user.email })
      .from(atsReports)
      .innerJoin(user, eq(user.id, atsReports.userId))
      .where(and(eq(atsReports.id, id), eq(atsReports.userId, userId), eq(atsReports.status, "ready")));
    if (!r) return;
    const path = `${ATS_REPORTS_PATH}/${id}`;
    await createNotification(userId, { type: "ats-report", title: "Your ATS report is ready", body: `Your resume scored ${r.score} out of 100 for ${r.role}. See what to fix first.`, href: path });
    // Wording: admin Masters → Email templates ("ATS report ready").
    await sendTemplateEmail("ats_report_ready", {
      to: r.email,
      values: { user_name: greetingName(r.name), job_title: r.role, ats_score: String(r.score ?? 0) },
      buttonUrl: absoluteUrl(path),
    });
  } catch (e) {
    console.error("[ats] couldn't tell the user their report is ready:", e instanceof Error ? e.message : e);
  }
}
