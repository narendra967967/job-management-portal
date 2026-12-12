"use client";

// Take a profile photo with the device's camera: live view, then keep it or
// retake. The browser asks for permission itself, and the camera is let go as
// soon as a photo is taken or the dialog closes. Only pages under /jmp-admin
// and /influencer may use the camera (Permissions-Policy in next.config.ts).

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Loader2, RefreshCw, SwitchCamera } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/admin/ui/dialog";
import { cn } from "@/lib/utils";

const PROBLEMS: Record<string, string> = {
  NotAllowedError: "The browser blocked the camera. Allow it for this site from the address bar, then try again.",
  NotFoundError: "No camera found on this device. Choose a photo instead.",
  NotReadableError: "Another app is using the camera. Close it, then try again.",
};

export function CameraDialog({ open, onClose, onPhoto }: { open: boolean; onClose: () => void; onPhoto: (f: File) => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Take a photo</DialogTitle>
        </DialogHeader>
        {open && <CameraBody onClose={onClose} onPhoto={onPhoto} />}
      </DialogContent>
    </Dialog>
  );
}

function CameraBody({ onClose, onPhoto }: { onClose: () => void; onPhoto: (f: File) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [several, setSeveral] = useState(false);
  const [problem, setProblem] = useState("");
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null);

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  const live = !shot;
  useEffect(() => {
    if (!live) return;
    let gone = false;
    setReady(false);
    setProblem("");
    void (async () => {
      try {
        // Missing on plain http and in some in-app browsers.
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("", "Unsupported");
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 1280 } } });
        if (gone) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) video.current.srcObject = s;
        const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
        if (!gone) setSeveral(cameras.length > 1);
      } catch (e) {
        if (!gone) setProblem(PROBLEMS[(e as DOMException).name] ?? "The camera couldn't be opened. Choose a photo instead.");
      }
    })();
    return () => {
      gone = true;
      stop();
    };
  }, [facing, attempt, live, stop]);

  useEffect(() => () => void (shot && URL.revokeObjectURL(shot.url)), [shot]);

  const take = () => {
    const v = video.current;
    if (!v?.videoWidth) return;
    // The middle square, as the round frame shows it.
    const side = Math.min(v.videoWidth, v.videoHeight);
    const c = document.createElement("canvas");
    c.width = c.height = side;
    c.getContext("2d")?.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, side, side);
    c.toBlob(
      (b) => {
        if (b) setShot({ file: new File([b], "camera.jpg", { type: "image/jpeg" }), url: URL.createObjectURL(b) });
        else setProblem("The photo didn't come through. Try again.");
      },
      "image/jpeg",
      0.92,
    );
  };

  return (
    <>
      {problem ? (
        <p role="alert" className="py-8 text-center text-sm text-muted-foreground">
          {problem}
        </p>
      ) : (
        <div className="relative mx-auto aspect-square w-full max-w-72 overflow-hidden rounded-full bg-muted">
          {shot ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview
            <img src={shot.url} alt="The photo you just took" className="size-full object-cover" />
          ) : (
            <>
              {/* The front camera shows as a mirror, the way people expect; the saved photo isn't flipped. */}
              <video ref={video} autoPlay playsInline muted onLoadedData={() => setReady(true)} aria-label="Camera view" className={cn("size-full object-cover", facing === "user" && "-scale-x-100")} />
              {!ready && <Loader2 className="absolute inset-0 m-auto size-6 animate-spin text-muted-foreground motion-reduce:animate-none" aria-label="Opening the camera" />}
            </>
          )}
        </div>
      )}
      {live && several && !problem && (
        <Button variant="ghost" className="mx-auto h-11 sm:h-9" onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))}>
          <SwitchCamera className="size-4" /> Switch camera
        </Button>
      )}
      <DialogFooter>
        {problem ? (
          <>
            <Button variant="outline" className="h-11 sm:h-9" onClick={onClose}>
              Close
            </Button>
            <Button className="h-11 sm:h-9" onClick={() => setAttempt((n) => n + 1)}>
              <RefreshCw className="size-4" /> Try again
            </Button>
          </>
        ) : shot ? (
          <>
            <Button variant="outline" className="h-11 sm:h-9" onClick={() => setShot(null)}>
              <RefreshCw className="size-4" /> Retake
            </Button>
            <Button className="h-11 sm:h-9" onClick={() => onPhoto(shot.file)}>
              Use this photo
            </Button>
          </>
        ) : (
          <Button className="h-11 w-full sm:h-9" disabled={!ready} onClick={take}>
            <Camera className="size-4" /> Take photo
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
