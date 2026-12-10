import { NextResponse, type NextRequest } from "next/server";
import { runJob } from "@/lib/job-runs";
import { runPlanReminders } from "@/lib/plan-reminders";
import { sendMonthlyStatements } from "@/lib/referrals/statements";

// Renewal reminders (7 … 1 days before a plan ends). Called once a day, around
// 10:00 IST, by the host crontab. Public URL, so it requires the bearer
// CRON_SECRET and rejects otherwise before doing any work. Safe to call twice.
// Also sends referral partners their monthly statement (once a month each).

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await runJob("reminders", async () => ({ ...(await runPlanReminders()), ...(await sendMonthlyStatements()) }));
  return NextResponse.json({ ok: true, ...result });
}
