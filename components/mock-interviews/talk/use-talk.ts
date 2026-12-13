"use client";

// Runs a spoken interview (conversation-mode-plan.md rules V1 to V9): speak the
// question, listen, notice the pause, count down, send, and speak the next one.
// It sits on top of the interview room, which still owns the messages, the
// clock and the sending, so a typed interview works exactly as before.

import { useCallback, useEffect, useRef, useState } from "react";
import { useDictation } from "@/components/mock-interviews/dictation";
import { micMeter } from "@/components/mock-interviews/talk/mic-level";
import type { PauseReason, TalkView } from "@/components/mock-interviews/talk/talk-stage";
import { useInterviewerVoice } from "@/components/mock-interviews/talk/voice";
import type { TalkConfig } from "@/lib/mock-interviews/voices";

const AUTO_KEY = "jobtiva:talk-autosend";
/** V3: a quiet moment, then the countdown (both set by admin). A word or two waits twice as long: it may only be a start. */
const FEW_WORDS = 4;
/** V4 */
const QUIET_MS = 20_000;

const count = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
/** The same words, whatever the capitals and punctuation: a late tidy-up isn't new speech. */
const plain = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const PROBLEM: Record<string, PauseReason> = { "not-allowed": "blocked", "audio-capture": "no-mic", network: "network", "service-not-allowed": "network", start: "manual" };

type Phase = { kind: "idle" } | /* The voice is being made. */ { kind: "preparing" } | { kind: "tap" } | { kind: "speaking" } | { kind: "listening" } | { kind: "paused"; reason: PauseReason };

export interface TalkMessage {
  id: string;
  text: string;
  closing: boolean;
}

