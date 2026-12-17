// Mock interviews → Expert waitlist: who asked to hear when Expert interviews
// open, and the button that tells them. Admin-gated; the client loads the data.

import { requireAdmin } from "@/lib/current-user";
import { getModuleSettings } from "@/lib/mock-interviews/config";
import { ExpertWaitlistClient } from "@/components/admin/expert-waitlist/expert-waitlist-client";

export const dynamic = "force-dynamic";

export default async function AdminExpertWaitlistPage() {
  await requireAdmin();
  const { humanState } = await getModuleSettings();
  return <ExpertWaitlistClient open={humanState === "open"} />;
}
