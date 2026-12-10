import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Toaster } from "@/components/ui/toast";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { SAMPLE_REFERRALS_ON } from "@/lib/referrals/sample";

// The partner area (docs/referrals/spec.md F21–F26): never indexed. Build step
// 1 runs on sample data, so the whole area is hidden in production for now.
export const metadata: Metadata = { title: { default: "Partner dashboard", template: "%s · Partners" }, robots: { index: false, follow: false } };

export default function InfluencerLayout({ children }: { children: React.ReactNode }) {
  if (!SAMPLE_REFERRALS_ON) notFound();
  return (
    <div className="relative min-h-dvh">
      <GlassBackdrop />
      <div className="relative px-4 py-6 sm:px-6 sm:py-10">{children}</div>
      <Toaster />
    </div>
  );
}
