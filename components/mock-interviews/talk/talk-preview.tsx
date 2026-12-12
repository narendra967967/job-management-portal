"use client";

// SAMPLE DATA. Conversation mode's screens for the owner to look at before
// they're wired up (conversation-mode-plan.md phase 1). Nothing speaks or
// listens here. Development only; deleted when the real room uses these parts.

import { useEffect, useRef, useState } from "react";
import { Bot, FlaskConical, RotateCcw, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InterviewPanel, type PanelData } from "@/components/mock-interviews/interview-panel";
import { AnswerModeCard, type AnswerMode, type MicCheck } from "@/components/mock-interviews/talk/mode-choice";
import { TalkDock, type TalkView } from "@/components/mock-interviews/talk/talk-dock";
import { cn } from "@/lib/utils";

const QUESTION = "Thanks for joining, Asha. To start, walk me through your career so far, and the work that best prepares you to manage a technical product.";
const ANSWER = "I started as a support engineer, which taught me how customers really use a product. After two years I moved into delivery, and I now lead a team of six that ships a payments dashboard every two weeks.";

const PANEL: PanelData = { phase: "live", secondsLeft: 1641, totalSeconds: 1800, elapsed: 159, questionNo: 1, totalQuestions: 12, minutesPerQuestion: 2, paceGraceMinutes: 5, topics: [], answers: 0, avgWords: 0, tip: "Keep the story short and end on why this role is the next step." };

const ROOM: { label: string; view: TalkView; text?: string }[] = [
  { label: "Tap to begin", view: { kind: "tap" } },
  { label: "Interviewer speaking", view: { kind: "speaking" } },
  { label: "Listening", view: { kind: "listening" } },
  { label: "Quiet for a while", view: { kind: "listening", quiet: true } },
  { label: "Words coming in", view: { kind: "listening" }, text: ANSWER.slice(0, 96) },
  { label: "About to send", view: { kind: "sending", left: 3, total: 3 }, text: ANSWER },
  { label: "Reading the answer", view: { kind: "thinking" } },
  { label: "Mic off", view: { kind: "paused", reason: "manual" }, text: ANSWER.slice(0, 96) },
  { label: "Editing", view: { kind: "paused", reason: "edit" }, text: ANSWER },
  { label: "Left the tab", view: { kind: "paused", reason: "tab" }, text: ANSWER.slice(0, 96) },
  { label: "Mic blocked", view: { kind: "paused", reason: "blocked" } },
  { label: "No mic", view: { kind: "paused", reason: "no-mic" } },
  { label: "Speech service down", view: { kind: "paused", reason: "network" }, text: ANSWER.slice(0, 96) },
  { label: "Too long", view: { kind: "paused", reason: "full" }, text: ANSWER },
];

const PREP: { label: string; mic: MicCheck; heard: string; played: boolean; supported: boolean }[] = [
  { label: "Not checked yet", mic: "off", heard: "", played: false, supported: true },
  { label: "Testing the mic", mic: "on", heard: "I manage", played: true, supported: true },
  { label: "All good", mic: "ok", heard: "I manage technical products for a payments company.", played: true, supported: true },
  { label: "Mic blocked", mic: "blocked", heard: "", played: true, supported: true },
  { label: "Nothing heard", mic: "silent", heard: "", played: true, supported: true },
  { label: "Firefox", mic: "off", heard: "", played: false, supported: false },
];

