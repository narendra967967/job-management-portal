"use client";

// The profile photo with its camera button, for the admin's partner page and
// the partner's own.

import { useRef, useState } from "react";
import { Camera, ImageUp, Loader2, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/admin/ui/dropdown-menu";
import { CameraDialog } from "@/components/referrals/camera-dialog";
import { PROFILE_AVATAR, PartnerAvatar, shrinkPhoto } from "@/components/referrals/partner-photo";
import type { Partner } from "@/lib/referrals/model";

/** The photo with its camera button: pick one, or change / remove the one there. */
export function PhotoButton({
  partner,
  onSave,
  onRemove,
  onProblem,
}: {
  partner: Pick<Partner, "name" | "photo">;
  onSave: (f: File) => Promise<void>;
  onRemove: () => Promise<void>;
  /** Shown as a toast; the admin and partner pages each have their own. */
  onProblem: (title: string, detail: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const pick = () => input.current?.click();
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    await work().catch(() => onProblem("Not saved", "Something went wrong. Try again."));
    setBusy(false);
  };
  const use = (file: File) =>
    run(async () => {
      const small = await shrinkPhoto(file);
      if (small) await onSave(small);
      else onProblem("Couldn't open that photo", "Use a JPG, PNG or WebP photo.");
    });
  const badge = "absolute -right-1 -bottom-1 flex size-11 items-center justify-center rounded-full border-4 border-background bg-primary bg-clip-padding text-primary-foreground hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-70";
  const icon = busy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Camera className="size-4" aria-hidden />;
  return (
    <div className="relative -mt-12 w-fit sm:-mt-14">
      <PartnerAvatar name={partner.name} photo={partner.photo} className={PROFILE_AVATAR} />
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        aria-label={`Photo of ${partner.name}`}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void use(file);
        }}
      />
      <DropdownMenu>
        <DropdownMenuTrigger disabled={busy} aria-label={partner.photo ? "Change or remove photo" : "Add a photo"} title={partner.photo ? "Change or remove photo" : "Add a photo"} className={badge}>
          {icon}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onClick={() => setCamera(true)}>
            <Camera /> Take a photo
          </DropdownMenuItem>
          <DropdownMenuItem onClick={pick}>
            <ImageUp /> Choose a photo
          </DropdownMenuItem>
          {partner.photo && (
            <DropdownMenuItem onClick={() => void run(onRemove)}>
              <Trash2 /> Remove photo
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <CameraDialog
        open={camera}
        onClose={() => setCamera(false)}
        onPhoto={(f) => {
          setCamera(false);
          void use(f);
        }}
      />
    </div>
  );
}
