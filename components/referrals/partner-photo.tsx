"use client";

// A partner's photo, or their initials. Shared by the admin pages and the
// partner's own dashboard.

import { cn } from "@/lib/utils";

const initials = (name: string) => {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "") + (w.length > 1 ? w[w.length - 1][0] : "")).toUpperCase();
};

export function PartnerAvatar({ name, photo, className }: { name: string; photo: string | null; className?: string }) {
  return (
    <span className={cn("inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent text-xs font-semibold text-primary select-none", className)}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed-in only, already small
        <img src={photo} alt="" className="size-full object-cover" />
      ) : (
        <span aria-hidden>{initials(name)}</span>
      )}
    </span>
  );
}

/** The large avatar at the top of a profile. */
export const PROFILE_AVATAR = "size-24 text-3xl ring-4 ring-card sm:size-28";

const SIDE = 400;

/**
 * Crop the middle square and shrink it to 400 × 400 before it's uploaded.
 * Redrawing also drops what phones hide in photos, like where it was taken.
 */
export async function shrinkPhoto(file: File): Promise<File | null> {
  try {
    const img = await createImageBitmap(file, { imageOrientation: "from-image" });
    const side = Math.min(img.width, img.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIDE;
    const ctx = canvas.getContext("2d");
    if (!ctx || !side) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, SIDE, SIDE);
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, SIDE, SIDE);
    img.close();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.86));
    return blob && new File([blob], "photo.jpg", { type: "image/jpeg" });
  } catch {
    return null;
  }
}
