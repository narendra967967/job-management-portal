import "server-only";

import { sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { candidateAiOpen } from "@/lib/mock-interviews/config";
import { MAX_EVALUATION_TRIES } from "@/lib/mock-interviews/model";
import type { DayRange, InterviewsDashboard } from "@/lib/admin/dashboard-model";
import type { Point } from "@/components/admin/ui/charts";
import { VOICE_GST_PERCENT } from "@/lib/mock-interviews/voices";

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
        count(*) filter (where i.status = 'in_progress')::int as running_now,
        count(*) filter (where ${within(sql`i.started_at`, range, tz)}
          and exists (select 1 from ai_interview_messages m where m.interview_id = i.id and m.spoken))::int as spoken,
        (select avg(v.overall)::float8 from interview_evaluations v join ai_interviews x on x.id = v.ai_interview_id
          where v.status = 'submitted' and ${within(sql`x.started_at`, range, tz)}) as score
      from ai_interviews i`),
    rows(sql`
      select to_char(i.created_at at time zone ${tz}, ${bucket}) as k, count(*)::int as n
      from ai_interviews i
      where i.status <> 'pending_payment' and ${created}
      group by 1 order by 1`),
    rows(sql`
      with mine as (
        select i.ai_cost_paise - i.voice_cost_paise as ai, i.voice_cost_paise * ${1 + VOICE_GST_PERCENT / 100}::float8 as voice,
          o.base_amount as paid, c.value_paise as credit
        from ai_interviews i
        left join payment_orders o on o.ai_interview_id = i.id and o.kind = 'ai_interview' and o.status = 'paid' and o.mode = 'live'
        left join (
          select cr.id, cr.value_paise from interview_credits cr
          join interview_package_purchases p on p.id = cr.purchase_id
          join payment_orders po on po.id = p.payment_order_id and po.mode = 'live'
        ) c on c.id = i.credit_id and i.coverage = 'pack'
        where ${within(sql`i.started_at`, range, tz)}
      )
      select
        coalesce(sum(coalesce(paid, 0) + coalesce(credit, 0)), 0)::bigint as income,
        count(paid)::int as paid,
        count(credit)::int as packs,
        coalesce(sum(ai + voice) filter (where paid is not null or credit is not null), 0)::float8 as cost_earning,
        coalesce(sum(ai + voice) filter (where paid is null and credit is null), 0)::float8 as cost_other,
        coalesce(sum(voice), 0)::float8 as voice,
        coalesce(sum(ai), 0)::float8 as ai,
        (select coalesce(sum(o.base_amount), 0)::bigint from payment_orders o
          where o.kind = 'ai_interview_package' and o.status = 'paid' and o.mode = 'live' and ${within(sql`o.paid_at`, range, tz)}) as package_sales
      from mine`),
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
        (select count(*)::int from ai_usage_log l where l.key_kind = 'module' and l.feature not in ('interview_voice', 'interview_voice_sample') and not l.ok and ${within(sql`l.created_at`, range, tz)}) as ai_failures,
        (select count(*)::int from ai_interviews i where i.voice_missed > 0 and ${within(sql`i.started_at`, range, tz)}) as voice_missed`),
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
      spoken: num(act.spoken),
      averageScore: act.score === null || act.score === undefined ? null : num(act.score),
      trend: trendPoints,
    },
    money: {
      income: num(money.income),
      paid: num(money.paid),
      fromPackages: num(money.packs),
      costEarning: num(money.cost_earning),
      costOther: num(money.cost_other),
      voiceCost: num(money.voice),
      aiCost: num(money.ai),
      packageSales: num(money.package_sales),
    },
    health: {
      problems: num(health.problems),
      reportsPending: num(health.pending),
      reportsFailed: num(health.failed),
      pausedNow: num(health.paused),
      aiFailures: num(health.ai_failures),
      voiceMissed: num(health.voice_missed),
    },
    setups: { kinds: points(kinds), levels: points(levels), lengths: points(lengths, " min") },
  };
}
