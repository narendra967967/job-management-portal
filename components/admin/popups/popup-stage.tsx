"use client";

// A screen of a real size, scaled down to fit where it's put: the editor's
// preview and the small pictures of each ready-made design.

import { useEffect, useRef, useState } from "react";
import { PopupView } from "@/components/popups/popup-view";
import { forPhone, type PopupContent, type PopupDesign } from "@/lib/popups/model";
import type { PieceData } from "@/lib/popups/pieces";
import type { PopupRules } from "@/lib/popups/rules";
import { cn } from "@/lib/utils";

/** The editor's own header, buttons and spacing above and below the screen, in px. */
const AROUND = 340;

export type Device = "computer" | "phone";
const SCREEN: Record<Device, { w: number; h: number }> = { computer: { w: 1280, h: 760 }, phone: { w: 375, h: 700 } };

const SAMPLE_DATA: PieceData = { firstName: "Priya", planName: "Pro", code: "NEWYEAR20", endsAt: "2026-12-31T18:29:00.000Z" };
/** Links in a preview don't take the admin away from their work. */
const stay = (e: Event) => e.preventDefault();

/** A plain page behind the popup, enough to judge it against. */
function FakePage({ device }: { device: Device }) {
  const phone = device === "phone";
  const bar = (w: string, h: number, extra = "") => <div className={cn("rounded-md bg-slate-200", extra)} style={{ width: w, height: h }} />;
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden bg-slate-50">
      <div className="flex items-center justify-between border-b bg-white px-6" style={{ height: 64 }}>
        <div className="flex items-center gap-3">
          <div className="size-8 rounded-full bg-indigo-200" />
          {bar("90px", 14)}
        </div>
        {phone ? bar("28px", 20) : <div className="flex gap-6">{["60px", "80px", "54px", "110px"].map((w) => <div key={w} className="h-3.5 rounded-md bg-slate-200" style={{ width: w }} />)}</div>}
      </div>
      <div className={cn("mx-auto space-y-5", phone ? "p-5" : "max-w-4xl px-6 py-14")}>
        {bar(phone ? "85%" : "60%", phone ? 26 : 40, "!bg-slate-300")}
        {bar("95%", 14)}
        {bar("70%", 14)}
        <div className={cn("grid gap-5 pt-4", phone ? "grid-cols-1" : "grid-cols-3")}>
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-3 rounded-2xl border bg-white p-5">
              <div className="h-24 rounded-xl bg-slate-100" />
              {bar("80%", 14)}
              {bar("55%", 12)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PopupStage({
  design,
  content,
  data = SAMPLE_DATA,
  closing,
  device,
  maxHeight,
  play,
  open = true,
  onClose,
}: {
  design: PopupDesign;
  content: PopupContent;
  data?: PieceData;
  closing?: PopupRules["close"];
  device: Device;
  /** The tallest it may get, in px. */
  maxHeight?: number;
  play?: number;
  open?: boolean;
  onClose?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setRoom(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setRoom(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Short windows get a smaller screen, so what's under it stays in view.
  const [tallest, setTallest] = useState(Infinity);
  useEffect(() => {
    const set = () => setTallest(Math.max(300, window.innerHeight - AROUND));
    set();
    window.addEventListener("resize", set);
    return () => window.removeEventListener("resize", set);
  }, []);
  const { w, h } = SCREEN[device];
  const scale = Math.min(1, room / w, maxHeight ? Math.min(maxHeight, tallest) / h : 1);

  return (
    <div ref={ref} className="flex w-full justify-center">
      {room > 0 && (
        <div className={cn("relative overflow-hidden border bg-white", device === "phone" ? "rounded-[1.6rem] border-4 border-slate-800" : "rounded-xl")} style={{ width: w * scale + (device === "phone" ? 8 : 2), height: h * scale + (device === "phone" ? 8 : 2) }}>
          <div className="absolute top-0 left-0 origin-top-left" style={{ width: w, height: h, transform: `scale(${scale})` }}>
            <FakePage device={device} />
            {open && <PopupView design={device === "phone" ? forPhone(design) : design} content={content} data={data} closing={closing} play={play} onClose={onClose} onLink={stay} preview touch={device === "phone"} />}
          </div>
        </div>
      )}
    </div>
  );
}
