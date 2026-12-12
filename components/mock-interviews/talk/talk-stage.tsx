"use client";

// The top half of a spoken interview: the interviewer's presence. It moves with
// the voice that's speaking, theirs or the candidate's, and always says in words
// what's happening. The conversation and the typing box sit below it.

import { useEffect, useRef, type ReactNode } from "react";
import { Ear, FastForward, Mic, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { drawOrb, newOrb, stepOrb, type Mood, type StageTheme } from "@/components/mock-interviews/talk/orb";
import { cn } from "@/lib/utils";

/** Light first (owner, December 12, 2026). Change this one word to "dark" to switch. */
const THEME: StageTheme = "light";

/** Why the mic is off. "edit": they're typing. "full": the answer is as long as it can be. */
export type PauseReason = "manual" | "edit" | "tab" | "blocked" | "no-mic" | "network" | "full";

export type TalkView =
  | { kind: "tap" }
  | { kind: "speaking" }
  /** quiet: nothing said for a while. held: they pressed Wait. */
  | { kind: "listening"; quiet?: boolean; held?: boolean }
  | { kind: "sending"; left: number; total: number }
  | { kind: "thinking" }
  | { kind: "paused"; reason: PauseReason }
  | { kind: "done" };

const PAUSED: Record<PauseReason, [string, string]> = {
  manual: ["Microphone off", "Take the time you need. The clock is still running."],
  edit: ["Typing your answer", "Press Send when it reads right, or turn the microphone back on."],
  tab: ["Microphone off", "You left this tab, so it stopped listening."],
  blocked: ["Your browser blocked the microphone", "Allow it for this site from the address bar, then turn it on. Or type your answer below."],
  "no-mic": ["No microphone found", "Check that it's connected and no other app is using it. Or type your answer below."],
  network: ["Can't turn speech into text right now", "Your browser needs the internet for it. What you've said so far is kept."],
  full: ["That's as long as an answer can be", "Send it now, or trim it first."],
};

function words(view: TalkView, willSend: boolean): [string, string] {
  switch (view.kind) {
    case "tap":
      return ["Ready when you are", "Your browser needs one tap before it can play sound."];
    case "speaking":
      return ["The interviewer is speaking", "Your microphone turns on when the question ends."];
    case "listening":
      if (view.quiet) return ["Take your time", "Nothing sends until you've said something."];
      if (view.held) return ["Take your time", "Nothing sends until you talk again or press Send."];
      return ["Listening to you", willSend ? "Pause when you're done and it sends by itself." : "Press Send when you're done."];
    case "sending":
      return [`Sending in ${view.left}…`, "Keep talking if you're not done."];
    case "thinking":
      return ["Thinking about your answer", "The next question is coming."];
    case "done":
      return ["That's the end of the interview", ""];
    case "paused":
      return PAUSED[view.reason];
  }
}

const MOOD: Record<TalkView["kind"], Mood> = {
  tap: "thinking",
  speaking: "speaking",
  listening: "listening",
  sending: "sending",
  thinking: "thinking",
  paused: "off",
  done: "thinking",
};

export function TalkStage({
  view,
  level,
  willSend,
  header,
  onBegin,
  onSkip,
  onMicOn,
  onWait,
}: {
  view: TalkView;
  /** How loud the voice is right now, 0 to 1. Read on every frame, so never through React state. */
  level: () => number;
  willSend: boolean;
  /** The role, time and End button, over the top of the stage. */
  header: ReactNode;
  onBegin: () => void;
  onSkip: () => void;
  onMicOn: () => void;
  onWait: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const now = useRef({ view, level });
  useEffect(() => {
    now.current = { view, level };
  });

  useEffect(() => {
    const el = canvas.current;
    const x = el?.getContext("2d");
    if (!el || !x) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const orb = newOrb(THEME, MOOD[now.current.view.kind]);
    let frame = 0;
    let last = performance.now();
    let w = 0;
    let h = 0;
    let top = 0;
    let bottom = 0;
    const size = () => {
      const r = Math.min(2, window.devicePixelRatio || 1);
      w = el.clientWidth;
      h = el.clientHeight;
      top = head.current?.offsetHeight ?? 0;
      bottom = foot.current?.offsetHeight ?? 0;
      el.width = Math.round(w * r);
      el.height = Math.round(h * r);
      x.setTransform(r, 0, 0, r, 0, 0);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(el);
    if (head.current) ro.observe(head.current);
    if (foot.current) ro.observe(foot.current);
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      const { view: v, level: read } = now.current;
      const ring = v.kind === "sending" ? (v.total - v.left + 1) / v.total : 0;
      // Less motion: the colors and the countdown still change, the shape holds still.
      if (still.matches) {
        stepOrb(orb, 0.3, THEME, MOOD[v.kind], 0.25, ring);
        orb.t = 1;
        drawOrb(x, w, h, top, bottom, orb, THEME);
        frame = window.setTimeout(() => tick(performance.now()), 250) as unknown as number;
        return;
      }
      const lv =
        v.kind === "speaking" || v.kind === "listening" || v.kind === "sending" || v.kind === "done"
          ? read()
          : v.kind === "thinking" || v.kind === "tap"
            ? 0.12 + 0.06 * Math.sin(t / 700)
            : 0;
      stepOrb(orb, dt, THEME, MOOD[v.kind], lv, ring);
      drawOrb(x, w, h, top, bottom, orb, THEME);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(frame);
    };
  }, []);

  const [title, text] = words(view, willSend);
  const dark = (THEME as StageTheme) === "dark";
  const quiet = dark ? "text-indigo-100/75" : "text-muted-foreground";
  return (
    // Reaches up over the page's own padding, so messages never show above it.
    <div className="sticky -top-4 z-20 -mx-1 rounded-b-2xl bg-white/30 pt-4 backdrop-blur-md md:-top-6 md:pt-6">
      <section
        aria-label="Interviewer"
        className={cn(
          "@container relative flex h-[clamp(15rem,38dvh,22rem)] flex-col overflow-hidden rounded-2xl border shadow-sm",
          dark
            ? "border-indigo-950 bg-[#12103a] text-indigo-50"
            : "bg-white bg-[radial-gradient(120%_90%_at_50%_0%,oklch(0.95_0.035_277),transparent_70%),radial-gradient(90%_80%_at_50%_110%,oklch(0.96_0.03_230),transparent_70%)]",
        )}
      >
        <div ref={head} className="relative z-10 p-3 sm:p-3.5">
          {header}
        </div>
        <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />
        <div ref={foot} className="relative z-10 mt-auto flex flex-col items-center gap-2 px-4 pb-3 text-center">
          <div className="min-h-10">
            <p className="text-base font-semibold" role="status">
              {/* Not read out every second: the number isn't in the announced text. */}
              {view.kind === "sending" ? (
                <>
                  <span className="sr-only">Sending your answer soon</span>
                  <span aria-hidden className="tabular-nums">
                    {title}
                  </span>
                </>
              ) : (
                title
              )}
            </p>
            {text && <p className={cn("text-xs leading-relaxed", quiet)}>{text}</p>}
          </div>
          {/* Beside the caption where there's room, so the orb gets the height. */}
          <div className="flex h-11 items-center justify-center sm:h-9 @3xl:absolute @3xl:right-4 @3xl:bottom-4">
            {view.kind === "tap" && (
              <Button variant="action" className="h-11 sm:h-9" onClick={onBegin}>
                <Volume2 className="size-4" aria-hidden /> Tap to begin
              </Button>
            )}
            {view.kind === "speaking" && (
              <Button variant="outline" className="h-11 bg-white/70 sm:h-9" onClick={onSkip}>
                <FastForward className="size-4" aria-hidden /> Skip to my answer
              </Button>
            )}
            {view.kind === "sending" && (
              <Button variant="outline" className="h-11 bg-white/70 sm:h-9" onClick={onWait}>
                <Ear className="size-4" aria-hidden /> Wait
              </Button>
            )}
            {view.kind === "paused" && view.reason !== "full" && (
              <Button
                variant={view.reason === "edit" ? "outline" : "action"}
                className={cn("h-11 sm:h-9", view.reason === "edit" && "bg-white/70")}
                onClick={onMicOn}
              >
                <Mic className="size-4" aria-hidden /> Turn the microphone on
              </Button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
