import { Suspense } from "react";
import { requireAdmin } from "@/lib/current-user";
import { AiInterviewsClient } from "@/components/admin/mock-interviews/ai-interviews-client";
import { loadAdminSessions, loadVoiceUse } from "@/lib/mock-interviews/admin-data";

// Admin → Mock interviews → AI interview sessions: scores, words, cost and
// profit, and giving an interview back (spec D13, D55).
export const dynamic = "force-dynamic";

export default async function AdminAiInterviewsPage() {
  await requireAdmin();
  const [{ rows, capped }, voiceUse] = await Promise.all([loadAdminSessions(), loadVoiceUse()]);
  // Suspense: the list reads its filters from the link.
  return (
    <Suspense>
      <AiInterviewsClient rows={rows} capped={capped} voiceUse={voiceUse} />
    </Suspense>
  );
}
