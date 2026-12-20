import type { Metadata } from "next";
import { HistoryComingSoon } from "@/components/mock-interviews/coming-soon";
import { HistoryTable } from "@/components/mock-interviews/history-table";
import { FreshOnShow, renderedAt } from "@/components/mock-interviews/fresh-on-show-server";
import { getCurrentUserId } from "@/lib/current-user";
import { candidateAiOpen } from "@/lib/mock-interviews/config";
import { listInterviews } from "@/lib/mock-interviews/data";
import { archivedTotal } from "@/lib/interview-archive/data";

export const metadata: Metadata = { title: "Interview history" };
export const dynamic = "force-dynamic";

export default async function InterviewHistoryPage() {
  if (!(await candidateAiOpen())) return <HistoryComingSoon />;
  const userId = await getCurrentUserId();
  const [interviews, archived] = await Promise.all([listInterviews(userId), archivedTotal(userId)]);
  return (
    <>
      {/* Back / returning to the tab / a report still being written: read the page again. */}
      <FreshOnShow renderedAt={renderedAt()} live={interviews.some((i) => i.status === "awaiting_report" || i.status === "in_progress")} />
      <HistoryTable interviews={interviews} archived={archived} />
    </>
  );
}
