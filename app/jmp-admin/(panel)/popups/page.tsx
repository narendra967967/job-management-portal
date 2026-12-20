import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/current-user";
import { PopupsList } from "@/components/admin/popups/popups-list";
import { listPopups } from "@/lib/popups/data";
import { POPUPS_PREVIEW } from "@/lib/popups/preview";

// Engagement → Popups (docs/popups/plan.md).
export const dynamic = "force-dynamic";

export default async function AdminPopupsPage() {
  await requireAdmin();
  if (!POPUPS_PREVIEW) notFound();
  const { rows, allOff, perVisit } = await listPopups();
  return (
    <Suspense>
      <PopupsList popups={rows} allOff={allOff} perVisit={perVisit} />
    </Suspense>
  );
}
