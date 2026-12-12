"use client";

// Charts of referral sales, drawn from exactly the sales passed in (what the
// filters select): the Analytics page, and one partner's page.

import { useMemo } from "react";
import { AQUA, BLUE, Bars, ChartCard, Columns, ORANGE, bucketKey, buckets, count, money, type Series } from "@/components/admin/ui/chart-blocks";
import { TARGETS, TARGET_LABELS, type Partner, type Sale } from "@/lib/referrals/model";

/** `partners` left out: one partner's page, where "By partner" would be a single bar. */
export function ReferralCharts({ sales, partners, from, to, emptyText = "No referral sales in this selection." }: { sales: Sale[]; partners?: Partner[]; from: string; to: string; emptyText?: string }) {
  const d = useMemo(() => {
    const { unit, keys, labels } = buckets(from, to);
    const at = new Map(keys.map((k, i) => [k, i]));
    const revenue = keys.map(() => 0);
    const commission = keys.map(() => 0);
    for (const s of sales) {
      const i = at.get(bucketKey(new Date(s.at), unit));
      if (i === undefined) continue;
      revenue[i] += s.paidPaise;
      commission[i] += s.commissionPaise;
    }
    const byPartner = (partners ?? [])
      .map((p) => ({ label: p.name, values: [sales.filter((s) => s.partnerId === p.id).reduce((n, s) => n + s.paidPaise, 0), sales.filter((s) => s.partnerId === p.id).reduce((n, s) => n + s.commissionPaise, 0)] }))
      .filter((r) => r.values[0] > 0)
      .sort((a, b) => b.values[0] - a.values[0]);
    const byTarget = TARGETS.map((t) => ({ label: TARGET_LABELS[t], values: [sales.filter((s) => s.target === t).reduce((n, s) => n + s.paidPaise, 0)] }));
    const codes = [...new Set(sales.map((s) => s.code))];
    let byCode = codes.map((c) => ({ label: c, values: [sales.filter((s) => s.code === c).length] })).sort((a, b) => b.values[0] - a.values[0]);
    if (byCode.length > 8) byCode = [...byCode.slice(0, 7), { label: "Other codes", values: [byCode.slice(7).reduce((n, r) => n + r.values[0], 0)] }];
    return { unit, labels, revenue, commission, byPartner, byTarget, byCode };
  }, [sales, partners, from, to]);
  const per = d.unit;
  const empty = sales.length === 0 && emptyText;
  // The two parts stack up to what buyers paid: commission comes out of it, not on top of it.
  const moneySeries: Series[] = [
    { key: "rest", label: "Left after commission", color: BLUE },
    { key: "com", label: "Commission", color: ORANGE },
  ];
  return (
    <div className="space-y-3 pt-2">
      <h2 className="text-base font-semibold">Charts</h2>
      <ChartCard
        title="Revenue and commission over time"
        info={`The whole bar is what buyers paid with referral codes per ${per}, GST included.`}
        legend={moneySeries}
        empty={empty}
        table={{ head: [per === "month" ? "Month" : per === "week" ? "Week of" : "Day", "Brought in", "Commission"], rows: d.labels.map((l, i) => [l, money(d.revenue[i]), money(d.commission[i])]) }}
      >
        <Columns grid={{ labels: d.labels, series: moneySeries, values: [d.revenue.map((v, i) => v - d.commission[i]), d.commission] }} fmt={money} ariaLabel={`Revenue and commission per ${per}`} />
      </ChartCard>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
        {partners && <ChartCard title="By partner" legend={moneySeries} empty={empty} table={{ head: ["Partner", "Brought in", "Commission"], rows: d.byPartner.map((r) => [r.label, money(r.values[0]), money(r.values[1])]) }}>
          <Bars items={d.byPartner.map((r) => ({ label: r.label, values: [r.values[0] - r.values[1], r.values[1]] }))} series={moneySeries} fmt={money} ariaLabel="Revenue and commission by partner" />
        </ChartCard>}
        <ChartCard title="Revenue by what was bought" empty={empty} table={{ head: ["Bought", "Brought in"], rows: d.byTarget.map((r) => [r.label, money(r.values[0])]) }}>
          <Bars items={d.byTarget} series={[{ key: "v", label: "Brought in", color: AQUA }]} fmt={money} ariaLabel="Revenue by what was bought" />
        </ChartCard>
        <ChartCard title="Sales by code" empty={empty} table={{ head: ["Code", "Sales"], rows: d.byCode.map((r) => [r.label, count(r.values[0])]) }}>
          <Bars items={d.byCode} series={[{ key: "n", label: "Sales", color: BLUE }]} fmt={count} ariaLabel="Sales by code" />
        </ChartCard>
      </div>
    </div>
  );
}
