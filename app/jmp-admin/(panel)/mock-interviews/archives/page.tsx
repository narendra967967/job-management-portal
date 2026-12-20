import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/current-user";
import { ArchivesClient } from "@/components/admin/interview-archive/archives-client";
import { ARCHIVE_PREVIEW, SAMPLE_ADMIN_ARCHIVES, SAMPLE_TICKETS } from "@/lib/interview-archive/sample";

// Mock interviews → Interview archives (docs/interview-archive/spec.md). Step 1:
// sample data, so it exists only on a developer's machine.
export const dynamic = "force-dynamic";

export default async function AdminInterviewArchivesPage() {
  await requireAdmin();
  if (!ARCHIVE_PREVIEW) notFound();
  return (
    <Suspense>
      <ArchivesClient initial={SAMPLE_ADMIN_ARCHIVES} tickets={SAMPLE_TICKETS} adminName="Jobtiva Admin" />
    </Suspense>
  );
}
