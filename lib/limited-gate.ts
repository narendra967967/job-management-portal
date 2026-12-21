import "server-only";

import { redirect } from "next/navigation";
import { accessState, getSessionUser } from "@/lib/current-user";

// The dashboard layout checks these only on a full page load: a click inside the
// app renders just the new page, so each section's own layout checks again.
// scripts/security/limited-mode-checks.mts makes sure no section is left out.

/** For each section an expired plan locks (everything outside LIMITED_MODE_PATHS). A deactivated account is turned away too. */
export async function lockInLimitedMode(): Promise<void> {
  const u = await getSessionUser();
  const state = u && accessState(u);
  if (state === "deactivated") redirect("/deactivated");
  if (state === "expired") redirect("/upgrade");
}

/** For each section that stays open when a plan has ended: only a deactivated account is turned away (pentest M1). */
export async function lockIfDeactivated(): Promise<void> {
  const u = await getSessionUser();
  if (u && accessState(u) === "deactivated") redirect("/deactivated");
}
