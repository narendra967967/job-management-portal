"use client";

// Admin → Orders & payments: charts under the table (owner, December 9, 2026).
// They're drawn from exactly the rows the filters above select, so changing a
// filter changes the charts. Grouped by how often they're used: money, then
// payment health, then customers and timing.

import { useMemo } from "react";
import { ORDER_STATUS_LABELS, type AdminOrderRow } from "@/lib/billing-model";
import { AQUA, BLUE, Bars, ChartCard, Columns, DAYS, Heat, Line, ORANGE, OUTCOME, SLOTS, bucketKey, buckets, count, money, pct, type Fmt, type Series } from "@/components/admin/ui/chart-blocks";

const SOLD = {
  plan: { label: "Plans", color: BLUE },
  ai_interview: { label: "AI mock interviews", color: ORANGE },
  ai_interview_package: { label: "AI interview packages", color: AQUA },
} as const;
const soldOf = (r: AdminOrderRow): keyof typeof SOLD => (r.kind === "ai_interview" || r.kind === "ai_interview_package" ? r.kind : "plan");

/* ---------------- the charts ---------------- */

export function OrdersCharts({ rows, from, to, capped }: { rows: AdminOrderRow[]; from: string; to: string; capped: boolean }) {
  const data = useMemo(() => {
    const { unit, keys, labels } = buckets(from, to);
    const at = new Map(keys.map((k, i) => [k, i]));
    const idx = (iso: string) => at.get(bucketKey(new Date(iso), unit)) ?? -1;
    const paid = rows.filter((r) => r.status === "paid" && r.paidAt);
    const zero = () => keys.map(() => 0);

    // 1. Revenue over time, by what was sold (before GST).
    const soldKeys = Object.keys(SOLD) as (keyof typeof SOLD)[];
    const revBySold = soldKeys.map(() => zero());
    for (const r of paid) {
      const i = idx(r.paidAt!);
      if (i >= 0) revBySold[soldKeys.indexOf(soldOf(r))][i] += r.base;
    }
    const soldSeries: Series[] = soldKeys.map((k) => ({ key: k, ...SOLD[k] }));

    // 2. Revenue by what was sold.
    const soldTotals = soldKeys.map((k, j) => ({ label: SOLD[k].label, value: revBySold[j].reduce((a, b) => a + b, 0) }));

    // 3. Revenue by plan, monthly vs yearly (top 8, the rest as Other).
    const planRows = paid.filter((r) => soldOf(r) === "plan");
    const byPlan = new Map<string, [number, number]>();
    for (const r of planRows) {
      const v = byPlan.get(r.planName) ?? [0, 0];
      v[r.period === "yearly" ? 1 : 0] += r.base;
      byPlan.set(r.planName, v);
    }
    let planItems = [...byPlan.entries()].map(([label, values]) => ({ label, values: [...values] })).sort((a, b) => b.values[0] + b.values[1] - (a.values[0] + a.values[1]));
    if (planItems.length > 8) {
      const rest = planItems.slice(7).reduce((acc, it) => [acc[0] + it.values[0], acc[1] + it.values[1]], [0, 0]);
      planItems = [...planItems.slice(0, 7), { label: "Other", values: rest }];
    }

    // 4. Plan money by order type.
    const typeKeys = ["new", "renew", "upgrade"] as const;
    const byType = typeKeys.map(() => zero());
    for (const r of planRows) {
      const t = typeKeys.indexOf(r.kind as (typeof typeKeys)[number]);
      const i = idx(r.paidAt!);
      if (t >= 0 && i >= 0) byType[t][i] += r.base;
    }

    // 5. GST collected: price before GST and GST.
    const base = zero();
    const gst = zero();
    for (const r of paid) {
      const i = idx(r.paidAt!);
      if (i >= 0) {
        base[i] += r.base;
        gst[i] += r.tax;
      }
    }

    // 6. Average order value (before GST).
    const paidCount = zero();
    for (const r of paid) {
      const i = idx(r.paidAt!);
      if (i >= 0) paidCount[i]++;
    }
    const aov = keys.map((_, i) => (paidCount[i] ? Math.round(base[i] / paidCount[i]) : null));

    // 7–8. Outcomes of every attempt, by when it started.
    const outcomeKeys = ["paid", "cancelled", "created", "failed"] as const;
    const outcomes = outcomeKeys.map(() => zero());
    for (const r of rows) {
      const o = outcomeKeys.indexOf(r.status as (typeof outcomeKeys)[number]);
      const i = idx(r.createdAt);
      if (o >= 0 && i >= 0) outcomes[o][i]++;
    }
    const attempts = keys.map((_, i) => outcomes.reduce((n, s) => n + s[i], 0));
    const success = keys.map((_, i) => (attempts[i] ? (outcomes[0][i] / attempts[i]) * 100 : null));

    // 9. Why payments fail.
    const reasons = new Map<string, number>();
    for (const r of rows) if (r.status === "failed") {
      const k = (r.failureReason ?? "").trim().replace(/\s+/g, " ").slice(0, 90) || "No reason given";
      reasons.set(k, (reasons.get(k) ?? 0) + 1);
    }
    let reasonItems = [...reasons.entries()].map(([label, n]) => ({ label, values: [n] })).sort((a, b) => b.values[0] - a.values[0]);
    if (reasonItems.length > 8) reasonItems = [...reasonItems.slice(0, 7), { label: "Other reasons", values: [reasonItems.slice(7).reduce((n, it) => n + it.values[0], 0)] }];

    // 10. How people pay.
    const METHOD: Record<string, string> = { upi: "UPI", card: "Card", netbanking: "Net banking", wallet: "Wallet", emi: "EMI", paylater: "Pay later" };
    const methods = new Map<string, [number, number]>();
    for (const r of paid) {
      const k = r.method ? (METHOD[r.method.toLowerCase()] ?? r.method) : "Not recorded";
      const v = methods.get(k) ?? [0, 0];
      v[0]++;
      v[1] += r.base;
      methods.set(k, v);
    }
    const methodList = [...methods.entries()].sort((a, b) => b[1][0] - a[1][0]);

    // 11. Paying customers: first-time (first ever payment in that period) vs returning.
    const firstTime = zero();
    const returning = zero();
    const seen = keys.map(() => new Set<string>());
    for (const r of paid) {
      const i = idx(r.paidAt!);
      const who = r.user?.email?.toLowerCase();
      if (i < 0 || !who || seen[i].has(who)) continue;
      seen[i].add(who);
      const first = r.userFirstPaidAt && bucketKey(new Date(r.userFirstPaidAt), unit) === keys[i];
      (first ? firstTime : returning)[i]++;
    }

    // 12. When people pay (local time).
    const heat = DAYS.map(() => SLOTS.map(() => 0));
    for (const r of paid) {
      const d = new Date(r.paidAt!);
      heat[(d.getDay() + 6) % 7][Math.floor(d.getHours() / 3)]++;
    }

    return { unit, labels, revBySold, soldSeries, soldTotals, planItems, byType, base, gst, aov, outcomes, outcomeKeys, attempts, success, reasonItems, methodList, firstTime, returning, heat, paidCount: paid.length, hasTest: rows.some((r) => r.mode === "test") };
  }, [rows, from, to]);

  const per = data.unit === "day" ? "day" : data.unit === "week" ? "week" : "month";
  const { labels } = data;
  const noPaid = data.paidCount === 0 && "No paid orders in this selection.";
  const timeTable = (series: Series[], values: number[][], fmt: Fmt) => ({
    head: [data.unit === "month" ? "Month" : data.unit === "week" ? "Week of" : "Day", ...series.map((s) => s.label)],
    rows: labels.map((l, i) => [l, ...series.map((_, j) => fmt(values[j][i]))]),
  });
  const outcomeSeries: Series[] = data.outcomeKeys.map((k) => ({ key: k, label: ORDER_STATUS_LABELS[k], color: OUTCOME[k] }));
  const typeSeries: Series[] = [
    { key: "new", label: "New", color: BLUE },
    { key: "renew", label: "Renewal", color: ORANGE },
    { key: "upgrade", label: "Upgrade", color: AQUA },
  ];
  const periodSeries: Series[] = [
    { key: "monthly", label: "Monthly", color: BLUE },
    { key: "yearly", label: "Yearly", color: ORANGE },
  ];
  const gstSeries: Series[] = [
    { key: "base", label: "Before GST", color: BLUE },
    { key: "gst", label: "GST", color: ORANGE },
  ];
  const custSeries: Series[] = [
    { key: "first", label: "First-time", color: BLUE },
    { key: "returning", label: "Returning", color: ORANGE },
  ];
  const groupCls = "grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2";

  return (
    <div className="space-y-6">
      {(capped || data.hasTest) && (
        <p className="text-xs text-muted-foreground">
          {capped && "Charts cover the newest 5,000 orders in this range. "}
          {data.hasTest && "Includes test payments; set Payment mode to Live to leave them out."}
        </p>
      )}

      <div className="space-y-3">
        <h2 className="text-base font-semibold">Money</h2>
        <ChartCard
          title="Revenue over time"
          info={`Paid orders, before GST, per ${per}, by what was sold.`}
          legend={data.soldSeries}
          empty={noPaid}
          table={timeTable(data.soldSeries, data.revBySold, money)}
        >
          <Columns grid={{ labels, series: data.soldSeries, values: data.revBySold }} fmt={money} ariaLabel={`Revenue per ${per}, by what was sold`} />
        </ChartCard>
        <div className={groupCls}>
          <ChartCard
            title="Revenue by what was sold"
            info="Before GST."
            empty={noPaid}
            table={{ head: ["Sold", "Revenue", "Share"], rows: data.soldTotals.map((s) => [s.label, money(s.value), pct((s.value / Math.max(1, data.soldTotals.reduce((n, t) => n + t.value, 0))) * 100)]) }}
          >
            <Bars items={data.soldTotals.map((s) => ({ label: s.label, values: [s.value] }))} series={[{ key: "v", label: "Revenue", color: BLUE }]} fmt={money} ariaLabel="Revenue by what was sold" />
          </ChartCard>
          <ChartCard
            title="Revenue by plan"
            info="Plan payments before GST, split by monthly and yearly billing. Top 7 plans, the rest as Other."
            legend={periodSeries}
            empty={data.planItems.length === 0 && "No paid plan orders in this selection."}
            table={{ head: ["Plan", "Monthly", "Yearly"], rows: data.planItems.map((p) => [p.label, money(p.values[0]), money(p.values[1])]) }}
          >
            <Bars items={data.planItems} series={periodSeries} fmt={money} ariaLabel="Revenue by plan, monthly and yearly" />
          </ChartCard>
          <ChartCard
            title="New, renewal and upgrade"
            info={`Plan payments before GST, per ${per}, by order type. Renewals show people paying again.`}
            legend={typeSeries}
            empty={data.planItems.length === 0 && "No paid plan orders in this selection."}
            table={timeTable(typeSeries, data.byType, money)}
          >
            <Columns grid={{ labels, series: typeSeries, values: data.byType }} fmt={money} ariaLabel={`Plan revenue per ${per}, by order type`} />
          </ChartCard>
          <ChartCard title="GST collected" info={`Paid orders per ${per}: the price before GST and the GST on top.`} legend={gstSeries} empty={noPaid} table={timeTable(gstSeries, [data.base, data.gst], money)}>
            <Columns grid={{ labels, series: gstSeries, values: [data.base, data.gst] }} fmt={money} ariaLabel={`Price before GST and GST per ${per}`} />
          </ChartCard>
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-semibold">Payment health</h2>
        <div className={groupCls}>
          <ChartCard
            title="Payment outcomes"
            info={`Every payment attempt per ${per}, by when it started.`}
            legend={outcomeSeries}
            empty={data.attempts.every((n) => n === 0) && "No payment attempts in this selection."}
            table={timeTable(outcomeSeries, data.outcomes, count)}
          >
            <Columns grid={{ labels, series: outcomeSeries, values: data.outcomes }} fmt={count} ariaLabel={`Payment attempts per ${per}, by outcome`} />
          </ChartCard>
          <ChartCard
            title="Success rate"
            info={`Share of attempts that ended paid, per ${per}. Gaps mean no attempts.`}
            empty={data.attempts.every((n) => n === 0) && "No payment attempts in this selection."}
            table={{ head: [data.unit === "month" ? "Month" : data.unit === "week" ? "Week of" : "Day", "Attempts", "Paid", "Success rate"], rows: labels.map((l, i) => [l, count(data.attempts[i]), count(data.outcomes[0][i]), data.success[i] === null ? "-" : pct(data.success[i]!)]) }}
          >
            <Line labels={labels} values={data.success} fmt={pct} maxValue={100} ariaLabel={`Payment success rate per ${per}`} />
          </ChartCard>
          <ChartCard
            title="Why payments fail"
            info="Failed payments by the reason the gateway gave. Top 7, the rest as Other reasons."
            empty={data.reasonItems.length === 0 && "No failed payments in this selection."}
            table={{ head: ["Reason", "Failed"], rows: data.reasonItems.map((r) => [r.label, count(r.values[0])]) }}
          >
            <Bars items={data.reasonItems} series={[{ key: "n", label: "Failed", color: BLUE }]} fmt={count} ariaLabel="Failed payments by reason" />
          </ChartCard>
          <ChartCard
            title="How people pay"
            info="Paid orders by payment method: how many, and how much before GST."
            empty={noPaid}
            table={{ head: ["Method", "Payments", "Amount"], rows: data.methodList.map(([m, v]) => [m, count(v[0]), money(v[1])]) }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-2 text-[11px] font-medium text-muted-foreground">By number</p>
                <Bars items={data.methodList.map(([m, v]) => ({ label: m, values: [v[0]] }))} series={[{ key: "n", label: "Payments", color: BLUE }]} fmt={count} ariaLabel="Payments by method, by number" />
              </div>
              <div>
                <p className="mb-2 text-[11px] font-medium text-muted-foreground">By amount</p>
                <Bars items={data.methodList.map(([m, v]) => ({ label: m, values: [v[1]] }))} series={[{ key: "a", label: "Amount", color: BLUE }]} fmt={money} ariaLabel="Payments by method, by amount" />
              </div>
            </div>
          </ChartCard>
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-semibold">Customers and timing</h2>
        <div className={groupCls}>
          <ChartCard
            title="Paying customers"
            info={`People who paid per ${per}. First-time means their first payment ever was in that ${per}.`}
            legend={custSeries}
            empty={noPaid}
            table={timeTable(custSeries, [data.firstTime, data.returning], count)}
          >
            <Columns grid={{ labels, series: custSeries, values: [data.firstTime, data.returning] }} fmt={count} ariaLabel={`Paying customers per ${per}, first-time and returning`} />
          </ChartCard>
          <ChartCard
            title="Average order value"
            info={`Average paid order before GST, per ${per}. Gaps mean no payments.`}
            empty={noPaid}
            table={{ head: [data.unit === "month" ? "Month" : data.unit === "week" ? "Week of" : "Day", "Average order"], rows: labels.map((l, i) => [l, data.aov[i] === null ? "-" : money(data.aov[i]!)]) }}
          >
            <Line labels={labels} values={data.aov} fmt={money} ariaLabel={`Average order value per ${per}`} />
          </ChartCard>
          <ChartCard
            title="When people pay"
            info="Paid orders by day of the week and time of day, in your time zone."
            empty={noPaid}
            className="lg:col-span-2"
            table={{ head: ["Day", ...SLOTS], rows: DAYS.map((d, r) => [d, ...data.heat[r].map(count)]) }}
          >
            <Heat cells={data.heat} ariaLabel="Paid orders by day of week and time of day" />
          </ChartCard>
        </div>
      </div>
    </div>
  );
}
