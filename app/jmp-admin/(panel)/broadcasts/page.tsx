// Admin → Broadcasts: messages sent to every user, in the app and by email.

import { Suspense } from "react";
import { requireAdmin } from "@/lib/current-user";
import { loadBroadcasts } from "@/lib/broadcasts-data";
import { BroadcastsList } from "@/components/admin/broadcasts/broadcasts-list";

export const dynamic = "force-dynamic";

export default async function BroadcastsPage() {
  await requireAdmin();
  const broadcasts = await loadBroadcasts();
  // Without Suspense, a script that arrives late makes React number the ids
  // differently from the server (hydration warning). Other pages do the same.
  return (
    <Suspense>
      <BroadcastsList broadcasts={broadcasts} />
    </Suspense>
  );
}
