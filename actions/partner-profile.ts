"use server";

// A signed-in partner changes their own photo (docs/referrals/spec.md F2). Who
// it's for always comes from their session, never from the browser.

import { revalidatePath } from "next/cache";
import { getPartnerId } from "@/lib/referrals/partner-session";
import { removePartnerPhoto, savePartnerPhoto } from "@/lib/referrals/photo";

type Result = { ok: true } | { ok: false; error: string };
const SIGNED_OUT = { ok: false, error: "Sign in again to change your photo." } as const;

export async function saveMyPhotoAction(form: FormData): Promise<Result> {
  const id = await getPartnerId();
  if (!id) return SIGNED_OUT;
  const r = await savePartnerPhoto(id, form.get("photo"));
  if (r.ok) revalidatePath("/influencer/dashboard");
  return r;
}

export async function removeMyPhotoAction(): Promise<Result> {
  const id = await getPartnerId();
  if (!id) return SIGNED_OUT;
  await removePartnerPhoto(id);
  revalidatePath("/influencer/dashboard");
  return { ok: true };
}
