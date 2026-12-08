import type { Metadata } from "next";
import { AiComingSoon } from "@/components/mock-interviews/coming-soon";
import { PackagesShop } from "@/components/mock-interviews/packages-shop";
import { getCurrentUserId } from "@/lib/current-user";
import { aiInterviewsOpen, getModuleSettings } from "@/lib/mock-interviews/config";
import { listMyCredits, listPackagesOnSale } from "@/lib/mock-interviews/packages-data";
import { packagePrices } from "@/lib/mock-interviews/packages-model";

// Mock interviews → AI interview packages (docs/interview-packs/spec.md P6, P6a,
// P15–P18): buy AI mock interviews in bulk, inside the signed-in app only. The
// public page's Buy buttons land here (through login when signed out).
export const metadata: Metadata = { title: "AI interview packages" };
export const dynamic = "force-dynamic";

export default async function AiInterviewPackagesPage({ searchParams }: { searchParams: Promise<{ package?: string }> }) {
  const [settings, sp, userId] = await Promise.all([getModuleSettings(), searchParams, getCurrentUserId()]);
  // Packages are on sale only while AI interviews are Open (P6).
  if (!aiInterviewsOpen(settings)) return <AiComingSoon />;
  const [onSale, credits] = await Promise.all([listPackagesOnSale(), listMyCredits(userId)]);
  const packages = onSale.map((p) => {
    const prices = packagePrices(p.items, settings.pricing, p.discountPercent);
    return { id: p.id, name: p.name, description: p.description, popular: p.popular, items: p.items, validityDays: p.validityDays, actual: prices.actual, price: prices.package };
  });
  return <PackagesShop packages={packages} credits={credits} openId={sp.package} />;
}
