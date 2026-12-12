import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TalkPreview } from "@/components/mock-interviews/talk/talk-preview";

export const metadata: Metadata = { title: "Conversation mode (sample)" };

// Conversation mode's screens on sample data (conversation-mode-plan.md phase
// 1). Development only: preprod and production answer "not found".
export default function TalkPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <TalkPreview />;
}
