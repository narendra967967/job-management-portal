import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AtsReportsClient } from "@/components/ats/ats-reports-client";
import { ATS_REPORTS_ON } from "@/lib/ats-reports/model";
import { SAMPLE_REPORTS } from "@/lib/ats-reports/sample";

export const metadata: Metadata = { title: "ATS reports" };

export default function AtsReportsPage() {
  if (!ATS_REPORTS_ON) notFound();
  return <AtsReportsClient initial={SAMPLE_REPORTS} />;
}
