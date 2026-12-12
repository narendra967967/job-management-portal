import "server-only";

import { sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { candidateAiOpen } from "@/lib/mock-interviews/config";
import { MAX_EVALUATION_TRIES } from "@/lib/mock-interviews/model";
import type { DayRange, InterviewsDashboard } from "@/lib/admin/dashboard-model";
import type { Point } from "@/components/admin/ui/charts";

// The admin dashboard's interview blocks (docs/ai-usage/spec.md, phase 4):
// activity, revenue against AI cost, health, and the most-booked setups. Counted
// in the database for the period, with days in the admin's time zone. Unpaid
// bookings (pending_payment) never count as booked.


type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0);
const startOf = (day: string, tz: string) => sql`((${day}::date)::timestamp at time zone ${tz})`;
const endOf = (day: string, tz: string) => sql`(((${day}::date) + 1)::timestamp at time zone ${tz})`;
const within = (col: SQL, r: DayRange, tz: string) => sql`${col} >= ${startOf(r.from, tz)} and ${col} < ${endOf(r.to, tz)}`;

async function rows(q: SQL): Promise<Row[]> {
  return (await db.execute(q)).rows as Row[];
}

function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d <= end && out.length < 1000) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export async function loadInterviewsDashboard(range: DayRange, tz: string): Promise<InterviewsDashboard> {
  const created = within(sql`i.created_at`, range, tz);
  const days = daysBetween(range.from, range.to);
  // Long periods are shown by month.
  const monthly = days.length > 62;
  const bucket = monthly ? sql`'YYYY-MM'` : sql`'YYYY-MM-DD'`;

  const [open, [act], trend, [money], [health], kinds, levels, lengths] = await Promise.all([
    candidateAiOpen().catch(() => false),
    rows(sql`
      select
        count(*) filter (where i.status <> 'pending_payment' and ${created})::int as booked,
        count(*) filter (where i.status <> 'pending_payment' and ${created} and i.coverage = 'plan')::int as plan,
        count(*) filter (where i.status <> 'pending_payment' and ${created} and i.coverage = 'free')::int as free,
        count(*) filter (where i.status <> 'pending_payment' and ${created} and i.coverage = 'paid')::int as paid,
        count(*) filter (where i.status <> 'pending_payment' and ${created} and i.coverage = 'credit')::int as credit,
        count(*) filter (where i.status <> 'pending_payment' and ${created} and i.coverage = 'pack')::int as pack,
        count(*) filter (where i.status <> 'pending_payment' and ${created} and i.coverage = 'coupon')::int as coupon,
        count(*) filter (where ${within(sql`i.started_at`, range, tz)})::int as started,
        count(*) filter (where i.status = 'completed' and ${within(sql`i.ended_at`, range, tz)})::int as completed,
        count(*) filter (where i.status = 'stopped' and ${within(sql`i.ended_at`, range, tz)})::int as ended_early,
        count(*) filter (where i.status = 'expired' and ${within(sql`i.valid_until`, range, tz)})::int as expired,
        count(*) filter (where i.status = 'interrupted')::int as paused_now,
        count(*) filter (where i.status = 'in_progress')::int as running_now
      from ai_interviews i`),
    rows(sql`
      select to_char(i.created_at at time zone ${tz}, ${bucket}) as k, count(*)::int as n
      from ai_interviews i
      where i.status <> 'pending_payment' and ${created}
      group by 1 order by 1`),
    rows(sql`
      select
        (select coalesce(sum(o.base_amount), 0)::bigint from payment_orders o
          where o.kind = 'ai_interview' and o.status = 'paid' and o.mode = 'live' and ${within(sql`o.paid_at`, range, tz)}) as revenue,
        (select count(*)::int from payment_orders o
          where o.kind = 'ai_interview' and o.status = 'paid' and o.mode = 'live' and ${within(sql`o.paid_at`, range, tz)}) as orders,
        coalesce(sum(i.ai_cost_paise) filter (where i.coverage = 'paid'), 0)::float8 as cost_paid,
        coalesce(sum(i.ai_cost_paise) filter (where i.coverage <> 'paid'), 0)::float8 as cost_included
      from ai_interviews i
      where ${within(sql`i.started_at`, range, tz)}`),
    rows(sql`
      with unreported as (
        select i.id,
          (select count(*) from ai_interview_events e where e.interview_id = i.id and e.kind = 'evaluation_failed') as tries
        from ai_interviews i
        left join interview_evaluations v on v.ai_interview_id = i.id and v.status = 'submitted'
        where i.status in ('completed', 'stopped') and v.id is null
      )
      select
        (select count(*)::int from ai_interviews i
          where i.status = 'failed' and coalesce(i.end_reason, '') not like '%_no_answers' and coalesce(i.end_reason, '') <> 'abandoned'
            and ${within(sql`i.ended_at`, range, tz)}) as problems,
        (select count(*)::int from unreported where tries < ${MAX_EVALUATION_TRIES}) as pending,
        (select count(*)::int from unreported where tries >= ${MAX_EVALUATION_TRIES}) as failed,
        (select count(*)::int from ai_interviews where status = 'interrupted') as paused,
        (select count(*)::int from ai_usage_log l where l.key_kind = 'module' and not l.ok and ${within(sql`l.created_at`, range, tz)}) as ai_failures`),
    rows(sql`select i.category as label, count(*)::int as n from ai_interviews i where i.status <> 'pending_payment' and ${created} group by 1 order by 2 desc, 1 limit 5`),
    rows(sql`select i.difficulty as label, count(*)::int as n from ai_interviews i where i.status <> 'pending_payment' and ${created} group by 1 order by 2 desc, 1`),
    rows(sql`select i.duration_min::text as label, count(*)::int as n from ai_interviews i where i.status <> 'pending_payment' and ${created} group by i.duration_min order by 2 desc, i.duration_min`),
  ]);

  const byKey = new Map(trend.map((t) => [String(t.k), num(t.n)]));
  const keys = monthly ? [...new Set(days.map((d) => d.slice(0, 7)))] : days;
  const trendPoints: Point[] = keys.map((k) => ({
    label: monthly
      ? new Date(`${k}-01T00:00:00`).toLocaleDateString("en-US", { month: "short", year: "2-digit" })
      : new Date(`${k}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    value: byKey.get(k) ?? 0,
  }));
  const points = (r: Row[], suffix = ""): Point[] => r.map((x) => ({ label: `${x.label}${suffix}`, value: num(x.n) }));

  return {
    open,
    activity: {
      booked: num(act.booked),
      byCoverage: { plan: num(act.plan), free: num(act.free), paid: num(act.paid), credit: num(act.credit), pack: num(act.pack), coupon: num(act.coupon) },
      started: num(act.started),
      completed: num(act.completed),
      endedEarly: num(act.ended_early),
      expired: num(act.expired),
      pausedNow: num(act.paused_now),
      runningNow: num(act.running_now),
      trend: trendPoints,
    },
    money: { revenue: num(money.revenue), paidOrders: num(money.orders), costPaid: num(money.cost_paid), costIncluded: num(money.cost_included) },
    health: {
      problems: num(health.problems),
      reportsPending: num(health.pending),
      reportsFailed: num(health.failed),
      pausedNow: num(health.paused),
      aiFailures: num(health.ai_failures),
    },
    setups: { kinds: points(kinds), levels: points(levels), lengths: points(lengths, " min") },
  };
}
