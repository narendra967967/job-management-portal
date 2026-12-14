import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AtsReportView } from "@/components/ats/ats-report-view";
import { ATS_REPORTS_ON } from "@/lib/ats-reports/model";
import { sampleReport } from "@/lib/ats-reports/sample";

export const metadata: Metadata = { title: "ATS report" };

export default async function AtsReportPage({ params }: { params: Promise<{ id: string }> }) {
  const report = ATS_REPORTS_ON ? sampleReport((await params).id) : null;
  if (!report) notFound();
  return <AtsReportView report={report} />;
}
