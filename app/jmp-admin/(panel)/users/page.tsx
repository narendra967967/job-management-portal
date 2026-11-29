import { requireAdmin } from "@/lib/current-user";
import { cookies } from "next/headers";
import { listAdminUsers, listPlanOptions, signedInUserIds } from "@/lib/admin/users-data";
import { DEFAULT_TZ, TZ_COOKIE, isTimeZone } from "@/lib/admin/dashboard-model";

import { UsersClient } from "@/components/admin/users/users-client";

// Admin → Users. Loads real users + plans server-side (admin-gated) and hands
// them to the client grid; all mutations go through Server Actions.
const day = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; signedInFrom?: string; signedInTo?: string }>;
}) {
  const adminId = await requireAdmin();
  const sp = await searchParams;
  // ?q= opens the list already searched (e.g. "View user" from an order).
  const q = (sp.q ?? "").slice(0, 200);
  // ?signedInFrom=&signedInTo= (dashboard): everyone who signed in then, not just last sign-ins.
  const from = day(sp.signedInFrom);
  const to = day(sp.signedInTo);
  const tzCookie = (await cookies()).get(TZ_COOKIE)?.value;
  const tz = isTimeZone(tzCookie) ? tzCookie : DEFAULT_TZ;
  // Hide the logged-in admin from their own list — no self delete/deactivate.
  const [users, plans, signedIn] = await Promise.all([
    listAdminUsers(adminId),
    listPlanOptions(),
    from || to ? signedInUserIds(from, to, tz) : null,
  ]);
  return <UsersClient initialUsers={users} plans={plans} initialQuery={q} signedInIds={signedIn} />;
}
