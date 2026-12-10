import type { Metadata } from "next";
import { Toaster } from "@/components/ui/toast";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";

// The partner area (docs/referrals/spec.md F21–F26): never indexed.
export const metadata: Metadata = { title: { default: "Partner dashboard", template: "%s · Partners" }, robots: { index: false, follow: false } };

export default function InfluencerLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-dvh">
      <GlassBackdrop />
      <div className="relative px-4 py-6 sm:px-6 sm:py-10">{children}</div>
      <Toaster />
    </div>
  );
}
