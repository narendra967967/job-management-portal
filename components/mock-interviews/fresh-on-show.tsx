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
 *   leaving can reach the server just after this page was read), it reads it
 *   again shortly, then every 10 seconds, until it shows paused or ended.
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
    const soon = setTimeout(() => router.refresh(), 1500);
    const every = setInterval(() => router.refresh(), 10_000);
    return () => {
      clearTimeout(soon);
      clearInterval(every);
    };
  }, [live, router]);

  return null;
}
