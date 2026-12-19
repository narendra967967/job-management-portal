// How-to guides (user side). Server component: loads the ACTIVE topics, in menu
// order, from the DB (managed in the admin panel) and hands them to the client
// layout. Inactive topics, and guides to parts that aren't open yet, never leave
// the server.

import { memberGuides } from "@/lib/public-guides";
import { GuidesClient } from "@/components/guides/guides-client";

export const dynamic = "force-dynamic";

export default async function GuidesPage() {
  const topics = await memberGuides();
  return <GuidesClient topics={topics} />;
}
