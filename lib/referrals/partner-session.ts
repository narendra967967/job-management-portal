import "server-only";

// The signed-in referral partner, if any (docs/referrals/spec.md F22).

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authPartner } from "@/lib/auth-partner";
import { getReferralConfig } from "@/lib/referrals/data";

/** Signed in and sign-in still open (Settings → Referrals can close it, R5). */
export async function getPartnerId(): Promise<string | null> {
  if (!(await getReferralConfig()).signInEnabled) return null;
  const s = await authPartner.api.getSession({ headers: await headers() }).catch(() => null);
  return s?.user?.id ?? null;
}

/** For partner pages: the partner's id, or off to the sign-in. */
export async function requirePartner(): Promise<string> {
  const id = await getPartnerId();
  if (!id) redirect("/influencer");
  return id;
}