function Picker({ items, value, onPick, label }: { items: { label: string }[]; value: number; onPick: (i: number) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {items.map((s, i) => (
        <button key={s.label} type="button" aria-pressed={i === value} onClick={() => onPick(i)} className={cn("min-h-11 rounded-lg border px-2.5 text-xs font-medium sm:min-h-8", i === value ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>
          {s.label}
        </button>
      ))}
    </div>
  );
}

export function TalkPreview() {
  const [screen, setScreen] = useState<"prep" | "room">("prep");
  const [prep, setPrep] = useState(0);
  const [mode, setMode] = useState<AnswerMode>("talk");
  const [voice, setVoice] = useState("a");
  const [room, setRoom] = useState(1);
  const [text, setText] = useState("");
  const [auto, setAuto] = useState(true);
  const [left, setLeft] = useState(3);
  const [playing, setPlaying] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const p = PREP[prep];
  const s = ROOM[room];
  const view: TalkView = s.view.kind === "sending" ? { ...s.view, left } : s.view;

  const stop = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setPlaying(false);
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const show = (i: number) => {
    setRoom(i);
    setText(ROOM[i].text ?? "");
    setLeft(3);
  };
  const pick = (i: number) => {
    stop();
    show(i);
  };
  /** One question from start to finish, at about real speed. */
  const play = () => {
    stop();
    setPlaying(true);
    const at = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));
    show(1);
    at(4000, () => show(2));
    const words = ANSWER.split(" ");
    words.forEach((_, i) => at(5500 + i * 170, () => setText(words.slice(0, i + 1).join(" "))));
    const end = 5500 + words.length * 170 + 2500;
    at(end, () => {
      show(5);
      setText(ANSWER);
    });
    at(end + 1000, () => setLeft(2));
    at(end + 2000, () => setLeft(1));
    at(end + 3000, () => show(6));
    at(end + 5500, () => {
      show(1);
      setPlaying(false);
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 sm:p-4">
        <p className="flex items-center gap-2 font-semibold">
          <FlaskConical className="size-4 shrink-0" aria-hidden /> Sample screens. Nothing speaks or listens yet.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant={screen === "prep" ? "default" : "outline"} className="h-11 sm:h-9" onClick={() => setScreen("prep")}>
            1. Before the interview
          </Button>
          <Button variant={screen === "room" ? "default" : "outline"} className="h-11 sm:h-9" onClick={() => setScreen("room")}>
            2. In the interview
          </Button>
          {screen === "room" && (
            <Button variant="outline" className="h-11 sm:h-9" onClick={playing ? stop : play}>
              {playing ? <Square className="size-4" aria-hidden /> : <RotateCcw className="size-4" aria-hidden />}
              {playing ? "Stop" : "Play one question"}
            </Button>
          )}
        </div>
        <div className="mt-3">{screen === "prep" ? <Picker label="Prep page states" items={PREP} value={prep} onPick={setPrep} /> : <Picker label="Interview states" items={ROOM} value={room} onPick={pick} />}</div>
      </div>

      {screen === "prep" ? (
        <div className="max-w-3xl">
          <AnswerModeCard
            mode={p.supported ? mode : "type"}
            onMode={setMode}
            supported={p.supported}
            voices={[
              { id: "a", label: "Google UK English Female" },
              { id: "b", label: "Google US English" },
              { id: "c", label: "Microsoft Zira" },
            ]}
            voice={voice}
            onVoice={setVoice}
            playing={false}
            played={p.played}
            onPlay={() => {}}
            mic={p.mic}
            heard={p.heard}
            onMic={() => {}}
          />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex items-center gap-3 rounded-2xl border bg-gradient-to-r from-primary/12 via-violet-500/8 to-card/95 px-3.5 py-3 shadow-sm">
              <span className="hidden size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white sm:flex">
                <Bot className="size-5" aria-hidden />
              </span>
              <p className="min-w-0 flex-1 font-semibold">Technical Manager</p>
              <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-sm font-semibold text-emerald-800 tabular-nums lg:hidden">27:21</span>
            </div>
            <div className="flex gap-2.5">
              <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm", view.kind === "speaking" && "ring-4 ring-primary/25")}>
                <Bot className="size-4" aria-hidden />
              </span>
              <div className="max-w-[85%] rounded-2xl rounded-tl-sm border border-l-4 border-l-primary bg-card px-3.5 py-2.5 shadow-sm">
                <div className="mb-1 flex items-center gap-2">
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">Question 1</span>
                  <span className="text-[10px] text-muted-foreground tabular-nums">0:00</span>
                  <button type="button" aria-label="Hear the question again" title="Hear it again" className="-my-3 -mr-2 ml-auto inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:text-primary sm:-my-1 sm:size-8">
                    <RotateCcw className="size-3.5" aria-hidden />
                  </button>
                </div>
                <p className="text-sm leading-relaxed">{QUESTION}</p>
              </div>
            </div>
            <TalkDock
              view={view}
              text={text}
              onText={(v) => {
                setText(v);
                if (view.kind !== "paused") {
                  stop();
                  setRoom(ROOM.findIndex((r) => r.label === "Editing"));
                }
              }}
              maxLength={4000}
              autoSend={auto}
              onAutoSend={setAuto}
              onBegin={() => pick(1)}
              onSkip={() => pick(2)}
              onContinue={() => {
                stop();
                setRoom(2);
              }}
              onStop={() => {
                stop();
                setRoom(7);
              }}
              onSend={() => pick(6)}
              onWait={() => {
                stop();
                setRoom(4);
              }}
              onType={() => {}}
            />
          </div>
          <aside className="hidden lg:block">
            <InterviewPanel d={PANEL} />
          </aside>
        </div>
      )}
    </div>
  );
}
