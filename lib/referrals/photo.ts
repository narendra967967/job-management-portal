import "server-only";

// A partner's profile photo: checked, stored and removed here, so the admin
// page and the partner's own page share one set of rules. The browser crops and
// shrinks it first (components/referrals/partner-photo.tsx).

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { imageType } from "@/lib/image-type";
import { referralPartnerPhotos, referralPartners } from "@/db/schema";

const MAX_BYTES = 300 * 1024;

export async function savePartnerPhoto(partnerId: string, file: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a photo." };
  if (file.size > MAX_BYTES) return { ok: false, error: "That photo is too large. Try another one." };
  const data = Buffer.from(await file.arrayBuffer());
  const contentType = imageType(data);
  if (!contentType) return { ok: false, error: "Use a JPG, PNG or WebP photo." };
  return db.transaction(async (tx) => {
    const now = new Date();
    const r = await tx
      .update(referralPartners)
      .set({ image: `/api/partner-photo/${partnerId}?v=${now.getTime()}` })
      .where(eq(referralPartners.id, partnerId))
      .returning({ id: referralPartners.id });
    if (!r.length) return { ok: false, error: "That partner no longer exists." } as const;
    const row = { contentType, data, updatedAt: now };
    await tx.insert(referralPartnerPhotos).values({ partnerId, ...row }).onConflictDoUpdate({ target: referralPartnerPhotos.partnerId, set: row });
    return { ok: true } as const;
  });
}

export async function removePartnerPhoto(partnerId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(referralPartnerPhotos).where(eq(referralPartnerPhotos.partnerId, partnerId));
    await tx.update(referralPartners).set({ image: null }).where(eq(referralPartners.id, partnerId));
  });
}

/**
 * The photo written into the page itself, for the private link: there's no
 * session there, so /api/partner-photo would refuse it.
 */
export async function partnerPhotoDataUrl(partnerId: string): Promise<string | null> {
  const [row] = await db.select().from(referralPartnerPhotos).where(eq(referralPartnerPhotos.partnerId, partnerId));
  return row ? `data:${row.contentType};base64,${row.data.toString("base64")}` : null;
}
