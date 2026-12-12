"use client";

// Sound and microphone check on the prep page, before the clock starts: plays a
// sample in the interviewer's voice and turns one spoken sentence into text.
// Every interview starts spoken (owner, December 12, 2026), so this is where a
// blocked mic shows up. Nothing here where the browser can't do it; those
// interviews are typed.

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, CircleAlert, Headphones, Loader2, Mic, Play, Square, Volume2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDictation } from "@/components/mock-interviews/dictation";
import { PacePicker } from "@/components/mock-interviews/talk/pace-picker";
import { talkSupported, useInterviewerVoice } from "@/components/mock-interviews/talk/voice";
import { cn } from "@/lib/utils";

type MicCheck = "off" | "on" | "ok" | "blocked" | "no-mic" | "silent";

const MIC_PROBLEM: Partial<Record<MicCheck, string>> = {
  blocked: "Your browser blocked the microphone. Allow it for this site from the address bar, then try again.",
  "no-mic": "No microphone found. Check that it's connected and no other app is using it.",
  silent: "We didn't hear anything. Check that the right microphone is picked in your computer's sound settings.",
};

const SAMPLE = "It's nice to meet you. If you can hear me clearly, we're ready to start. Shall we?";
/** Enough for a sentence. */
const TEST_MS = 10_000;
/** Stop this long after their last word. */
const TEST_PAUSE_MS = 1800;

export function SoundCheck() {
  const [supported, setSupported] = useState(false);
  const voice = useInterviewerVoice();
  const [playing, setPlaying] = useState(false);
  const [played, setPlayed] = useState(false);
  const [mic, setMic] = useState<MicCheck>("off");
  const [heard, setHeard] = useState("");
  const heardAt = useRef(0);
  const startedAt = useRef(0);
  const words = useRef("");

  useEffect(() => setSupported(talkSupported()), []);
  // Load the voice now, so it's ready when the interview starts.
  const { load } = voice;
  useEffect(() => {
    if (supported) load();
  }, [supported, load]);

  const dictation = useDictation({
    text: heard,
    max: 300,
    commands: false,
    onText: (t) => {
      heardAt.current = Date.now();
      words.current = t;
      setHeard(t);
    },
    onProblem: (code) => setMic(code === "not-allowed" || code === "service-not-allowed" ? "blocked" : code === "audio-capture" ? "no-mic" : "silent"),
  });
  const { stop, start } = dictation;

  // Ends by itself once they've said something, or after a while without a word.
  useEffect(() => {
    if (mic !== "on") return;
    const t = setInterval(() => {
      const now = Date.now();
      const said = words.current.trim();
      if (said ? now - heardAt.current > TEST_PAUSE_MS : now - startedAt.current > TEST_MS) {
        stop();
        setMic(said ? "ok" : "silent");
      }
    }, 200);
    return () => clearInterval(t);
  }, [mic, stop]);

  if (!supported) return null;

  const play = () => {
    if (playing) {
      voice.cancel();
      setPlaying(false);
      return;
    }
    stop();
    if (mic === "on") setMic("off");
    setPlaying(true);
    const name = voice.voices.find((v) => v.id === voice.voice)?.name;
    voice.speak(`${name ? `Hi, I'm ${name}. ` : ""}${SAMPLE}`, (how) => {
      setPlaying(false);
      if (how === "ended") setPlayed(true);
    });
  };
  const testMic = () => {
    voice.cancel();
    setPlaying(false);
    if (mic === "on") {
      stop();
      setMic(words.current.trim() ? "ok" : "off");
      return;
    }
    setHeard("");
    words.current = "";
    startedAt.current = heardAt.current = Date.now();
    setMic("on");
    start();
  };
  const problem = MIC_PROBLEM[mic];

  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm md:p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <Headphones className="size-5 text-primary" aria-hidden />
        Check your sound
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">The interviewer speaks and you answer out loud. Prefer to write? There&apos;s always a box to type in.</p>
      <ol className="mt-4 grid gap-4 sm:grid-cols-2">
        <Step done={played} icon={Volume2} title="Hear the interviewer">
          <Button variant="outline" className="h-11 sm:h-9" onClick={play} disabled={voice.loading !== null}>
            {voice.loading !== null ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
            ) : playing ? (
              <Square className="size-4" aria-hidden />
            ) : (
              <Play className="size-4" aria-hidden />
            )}
            {voice.loading !== null ? <span className="tabular-nums">Getting the voice ready… {voice.loading}%</span> : playing ? "Stop" : played ? "Play again" : "Play a sample"}
          </Button>
          {voice.voices.length > 1 && (
            <select
              aria-label="Interviewer's voice"
              value={voice.voice}
              onChange={(e) => {
                voice.cancel();
                setPlaying(false);
                voice.setVoice(e.target.value);
              }}
              className="h-11 w-full min-w-0 rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-9"
            >
              {voice.voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.who})
                </option>
              ))}
            </select>
          )}
          <PacePicker
            pace={voice.pace}
            onPace={(id) => {
              voice.cancel();
              setPlaying(false);
              voice.setPace(id);
            }}
            className="w-full"
          />
        </Step>
        <Step done={mic === "ok"} icon={Mic} title="Say a sentence about yourself">
          <Button variant="outline" className={cn("h-11 sm:h-9", mic === "on" && "border-teal-300 text-teal-700")} onClick={testMic}>
            {mic === "on" ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Mic className="size-4" aria-hidden />}
            {mic === "on" ? "Listening… press to stop" : mic === "off" ? "Test the microphone" : "Test again"}
          </Button>
          {heard && (
            <p className="rounded-lg border bg-card px-3 py-2 text-sm [overflow-wrap:anywhere]">
              <span className="sr-only">We heard: </span>
              {heard}
            </p>
          )}
          {mic === "ok" && <p className="text-xs text-muted-foreground">If that&apos;s roughly what you said, you&apos;re set.</p>}
          {problem && (
            <p role="alert" className="flex items-start gap-1.5 text-xs text-destructive">
              <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
              {problem}
            </p>
          )}
        </Step>
      </ol>
    </section>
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
