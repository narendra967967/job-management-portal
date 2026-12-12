"use client";

// Talk or Type on the prep page, wired up: plays a sample in the chosen voice
// and tests the microphone before the clock starts. The choice is remembered on
// this browser, and the interview room reads it (interview-chat.tsx).

import { useEffect, useRef, useState } from "react";
import { useDictation } from "@/components/mock-interviews/dictation";
import { AnswerModeCard, type AnswerMode, type MicCheck } from "@/components/mock-interviews/talk/mode-choice";
import { talkSupported, useInterviewerVoice } from "@/components/mock-interviews/talk/voice";

/** Where the choice is kept. */
export const ANSWER_MODE_KEY = "jobtiva:answer-mode";

/** What they picked last time. Talk until they've picked Type (owner, December 12, 2026), where the browser can do it. */
export function savedAnswerMode(): AnswerMode {
  if (!talkSupported()) return "type";
  try {
    return localStorage.getItem(ANSWER_MODE_KEY) === "type" ? "type" : "talk";
  } catch {
    return "talk";
  }
}

const SAMPLE = "Hello, I'm your interviewer. If you can hear me clearly, you're ready to start.";
/** Enough for a sentence. */
const TEST_MS = 10_000;
/** Stop this long after their last word. */
const TEST_PAUSE_MS = 1800;

export function AnswerModeSection() {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [mode, setMode] = useState<AnswerMode>("type");
  const voice = useInterviewerVoice();
  const [playing, setPlaying] = useState(false);
  const [played, setPlayed] = useState(false);
  const [mic, setMic] = useState<MicCheck>("off");
  const [heard, setHeard] = useState("");
  const heardAt = useRef(0);
  const startedAt = useRef(0);
  const words = useRef("");

  useEffect(() => {
    setSupported(talkSupported());
    setMode(savedAnswerMode());
  }, []);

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

  if (supported === null) return null;

  const choose = (m: AnswerMode) => {
    setMode(m);
    voice.cancel();
    setPlaying(false);
    stop();
    if (mic === "on") setMic("off");
    try {
      localStorage.setItem(ANSWER_MODE_KEY, m);
    } catch {}
  };

  return (
    <AnswerModeCard
      mode={mode}
      onMode={choose}
      supported={supported}
      voices={voice.voices}
      voice={voice.voice}
      onVoice={(v) => {
        voice.cancel();
        setPlaying(false);
        voice.setVoice(v);
      }}
      playing={playing}
      played={played}
      onPlay={() => {
        if (playing) {
          voice.cancel();
          setPlaying(false);
          return;
        }
        stop();
        if (mic === "on") setMic("off");
        setPlaying(true);
        voice.speak(SAMPLE, (how) => {
          setPlaying(false);
          if (how === "ended") setPlayed(true);
        });
      }}
      mic={mic}
      heard={heard}
      onMic={() => {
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
      }}
    />
  );
}
