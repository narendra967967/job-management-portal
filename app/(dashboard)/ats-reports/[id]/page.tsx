import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AtsReportView } from "@/components/ats/ats-report-view";
import { openAtsReport } from "@/lib/ats-reports/data";
import { getCurrentUserId } from "@/lib/current-user";

export const metadata: Metadata = { title: "ATS report" };
export const dynamic = "force-dynamic";

export default async function AtsReportPage({ params }: { params: Promise<{ id: string }> }) {
  const id = z.string().uuid().safeParse((await params).id);
  const report = id.success ? await openAtsReport(await getCurrentUserId(), id.data) : null;
  if (!report) notFound();
  return <AtsReportView report={report} />;
}
