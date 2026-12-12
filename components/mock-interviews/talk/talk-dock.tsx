"use client";

// Conversation mode's answer area (docs/interview-prep/conversation-mode-plan.md
// section 2): it stands where the typing box is and always shows one clear
// state. It only draws; speaking, listening and sending are the caller's.

import { useId, type ReactNode } from "react";
import { Ear, FastForward, Hourglass, Keyboard, Mic, MicOff, SendHorizontal, Volume2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/** Why the mic is off. "edit": they touched the text. "full": the answer is as long as it can be. */
export type PauseReason = "manual" | "edit" | "tab" | "blocked" | "no-mic" | "network" | "full";

export type TalkView =
  | { kind: "tap" }
  | { kind: "speaking" }
  /** quiet: nothing said for a while. held: they pressed Wait. */
  | { kind: "listening"; quiet?: boolean; held?: boolean }
  | { kind: "sending"; left: number; total: number }
  | { kind: "thinking" }
  | { kind: "paused"; reason: PauseReason };

const PAUSED: Record<PauseReason, { title: string; text: string }> = {
  manual: { title: "Microphone off", text: "Take the time you need. The clock is still running." },
  edit: { title: "Microphone off while you edit", text: "Press Send when it reads right, or carry on talking." },
  tab: { title: "Microphone off", text: "You left this tab, so it stopped listening." },
  blocked: { title: "Your browser blocked the microphone", text: "Allow it for this site from the address bar, then carry on. Or type this answer." },
  "no-mic": { title: "No microphone found", text: "Check that it's connected and no other app is using it. Or type this answer." },
  network: { title: "Can't turn speech into text right now", text: "Your browser needs the internet for it. What you've said so far is kept." },
  full: { title: "That's as long as an answer can be", text: "Send it now, or trim it first." },
};

/** Bars that move while someone is speaking; still for people who prefer less motion. */
function Bars({ className }: { className?: string }) {
  return (
    <span className={cn("flex h-5 items-center gap-[3px]", className)} aria-hidden>
      {[0.5, 1, 0.7, 0.9, 0.45].map((h, i) => (
        <span key={i} className="w-[3px] origin-center animate-pulse rounded-full bg-current motion-reduce:animate-none" style={{ height: `${h * 100}%`, animationDelay: `${i * 140}ms`, animationDuration: "900ms" }} />
      ))}
    </span>
  );
}

function Countdown({ left, total }: { left: number; total: number }) {
  const r = 20;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative flex size-12 items-center justify-center" aria-hidden>
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90">
        <circle cx="24" cy="24" r={r} className="fill-none stroke-primary/15" strokeWidth="4" />
        <circle cx="24" cy="24" r={r} className="fill-none stroke-primary transition-[stroke-dashoffset] duration-700 ease-linear motion-reduce:transition-none" strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - left / total)} />
      </svg>
      <span className="text-base font-bold text-primary tabular-nums">{left}</span>
    </span>
  );
}

function Badge({ icon: Icon, tone, children }: { icon?: LucideIcon; tone: "primary" | "rose" | "muted"; children?: ReactNode }) {
  return (
    <span
      className={cn(
        "relative flex size-12 shrink-0 items-center justify-center rounded-full",
        tone === "primary" && "bg-primary/10 text-primary",
        tone === "rose" && "bg-rose-500 text-white",
        tone === "muted" && "bg-muted text-muted-foreground",
      )}
    >
      {tone === "rose" && <span className="absolute inset-0 animate-ping rounded-full bg-rose-400 opacity-40 motion-reduce:hidden" aria-hidden />}
      {children ?? (Icon && <Icon className="relative size-5" aria-hidden />)}
    </span>
  );
}