export function useTalk({
  interviewId,
  talk,
  on,
  question,
  ended,
  thinking,
  draft,
  onDraft,
  onHeard,
  max,
  onSend,
}: {
  /** Interview settings → Conversation mode; null when it's off. */
  talk: TalkConfig | null;
  interviewId: string;
  /** Talking, not typing. */
  on: boolean;
  /** The interviewer's message waiting for an answer, or their goodbye. Null while there's none. */
  question: TalkMessage | null;
  ended: boolean;
  thinking: boolean;
  draft: string;
  onDraft: (v: string) => void;
  /** Some of the answer came from their voice. */
  onHeard: () => void;
  max: number;
  /** Sends the draft. False when it didn't go, with the draft put back. */
  onSend: () => Promise<boolean>;
}) {
  const voice = useInterviewerVoice(talk);
  const silence = talk?.silenceMs ?? 4000;
  const countdown = talk?.countdown ?? 3;
  const { speak, cancel, load } = voice;
  useEffect(() => {
    if (on) load();
  }, [on, load]);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [left, setLeft] = useState<number | null>(null);
  const [quiet, setQuiet] = useState(false);
  const [held, setHeld] = useState(false);
  const [autoSend, setAutoState] = useState(true);
  /** V5: once they've edited an answer, only they send it. */
  const [byHand, setByHand] = useState(false);

  const heardAt = useRef(0);
  const startedAt = useRef(0);
  const spokenFor = useRef<string | null>(null);
  const sending = useRef(false);
  /** They started typing while the question was being read: don't open the mic after it. */
  const typing = useRef(false);
  const meter = useRef<ReturnType<typeof micMeter> | null>(null);
  /** They've already tapped for sound once; if there's still none, carry on without it. */
  const tapped = useRef(false);
  const now = useRef({ draft, question, ended, on, onDraft, onHeard, onSend, max });
  useEffect(() => {
    now.current = { draft, question, ended, on, onDraft, onHeard, onSend, max };
  });

  useEffect(() => {
    try {
      if (localStorage.getItem(AUTO_KEY) === "0") setAutoState(false);
    } catch {}
  }, []);
  const setAutoSend = useCallback((v: boolean) => {
    setAutoState(v);
    setLeft(null);
    try {
      localStorage.setItem(AUTO_KEY, v ? "1" : "0");
    } catch {}
  }, []);

  const stopMic = useRef(() => {});
  const pause = useCallback(
    (reason: PauseReason) => {
      cancel();
      stopMic.current();
      setLeft(null);
      setPhase({ kind: "paused", reason });
    },
    [cancel],
  );

  const mic = useDictation({
    text: draft,
    max,
    commands: false,
    onProblem: (code) => pause(PROBLEM[code] ?? "manual"),
    onText: (next) => {
      if (plain(next) !== plain(now.current.draft)) {
        heardAt.current = Date.now();
        setLeft(null);
        setQuiet(false);
        setHeld(false);
      }
      now.current.draft = next;
      now.current.onDraft(next);
      now.current.onHeard();
      if (next.length >= now.current.max) pause("full");
    },
  });
  const { start: startMic } = mic;
  useEffect(() => {
    stopMic.current = mic.stop;
  }, [mic.stop]);

  const listen = useCallback(() => {
    cancel();
    heardAt.current = startedAt.current = Date.now();
    typing.current = false;
    setLeft(null);
    setQuiet(false);
    setHeld(false);
    setPhase({ kind: "listening" });
    startMic();
  }, [cancel, startMic]);

  /** Read the question out, then listen (V2: never both at once). */
  const ask = useCallback(() => {
    const q = now.current.question;
    if (!q) return;
    stopMic.current();
    setLeft(null);
    setPhase({ kind: "preparing" });
    const heard = () => setPhase((p) => (p.kind === "preparing" ? { kind: "speaking" } : p));
    speak(q.text, { interview: interviewId, message: q.id }, (how) => {
      if (how === "needs-tap" && !tapped.current) {
        tapped.current = true;
        return setPhase({ kind: "tap" });
      }
      if (how === "ended") tapped.current = false;
      if (q.closing || now.current.ended) return setPhase({ kind: "idle" });
      if (typing.current) return setPhase({ kind: "paused", reason: "edit" });
      listen();
    }, heard);
  }, [speak, listen, interviewId]);

  // A new message from the interviewer: say it.
  const id = question?.id ?? null;
  useEffect(() => {
    if (!on || !id || spokenFor.current === id) return;
    spokenFor.current = id;
    typing.current = false;
    setByHand(false);
    ask();
  }, [on, id, ask]);

  // Leaving (another page, or React's double mount in development) forgets what
  // was said, so coming back asks again.
  useEffect(
    () => () => {
      spokenFor.current = null;
    },
    [],
  );

  // Over, or typing instead: let go of the mic. A goodbye still finishes.
  useEffect(() => {
    if (on && !ended) return;
    stopMic.current();
    setLeft(null);
    if (!on || !now.current.question?.closing) {
      cancel();
      setPhase({ kind: "idle" });
    }
  }, [on, ended, cancel]);

  // V8: out of sight, the mic is off, and it stays off until they say so.
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState !== "hidden" || !now.current.on || now.current.ended) return;
      setPhase((p) => {
        if (p.kind !== "speaking" && p.kind !== "preparing" && p.kind !== "listening") return p;
        cancel();
        stopMic.current();
        setLeft(null);
        return { kind: "paused", reason: "tab" };
      });
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [cancel]);

  const submit = useCallback(async () => {
    if (sending.current || !now.current.draft.trim()) return;
    sending.current = true;
    cancel();
    stopMic.current();
    setLeft(null);
    setPhase({ kind: "idle" });
    const ok = await now.current.onSend().catch(() => false);
    sending.current = false;
    // Not sent: their words are back in the box, and nothing retries by itself.
    if (!ok && now.current.on && !now.current.ended) {
      setByHand(true);
      setPhase({ kind: "paused", reason: "manual" });
    }
  }, [cancel]);

  // Their own voice, for the stage. It starts once the mic is allowed, which on a
  // first visit is only after Chrome's question, so it looks again for a while.
  const isListening = phase.kind === "listening";
  useEffect(() => {
    if (!isListening) return;
    let tries = 0;
    const open = () => {
      if (meter.current?.live() || tries++ > 10) return clearInterval(t);
      meter.current?.stop();
      meter.current = micMeter();
    };
    const t = setInterval(open, 1500);
    open();
    return () => {
      clearInterval(t);
      meter.current?.stop();
      meter.current = null;
    };
  }, [isListening]);

  const voiceLevel = voice.level;
  const level = useCallback(() => {
    if (!isListening) return voiceLevel();
    if (meter.current?.live()) return meter.current.read();
    // No meter (Safari): a swell for each word that arrives.
    const ago = Date.now() - heardAt.current;
    return heardAt.current === startedAt.current ? 0.05 : 0.6 * Math.exp(-ago / 420);
  }, [isListening, voiceLevel]);

  // The pause, the countdown and "Take your time".
  const willSend = autoSend && !byHand;
  useEffect(() => {
    if (phase.kind !== "listening") return;
    const t = setInterval(() => {
      const words = count(now.current.draft);
      if (!words) return setQuiet(Date.now() - startedAt.current > QUIET_MS);
      if (!willSend || held) return;
      const over = Date.now() - heardAt.current - (words < FEW_WORDS ? silence * 2 : silence);
      if (over < 0) return;
      const n = countdown - Math.floor(over / 1000);
      if (n <= 0) void submit();
      else setLeft(n);
    }, 200);
    return () => clearInterval(t);
  }, [phase.kind, willSend, held, submit, silence, countdown]);

  const view: TalkView = thinking || phase.kind === "preparing"
    ? { kind: "thinking" }
    : phase.kind === "idle"
      ? { kind: ended ? "done" : "thinking" }
      : phase.kind === "listening"
        ? left !== null
          ? { kind: "sending", left, total: countdown }
          : { kind: "listening", quiet, held }
        : phase;

  return {
    view,
    level,
    voice,
    autoSend,
    setAutoSend,
    willSend,
    /** The tap a browser asked for, or the replay button. */
    ask,
    skip: listen,
    resume: listen,
    stop: useCallback(() => pause("manual"), [pause]),
    wait: useCallback(() => {
      setLeft(null);
      setHeld(true);
    }, []),
    send: submit,
    /** They touched or changed the text. */
    edit: useCallback(
      (v?: string) => {
        // A tap alone changes nothing; editing the words means they decide when it goes.
        if (v !== undefined) setByHand(true);
        // Let the question finish; the mic just won't open after it.
        typing.current = true;
        setPhase((p) => {
          if (p.kind === "speaking" || p.kind === "preparing" || p.kind === "tap" || (p.kind === "paused" && p.reason === "edit")) return p;
          stopMic.current();
          setLeft(null);
          return { kind: "paused", reason: "edit" };
        });
        if (v !== undefined) {
          now.current.draft = v;
          now.current.onDraft(v);
        }
      },
      [],
    ),
  };
}
