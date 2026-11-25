"use client";

import { useEffect, useState } from "react";

/**
 * Seconds left, ticking down each second (a paused interview's time to resume,
 * D13f). The first render uses the server's figure, so the server's HTML and
 * the browser's match. With `deadline` (the moment it runs out), it counts to
 * that moment: a page the browser shows again from its history (Back) then
 * still shows the real time left, instead of starting over from the figure it
 * was first given. `end` is when it reaches zero, known once it's running.
 */
export function useCountdown(seconds: number, deadline?: string): { left: number; end: number | null } {
  const [left, setLeft] = useState(seconds);
  const [end, setEnd] = useState<number | null>(null);
  useEffect(() => {
    const at = deadline ? Date.parse(deadline) : NaN;
    const until = Number.isFinite(at) ? at : Date.now() + seconds * 1000;
    const tick = () => {
      setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
      setEnd(until);
    };
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [seconds, deadline]);
  return { left, end };
}