export function TalkDock({
  view,
  text,
  onText,
  maxLength,
  autoSend,
  willSend = autoSend,
  onAutoSend,
  onEdit,
  onBegin,
  onSkip,
  onContinue,
  onStop,
  onSend,
  onWait,
  onType,
}: {
  view: TalkView;
  text: string;
  onText: (v: string) => void;
  maxLength: number;
  autoSend: boolean;
  /** This answer will send by itself (not once they've edited it). */
  willSend?: boolean;
  /** They tapped the text, before changing it. */
  onEdit?: () => void;
  onAutoSend: (on: boolean) => void;
  onBegin: () => void;
  onSkip: () => void;
  onContinue: () => void;
  /** Turn the mic off without sending. */
  onStop: () => void;
  onSend: () => void;
  /** Cancel the countdown and keep listening. */
  onWait: () => void;
  onType: () => void;
}) {
  const id = useId();
  const n = text.trim().split(/\s+/).filter(Boolean).length;
  const answering = view.kind === "listening" || view.kind === "sending" || view.kind === "paused";

  const head = {
    tap: { title: "Ready when you are", text: "Your browser needs one tap before it can play sound." },
    speaking: { title: "The interviewer is speaking", text: "Your microphone turns on when the question ends." },
    listening:
      view.kind === "listening" && view.quiet
        ? { title: "Take your time", text: "Nothing sends until you've said something." }
        : view.kind === "listening" && view.held
          ? { title: "Take your time", text: "Nothing sends until you talk again or press Send." }
          : { title: "Listening", text: willSend ? "Pause when you're done and it sends by itself." : "Press Send when you're done." },
    sending: { title: view.kind === "sending" ? `Sending in ${view.left}…` : "", text: "Keep talking if you're not done." },
    thinking: { title: "Reading your answer", text: "The next question is coming." },
    paused: view.kind === "paused" ? PAUSED[view.reason] : { title: "", text: "" },
  }[view.kind];

  return (
    <section
      aria-label="Your answer"
      className={cn(
        "sticky bottom-0 z-10 -mx-1 rounded-2xl border bg-card/95 p-3 shadow-md backdrop-blur transition-colors sm:p-4",
        view.kind === "listening" && "border-rose-300 ring-2 ring-rose-200",
        view.kind === "sending" && "border-primary/50 ring-2 ring-primary/15",
      )}
    >
      <div className="flex items-center gap-3">
        {view.kind === "tap" && <Badge icon={Volume2} tone="primary" />}
        {view.kind === "speaking" && (
          <Badge tone="primary">
            <Bars />
          </Badge>
        )}
        {view.kind === "listening" && <Badge icon={Mic} tone="rose" />}
        {view.kind === "sending" && <Countdown left={view.left} total={view.total} />}
        {view.kind === "thinking" && <Badge icon={Hourglass} tone="muted" />}
        {view.kind === "paused" && <Badge icon={MicOff} tone="muted" />}
        {/* Not read out every second: the countdown's number isn't in the live text. */}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold" role="status">
            {view.kind === "sending" ? (
              <>
                <span className="sr-only">Sending your answer soon</span>
                <span aria-hidden>{head.title}</span>
              </>
            ) : (
              head.title
            )}
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">{head.text}</p>
        </div>
        {view.kind === "speaking" && (
          <Button variant="outline" className="h-11 shrink-0 sm:h-9" onClick={onSkip}>
            <FastForward className="size-4" aria-hidden />
            <span className="sm:hidden">Skip</span>
            <span className="hidden sm:inline">Skip to my answer</span>
          </Button>
        )}
        {view.kind === "listening" && (
          <button
            type="button"
            onClick={onStop}
            aria-label="Turn the microphone off"
            title="Turn the microphone off"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg border text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-9"
          >
            <MicOff className="size-4" aria-hidden />
          </button>
        )}
      </div>

      {view.kind === "tap" && (
        <Button variant="action" className="mt-3 h-11 w-full" onClick={onBegin}>
          <Volume2 className="size-4" aria-hidden /> Tap to begin
        </Button>
      )}

      {answering && (
        <Textarea
          value={text}
          maxLength={maxLength}
          onChange={(e) => onText(e.target.value)}
          onPointerDown={() => view.kind !== "paused" && onEdit?.()}
          rows={3}
          aria-label="Your words. Edit them here"
          placeholder={view.kind === "listening" ? "Your words appear here as you speak" : "Nothing said yet"}
          className="mt-3 max-h-56 resize-none bg-background/60"
        />
      )}

      {(answering || view.kind === "speaking") && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-muted-foreground sm:min-h-9">
            <input id={id} type="checkbox" checked={autoSend} onChange={(e) => onAutoSend(e.target.checked)} className="size-4 cursor-pointer accent-primary" />
            Send when I pause
          </label>
          {answering && n > 0 && <span className="text-xs text-muted-foreground tabular-nums">{n} {n === 1 ? "word" : "words"}</span>}
          {/* Phones: one row of their own, with shorter words, so Send never drops to a third line. */}
          <div className="flex w-full items-center justify-end gap-2 sm:ml-auto sm:w-auto">
            <Button variant="ghost" className="mr-auto h-11 text-muted-foreground sm:mr-0 sm:h-9" onClick={onType} aria-label="Type instead">
              <Keyboard className="size-4" aria-hidden /> Type<span className="hidden sm:inline"> instead</span>
            </Button>
            {view.kind === "sending" && (
              <Button variant="outline" className="h-11 sm:h-9" onClick={onWait}>
                <Ear className="size-4" aria-hidden /> Wait
              </Button>
            )}
            {view.kind === "paused" && view.reason !== "full" && (
              <Button variant={n > 0 ? "outline" : "action"} className="h-11 sm:h-9" onClick={onContinue}>
                <Mic className="size-4" aria-hidden /> {n > 0 ? (
                  <>
                    Continue<span className="hidden sm:inline"> talking</span>
                  </>
                ) : (
                  "Turn the microphone on"
                )}
              </Button>
            )}
            {answering && (n > 0 || view.kind !== "paused") && (
              <Button variant="action" className="h-11 sm:h-9" disabled={n === 0} onClick={onSend}>
                <SendHorizontal className="size-4" aria-hidden /> {view.kind === "sending" ? "Send now" : "Send"}
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
