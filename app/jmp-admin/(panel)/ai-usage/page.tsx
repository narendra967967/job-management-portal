import { cookies } from "next/headers";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/current-user";
import { DEFAULT_TZ, TZ_COOKIE, isTimeZone, todayIn } from "@/lib/admin/dashboard-model";
import { loadAiUsage } from "@/lib/admin/ai-usage-data";
import { getRetentionConfig } from "@/lib/retention";
import { AiUsageClient } from "@/components/admin/ai-usage/ai-usage-client";

// Admin → Monitoring → AI usage (docs/ai-usage/spec.md): every AI call the app
// made, by section, feature and whose key paid, with estimated cost. Dates come
// from the link (?from=&to=), the last 7 days by default, in the admin's time
// zone; the totals are counted in the database for the whole range.
export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 366;

function shift(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default async function AiUsagePage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const jar = await cookies();
  const tzCookie = jar.get(TZ_COOKIE)?.value;
  const tz = isTimeZone(tzCookie) ? tzCookie : DEFAULT_TZ;
  const today = todayIn(tz);
  let from = sp.from && DATE_RE.test(sp.from) ? sp.from : shift(today, -6);
  const to = sp.to && DATE_RE.test(sp.to) ? sp.to : today;
  // Never more than a year at once.
  if (from > to || shift(from, MAX_DAYS) < to) from = shift(to, -6);
  const [data, retention] = await Promise.all([loadAiUsage({ from, to }, tz), getRetentionConfig()]);
  return (
    // Suspense: the client reads the other filters from the link.
    <Suspense>
      <AiUsageClient data={data} range={{ from, to }} keepDays={retention.aiUsageLogDays} />
    </Suspense>
  );
}
