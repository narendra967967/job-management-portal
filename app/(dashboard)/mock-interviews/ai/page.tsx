import type { Metadata } from "next";
import { AiComingSoon } from "@/components/mock-interviews/coming-soon";
import { AiHome } from "@/components/mock-interviews/ai-home";
import { FreshOnShow, renderedAt } from "@/components/mock-interviews/fresh-on-show-server";
import { getCurrentUserId } from "@/lib/current-user";
import { aiInterviewsOpen, getModuleSettings } from "@/lib/mock-interviews/config";
import { getAllowance, getReadiness, listBookings } from "@/lib/mock-interviews/data";
import { getPricingPlans } from "@/lib/pricing";
import { listMyCredits, listPackagesOnSale } from "@/lib/mock-interviews/packages-data";

export const metadata: Metadata = { title: "AI mock interviews" };
export const dynamic = "force-dynamic";

export default async function AiMockInterviewsPage({ searchParams }: { searchParams: Promise<{ booked?: string }> }) {
  const settings = await getModuleSettings();
  if (!aiInterviewsOpen(settings)) return <AiComingSoon />;
  const userId = await getCurrentUserId();
  const [allowance, bookings, readiness, sp, plans, credits, onSale] = await Promise.all([
    getAllowance(userId),
    listBookings(userId), // without the ones they archived
    getReadiness(userId),
    searchParams,
    getPricingPlans(),
    listMyCredits(userId),
    listPackagesOnSale(),
  ]);
  // Only say paid plans include interviews when one on the pricing page does.
  const plansInclude = plans.some((p) => !p.isFree && (p.aiInterviewsIncluded > 0 || p.aiInterviewsIncludedYearly > 0));
  return (
    <>
      {/* Back / returning to the tab / an interview just left: read the page again (D13f). */}
      <FreshOnShow
        renderedAt={renderedAt()}
        // Running, or finished with its report still being written.
        live={bookings.some((b) => b.status === "in_progress" || (b.status === "completed" && !b.reportId))}
      />
      <AiHome
        allowance={allowance}
        bookings={bookings}
        pricing={settings.pricing}
        durations={settings.durations}
        bookedId={sp.booked}
        readiness={readiness}
        plansInclude={plansInclude}
        // AI interview packages: the credits box and Buy packages show while one is on sale or the user has credits.
        credits={onSale.length > 0 || credits.length > 0 ? credits : undefined}
      />
    </>
  );
}
