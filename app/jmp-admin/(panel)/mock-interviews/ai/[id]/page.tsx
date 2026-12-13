import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/current-user";
import { InterviewDetail } from "@/components/admin/mock-interviews/interview-detail";
import { loadAdminSession } from "@/lib/mock-interviews/admin-data";

// Admin → Mock interviews → AI interview sessions → one interview: its words,
// cost, report, conversation and event log. Opening a finished one is noted in
// its event log, because it shows what the candidate said.
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminInterviewPage({ params }: { params: Promise<{ id: string }> }) {
  const adminId = await requireAdmin();
  const { id } = await params;
  const detail = UUID.test(id) ? await loadAdminSession(adminId, id) : null;
  if (!detail) notFound();
  return <InterviewDetail detail={detail} />;
}
