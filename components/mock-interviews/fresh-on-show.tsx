"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Keeps the AI interview pages current (D13f). Mounted by the AI mock
 * interviews page and the prep page.
 *
 * - Back / Forward shows the copy of the page the browser already had, so a
 *   copy more than a few seconds old is read again from the server.
 * - Coming back to the tab reads it again too.
 * - While an interview is running (or was a moment ago: the pause sent on
 *   leaving can reach the server just after this page was read), or a report
 *   is still being written, it reads it again shortly and then regularly,
 *   until that's settled.
 */
export function FreshOnShow({ renderedAt, live }: { renderedAt: number; live: boolean }) {
  const router = useRouter();
  const refreshed = useRef(false);

  useEffect(() => {
    // Once per showing: a clock set wrong mustn't make it refresh forever.
    if (refreshed.current) return;
    if (Math.abs(Date.now() - renderedAt) > 3000) {
      refreshed.current = true;
      router.refresh();
    }
  }, [renderedAt, router]);

  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("pageshow", onShow);
    };
  }, [router]);

  useEffect(() => {
    if (!live) return;
    // Every 10 s for the first 3 minutes (a report usually takes a minute or
    // two), then once a minute, so one that's stuck doesn't keep the page busy.
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const next = (ms: number) => {
      timer = setTimeout(() => {
        router.refresh();
        next(Date.now() - started < 180_000 ? 10_000 : 60_000);
      }, ms);
    };
    next(1500);
    return () => clearTimeout(timer);
  }, [live, router]);

  return null;
}
