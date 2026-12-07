import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AiComingSoon } from "@/components/mock-interviews/coming-soon";
import { PackagesShop } from "@/components/mock-interviews/packages-shop";
import { aiInterviewsOpen, getModuleSettings } from "@/lib/mock-interviews/config";
import { packagePrices } from "@/lib/mock-interviews/packages-model";
import { SAMPLE_MY_CREDITS, SAMPLE_PACKAGES, SAMPLE_PACKAGE_LIST } from "@/lib/mock-interviews/packages-sample";

// Mock interviews → AI interview packages (docs/interview-packs/spec.md P6, P6a,
// P15–P18): buy AI mock interviews in bulk, inside the signed-in app only. The
// public page's Buy buttons land here (through login when signed out). Build
// step 1: real rates, sample packages and credits; buying isn't wired yet.
export const metadata: Metadata = { title: "AI interview packages" };
export const dynamic = "force-dynamic";

export default async function AiInterviewPackagesPage({ searchParams }: { searchParams: Promise<{ package?: string }> }) {
  if (!SAMPLE_PACKAGES) notFound();
  const [settings, sp] = await Promise.all([getModuleSettings(), searchParams]);
  // Packages are on sale only while AI interviews are Open (P6).
  if (!aiInterviewsOpen(settings)) return <AiComingSoon />;
  const packages = SAMPLE_PACKAGE_LIST.filter((p) => p.status === "active")
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((p) => {
      const prices = packagePrices(p.items, settings.pricing, p.discountPercent);
      return { id: p.id, name: p.name, description: p.description, popular: p.popular, items: p.items, validityDays: p.validityDays, actual: prices.actual, price: prices.package };
    });
  return <PackagesShop packages={packages} credits={SAMPLE_MY_CREDITS} openId={sp.package} />;
}
