import type { Metadata } from "next";
import { ExpertComingSoon } from "@/components/mock-interviews/coming-soon";

export const metadata: Metadata = { title: "Expert interviews" };

// Expert interviews (with a real interviewer) arrive in Release 2
// (docs/interview-prep/roadmap.md). Code and data call them "human".
export default function ExpertInterviewsPage() {
  return <ExpertComingSoon />;
}
