"use client";

// "How do you want to answer?" on the prep page (conversation-mode-plan.md
// section 2): Talk or Type, and for Talk a sound and microphone check before
// the clock starts. It only draws; the caller plays the voice and listens.

import { CheckCircle2, CircleAlert, Keyboard, Loader2, Mic, MessagesSquare, Play, Square, Volume2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type AnswerMode = "talk" | "type";
/** off: not tried. on: playing or listening now. ok / a problem: how it went. */
export type MicCheck = "off" | "on" | "ok" | "blocked" | "no-mic" | "silent";

const MIC_PROBLEM: Partial<Record<MicCheck, string>> = {
  blocked: "Your browser blocked the microphone. Allow it for this site from the address bar, then try again.",
  "no-mic": "No microphone found. Check that it's connected and no other app is using it.",
  silent: "We didn't hear anything. Check that the right microphone is picked in your computer's sound settings.",
};

function Option({ value, mode, onMode, icon: Icon, title, text, disabled }: { value: AnswerMode; mode: AnswerMode; onMode: (m: AnswerMode) => void; icon: LucideIcon; title: string; text: string; disabled?: boolean }) {
  const on = mode === value;
  return (
    <label
      className={cn(
        "flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
        on ? "border-primary bg-primary/5" : "bg-white/60 hover:border-primary/40",
        disabled && "cursor-not-allowed opacity-60 hover:border-border",
      )}
    >
      <input type="radio" name="answer-mode" value={value} checked={on} disabled={disabled} onChange={() => onMode(value)} className="sr-only" />
      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", on ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary")}>
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs leading-relaxed text-muted-foreground">{text}</span>
      </span>
      {on && <CheckCircle2 className="size-5 shrink-0 text-primary" aria-hidden />}
    </label>
  );
}

function Step({ done, icon: Icon, title, children }: { done: boolean; icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full", done ? "bg-emerald-50 text-emerald-700" : "bg-muted text-muted-foreground")}>
        {done ? <CheckCircle2 className="size-4" aria-label="Done" /> : <Icon className="size-3.5" aria-hidden />}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="pt-1 text-sm font-medium">{title}</p>
        {children}
      </div>
    </li>
  );
}

export function AnswerModeCard({
  mode,
  onMode,
  supported,
  voices,
  voice,
  onVoice,
  playing,
  played,
  onPlay,
  mic,
  heard,
  onMic,
}: {
  mode: AnswerMode;
  onMode: (m: AnswerMode) => void;
  /** This browser can turn speech into text. */
  supported: boolean;
  voices: { id: string; label: string }[];
  voice: string;
  onVoice: (id: string) => void;
  playing: boolean;
  played: boolean;
  onPlay: () => void;
  mic: MicCheck;
  heard: string;
  onMic: () => void;
}) {
  const problem = MIC_PROBLEM[mic];
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm md:p-5">
      <fieldset>
        <legend className="flex items-center gap-2 text-base font-semibold">
          <MessagesSquare className="size-5 text-primary" aria-hidden />
          How do you want to answer?
        </legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Option value="talk" mode={mode} onMode={onMode} icon={Volume2} title="Talk" text="The interviewer speaks and you answer out loud, like a real call." disabled={!supported} />
          <Option value="type" mode={mode} onMode={onMode} icon={Keyboard} title="Type" text="Read each question and type your answer. Good for noisy places." />
        </div>
      </fieldset>
      {!supported && <p className="mt-2 text-xs text-muted-foreground">Talking works in Chrome, Edge and Safari on a computer.</p>}

      {supported && mode === "talk" && (
        <div className="mt-4 rounded-xl border bg-muted/30 p-3 sm:p-4">
          <p className="text-sm font-semibold">Check your sound first</p>
          <ol className="mt-3 space-y-4">
            <Step done={played} icon={Volume2} title="Hear the interviewer">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className="h-11 sm:h-9" onClick={onPlay}>
                  {playing ? <Square className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
                  {playing ? "Stop" : played ? "Play again" : "Play a sample"}
                </Button>
                {voices.length > 1 && (
                  <select aria-label="Interviewer's voice" value={voice} onChange={(e) => onVoice(e.target.value)} className="h-11 w-full min-w-0 rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-9 sm:w-64">
                    {voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </Step>
            <Step done={mic === "ok"} icon={Mic} title="Say a sentence about yourself">
              <Button variant="outline" className={cn("h-11 sm:h-9", mic === "on" && "border-rose-300 text-rose-700")} onClick={onMic}>
                {mic === "on" ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Mic className="size-4" aria-hidden />}
                {mic === "on" ? "Listening… press to stop" : mic === "off" ? "Test the microphone" : "Test again"}
              </Button>
              {heard && (
                <p className="rounded-lg border bg-card px-3 py-2 text-sm [overflow-wrap:anywhere]">
                  <span className="sr-only">We heard: </span>
                  {heard}
                </p>
              )}
              {mic === "ok" && <p className="text-xs text-muted-foreground">If that&apos;s roughly what you said, you&apos;re set. The odd wrong word won&apos;t count against you.</p>}
              {problem && (
                <p role="alert" className="flex items-start gap-1.5 text-xs text-destructive">
                  <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                  <span>
                    {problem}{" "}
                    <button type="button" onClick={() => onMode("type")} className="font-medium underline underline-offset-2">
                      Type instead
                    </button>
                  </span>
                </p>
              )}
            </Step>
          </ol>
        </div>
      )}
    </section>
  );
}
