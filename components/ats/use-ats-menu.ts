"use client";

// The number beside "ATS Check and Report": ready reports nobody has opened.
// Asked when a page opens and after a check starts or is opened, and every few
// seconds only while a check is under way.

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

export const ATS_CHANGED = "jobtiva:ats-changed";

/** Call after starting, opening or deleting a report. */
export const atsChanged = () => window.dispatchEvent(new Event(ATS_CHANGED));

export interface AtsStatus {
  unseen: number;
  working: boolean;
  status: "running" | "ready" | "failed" | null;
}

export async function fetchAtsStatus(id?: string): Promise<AtsStatus | null> {
  try {
    const r = await fetch(`/api/ats-reports/status${id ? `?id=${id}` : ""}`, { cache: "no-store" });
    return r.ok ? ((await r.json()) as AtsStatus) : null;
  } catch {
    return null;
  }
}

export function useAtsUnseen(on: boolean): number {
  const pathname = usePathname();
  const [unseen, setUnseen] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      clearTimeout(timer);
      const s = await fetchAtsStatus();
      if (!live || !s) return;
      setUnseen(s.unseen);
      if (s.working) timer = setTimeout(ask, 6000);
    };
    void ask();
    window.addEventListener(ATS_CHANGED, ask);
    return () => {
      live = false;
      clearTimeout(timer);
      window.removeEventListener(ATS_CHANGED, ask);
    };
  }, [on, pathname]);
  return unseen;
}
