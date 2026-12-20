import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HistoryComingSoon } from "@/components/mock-interviews/coming-soon";
import { ReportView } from "@/components/mock-interviews/report-view";
import { ArchivedReport } from "@/components/interview-archive/archived-report";
import { ARCHIVE_PREVIEW, SAMPLE_ARCHIVED_REPORT, SAMPLE_ARCHIVES } from "@/lib/interview-archive/sample";
import { FreshOnShow, renderedAt } from "@/components/mock-interviews/fresh-on-show-server";
import { getCurrentUserId } from "@/lib/current-user";
import { candidateAiOpen } from "@/lib/mock-interviews/config";
import { getReport } from "@/lib/mock-interviews/data";

export const metadata: Metadata = { title: "Interview report" };
export const dynamic = "force-dynamic";

export default async function InterviewReportPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await candidateAiOpen())) return <HistoryComingSoon />;
  const { id } = await params;
  if (ARCHIVE_PREVIEW && id === SAMPLE_ARCHIVED_REPORT) {
    return <ArchivedReport archiveName={SAMPLE_ARCHIVES[0].name} count={SAMPLE_ARCHIVES[0].interviews.length} />;
  }
  const report = await getReport(await getCurrentUserId(), id);
  if (!report) notFound();
  return (
    <>
      {/* While the report is being written, the page picks it up on its own. */}
      <FreshOnShow renderedAt={renderedAt()} live={report.interview.status === "awaiting_report"} />
      <ReportView report={report} />
    </>
  );
}
