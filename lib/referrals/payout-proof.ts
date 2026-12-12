import "server-only";

// Transfer proof for a payout: a screenshot or photo of the bank or UPI
// payment, up to 1 MB. Optional, and for admins only, since it can show our own
// account details. Served by /api/admin/payout-proof/[payoutId].

import { imageType } from "@/lib/image-type";
import { PROOF_MAX_BYTES, PROOF_MAX_LABEL } from "@/lib/referrals/model";

export async function readProof(file: unknown): Promise<{ ok: true; contentType: string; data: Buffer } | { ok: false; error: string }> {
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose an image." };
  if (file.size > PROOF_MAX_BYTES) return { ok: false, error: `The proof has to be ${PROOF_MAX_LABEL} or smaller.` };
  const data = Buffer.from(await file.arrayBuffer());
  const contentType = imageType(data);
  if (!contentType) return { ok: false, error: "The proof has to be a JPG, PNG or WebP image." };
  return { ok: true, contentType, data };
}
