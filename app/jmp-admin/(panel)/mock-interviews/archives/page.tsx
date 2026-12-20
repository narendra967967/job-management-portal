import { Suspense } from "react";
import { requireAdmin } from "@/lib/current-user";
import { ArchivesClient } from "@/components/admin/interview-archive/archives-client";
import { adminArchives } from "@/lib/interview-archive/admin-data";
import { ARCHIVE_STATES, parsePerson } from "@/lib/interview-archive/model";

// Mock interviews → Interview archives (docs/interview-archive/spec.md V11–V13,
// V16): the latest archives, or all of the user in the link.
export const dynamic = "force-dynamic";

export default async function AdminInterviewArchivesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const found = typeof sp.user === "string" ? parsePerson(sp.user) : null;
  const person = found && !("error" in found) ? found : null;
  const state = ARCHIVE_STATES.find((s) => s === sp.state) ?? null;
  return (
    <Suspense>
      <ArchivesClient initial={await adminArchives({ person, state })} />
    </Suspense>
  );
}
