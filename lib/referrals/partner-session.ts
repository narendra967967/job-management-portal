import "server-only";

// The signed-in referral partner, if any (docs/referrals/spec.md F22).

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authPartner } from "@/lib/auth-partner";

export async function getPartnerId(): Promise<string | null> {
  const s = await authPartner.api.getSession({ headers: await headers() }).catch(() => null);
  return s?.user?.id ?? null;
}

/** For partner pages: the partner's id, or off to the sign-in. */
export async function requirePartner(): Promise<string> {
  const id = await getPartnerId();
  if (!id) redirect("/influencer");
  return id;
}
