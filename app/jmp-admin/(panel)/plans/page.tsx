// Plans & Pricing (Sales & Revenue). Server component: admin-gated, loads the real
// plans table, and hands it to the client grid. Mutations go through Server Actions.

import { requireAdmin } from "@/lib/current-user";
import { loadPlans } from "@/lib/admin/plans-data";
import { PlansClient } from "@/components/admin/plans/plans-client";
import { getAiRates } from "@/lib/ai-rates";
import { loadOffers } from "@/lib/mock-interviews/offers";

export default async function AdminPlansPage() {
  await requireAdmin();
  const [plans, rates, { offers }] = await Promise.all([loadPlans(), getAiRates(), loadOffers()]);
  // A plan's interviews can be any level and length, so count on the dearest.
  const interviewCostPaise = Math.max(0, ...offers.filter((o) => o.target === "ai_interviews").map((o) => o.costPaise));
  return <PlansClient initial={plans} costPerMTok={rates.costPerMTok} interviewCostPaise={interviewCostPaise} />;
}
