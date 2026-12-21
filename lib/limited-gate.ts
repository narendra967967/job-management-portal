import "server-only";

import { redirect } from "next/navigation";
import { accessState, getSessionUser } from "@/lib/current-user";

/**
 * For the layout of each section an expired plan locks (everything outside
 * LIMITED_MODE_PATHS). The dashboard layout checks this too, but only on a full
 * page load: a click inside the app renders just the new page, so each locked
 * section checks again here. scripts/security/limited-mode-checks.mts makes sure
 * no section is left out.
 */
export async function lockInLimitedMode(): Promise<void> {
  const u = await getSessionUser();
  if (u && accessState(u) === "expired") redirect("/upgrade");
}
