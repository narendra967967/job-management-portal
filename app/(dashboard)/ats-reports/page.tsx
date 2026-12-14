import type { Metadata } from "next";
import { z } from "zod";
import { AtsReportsClient } from "@/components/ats/ats-reports-client";
import { atsReportJob, getAtsUsage, listAtsReports } from "@/lib/ats-reports/data";
import { ATS_REPORTS_TITLE } from "@/lib/ats-reports/model";
import { getCurrentUserId } from "@/lib/current-user";

export const metadata: Metadata = { title: ATS_REPORTS_TITLE };
export const dynamic = "force-dynamic";

/** ?again=<report> starts from that report's job; ?resume=<id> from that resume. */
export default async function AtsReportsPage({ searchParams }: { searchParams: Promise<{ again?: string; resume?: string }> }) {
  const userId = await getCurrentUserId();
  const q = await searchParams;
  const id = (v: unknown) => z.string().uuid().safeParse(v).data;
  const again = id(q.again);
  const [reports, usage, job] = await Promise.all([listAtsReports(userId), getAtsUsage(userId), again ? atsReportJob(userId, again) : null]);
  const start = job ? { kind: job.kind, role: job.role, company: job.company, jobText: job.jobText, leadId: job.leadId ?? undefined, resumeId: job.resumeId ?? undefined } : { resumeId: id(q.resume) };
  return <AtsReportsClient reports={reports} usage={usage} start={start} />;
}
