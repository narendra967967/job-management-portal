"use client";

// The interviewer's voice in Conversation mode: a natural Indian voice made on
// the person's own computer (natural-voice.ts). Where that can't run, the
// browser's own text to speech takes over. No key and no cost either way.
//
// Of the browser's voices, ones on the person's device come first. Online ones
// send the question to the browser's maker, and questions can mention a resume,
// so they're used only when the device has none (rule V14).

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { INTERVIEWER_VOICES, interviewerVoice, paceOf, type PaceId } from "@/lib/mock-interviews/voices";
import { loadVoice, onVoiceChange, sayNaturally, stopVoice, voiceLevel, voiceProgress, voiceState, whenReady } from "./natural-voice";

const VOICE_KEY = "jobtiva:talk-voice";
const PACE_KEY = "jobtiva:talk-pace";
/** In the room, how long a question waits for a voice still loading before the browser's one reads it. */
const WAIT_MS = 12_000;

/** The voice this person picked, or the first. */
export function savedVoice(): string {
  try {
    return interviewerVoice(localStorage.getItem(VOICE_KEY))?.id ?? INTERVIEWER_VOICES[0].id;
  } catch {
    return INTERVIEWER_VOICES[0].id;
  }
}
/**
 * Chrome cuts an utterance off at about 15 seconds, so speech goes out in short
 * pieces. Measured on Windows: 79 letters take about 7 seconds, so 140 is about 12.
 */
const MAX_PIECE = 140;

/** This browser can do a spoken interview: speech both ways, on a computer (phones come later). */
export function talkSupported(): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  if (!w.SpeechRecognition && !w.webkitSpeechRecognition) return false;
  const ua = navigator.userAgent;
  // iPads say they're a Mac, but a Mac has no touch screen.
  const phone = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return !phone;
}

/** Whole sentences, as many as fit in a piece. One that's too long on its own is split at a comma or a space. */
export function speechPieces(text: string): string[] {
  const parts: string[] = [];
  // A sentence ends at . ! or ? followed by a space, so "3.5" stays whole.
  for (const sentence of text.replace(/\s+/g, " ").trim().split(/(?<=[.!?]["')\]]?) /)) {
    let rest = sentence;
    while (rest.length > MAX_PIECE) {
      const head = rest.slice(0, MAX_PIECE);
      const comma = Math.max(head.lastIndexOf(", "), head.lastIndexOf("; "), head.lastIndexOf(": "));
      const cut = comma > 60 ? comma + 1 : head.lastIndexOf(" ") > 0 ? head.lastIndexOf(" ") : MAX_PIECE;
      parts.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) parts.push(rest);
  }
  const out: string[] = [];
  for (const p of parts) {
    const last = out.at(-1);
    if (last !== undefined && last.length + p.length + 1 <= MAX_PIECE) out[out.length - 1] = last + " " + p;
    else out.push(p);
  }
  return out;
}

function rank(v: SpeechSynthesisVoice): number {
  const mine = typeof navigator !== "undefined" ? navigator.language.toLowerCase() : "";
  let n = 0;
  if (/natural|premium|enhanced|neural/i.test(v.name)) n += 4;
  if (/^en[-_]in/i.test(v.lang)) n += 8;
  if (v.lang.toLowerCase().replace("_", "-") === mine) n += 2;
  if (v.default) n += 1;
  return n;
}

/** English voices to choose from, best first: the device's own, or online ones if it has none. */
export function pickVoices(all: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  const english = all.filter((v) => /^en([-_]|$)/i.test(v.lang));
  const local = english.filter((v) => v.localService);
  return (local.length ? local : english).sort((a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name));
}

export type SpeakEnd =
  | "ended"
  /** The browser wants a tap before it plays sound. */
  | "needs-tap"
  /** No sound came out; the question is on screen, so carry on. */
  | "failed";

export function useInterviewerVoice() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [chosen, setChosen] = useState(INTERVIEWER_VOICES[0].id);
  const natural = useSyncExternalStore(onVoiceChange, voiceState, () => "idle" as const);
  const progress = useSyncExternalStore(onVoiceChange, voiceProgress, () => 0);
  const pick = useRef(chosen);
  useEffect(() => {
    pick.current = chosen;
  }, [chosen]);
  const [pace, setPaceState] = useState<PaceId>(paceOf(null).id);
  const speed = useRef<number>(paceOf(null).speed);
  useEffect(() => {
    setChosen(savedVoice());
    try {
      const p = paceOf(localStorage.getItem(PACE_KEY));
      setPaceState(p.id);
      speed.current = p.speed;
    } catch {}
  }, []);
  // Each speak() has a number. Cancelling moves it on, so nothing an old one
  // still reports can move the interview along.
  const run = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  // Chrome can drop an utterance nobody holds, and its "end" with it.
  const held = useRef<SpeechSynthesisUtterance[]>([]);
  /** The word being said, for the stage's animation: when it began and how big it is (0 to 1). */
  const word = useRef({ on: false, at: 0, size: 0, timed: false });

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    // The list is often empty at first and arrives a moment later.
    const load = () => setVoices(pickVoices(window.speechSynthesis.getVoices()));
    load();
    window.speechSynthesis.addEventListener?.("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener?.("voiceschanged", load);
  }, []);

  const current = voices[0] ?? null;
  const latest = useRef(current);
  useEffect(() => {
    latest.current = current;
  }, [current]);

  const setVoice = useCallback((id: string) => {
    setChosen(id);
    pick.current = id;
    try {
      localStorage.setItem(VOICE_KEY, id);
    } catch {}
  }, []);

  /** From the next thing they say. */
  const setPace = useCallback((id: string) => {
    const p = paceOf(id);
    setPaceState(p.id);
    speed.current = p.speed;
    try {
      localStorage.setItem(PACE_KEY, p.id);
    } catch {}
  }, []);

  const cancel = useCallback(() => {
    run.current++;
    clearInterval(timer.current);
    held.current = [];
    word.current.on = false;
    stopVoice();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  /** The browser's own voice. */
  const speakPlainly = useCallback((text: string, onEnd: (how: SpeakEnd) => void, onStart: () => void) => {
    const synth = window.speechSynthesis;
    const busy = synth.speaking || synth.pending;
    const id = ++run.current;
    clearInterval(timer.current);
    if (busy) synth.cancel();
    const finish = (how: SpeakEnd) => {
      if (run.current !== id) return;
      run.current++;
      clearInterval(timer.current);
      held.current = [];
      word.current.on = false;
      if (how !== "ended") synth.cancel();
      onEnd(how);
    };
    const pieces = speechPieces(text);
    if (!pieces.length) return finish("ended");
    // The list may not be in React's state yet on a fresh page.
    const v = latest.current ?? pickVoices(synth.getVoices())[0] ?? null;
    let started = false;
    const go = () => {
      if (run.current !== id) return;
      held.current = pieces.map((piece, i) => {
        const u = new SpeechSynthesisUtterance(piece);
        if (v) u.voice = v;
        u.lang = v?.lang ?? "en-US";
        u.rate = speed.current;
        u.onstart = () => {
          if (!started && run.current === id) onStart();
          started = true;
          if (run.current === id) word.current = { on: true, at: performance.now(), size: 0.6, timed: word.current.timed };
        };
        u.onboundary = (e) => {
          if (run.current !== id || (e.name && e.name !== "word")) return;
          const n = e.charLength || piece.slice(e.charIndex).search(/\s|$/);
          word.current = { on: true, at: performance.now(), size: Math.min(1, 0.45 + n / 16), timed: true };
        };
        u.onerror = (e) => {
          if (run.current !== id || e.error === "canceled" || e.error === "interrupted") return;
          finish(e.error === "not-allowed" ? "needs-tap" : "failed");
        };
        if (i === pieces.length - 1) u.onend = () => finish("ended");
        return u;
      });
      held.current.forEach((u) => synth.speak(u));
      // Some browsers never report a start or an end. Don't leave anyone waiting.
      const began = Date.now();
      let silentFor = 0;
      timer.current = setInterval(() => {
        if (run.current !== id) return clearInterval(timer.current);
        if (!started) {
          if (Date.now() - began > 4000) finish("needs-tap");
          return;
        }
        silentFor = synth.speaking || synth.pending ? 0 : silentFor + 1;
        if (silentFor >= 4) finish("ended");
      }, 300);
    };
    // Chrome loses speech that starts in the same moment as a cancel. Otherwise
    // start at once: Safari only allows it directly inside a click.
    if (busy) setTimeout(go, 80);
    else go();
  }, []);

  const speak = useCallback(
    (text: string, onEnd: (how: SpeakEnd) => void, onStart: () => void = () => {}) => {
      const v = interviewerVoice(pick.current);
      if (!v || voiceState() === "failed") return speakPlainly(text, onEnd, onStart);
      loadVoice();
      const id = ++run.current;
      void whenReady(WAIT_MS).then(async (ready) => {
        if (run.current !== id) return;
        const how = ready ? await sayNaturally(text, v, speed.current, onStart) : "failed";
        if (run.current !== id || how === "stopped") return;
        if (how === "failed") return speakPlainly(text, onEnd, onStart);
        run.current++;
        onEnd(how);
      });
    },
    [speakPlainly],
  );

  useEffect(() => cancel, [cancel]);

  /**
   * How loud the voice is now, 0 to 1. Real for the natural voice. Browsers don't
   * share the sound of their own voices, so for those this follows the words as they're said. Voices that don't report
   * words get a rhythm like speech.
   */
  const level = useCallback(() => {
    const w = word.current;
    if (!w.on) return voiceLevel();
    const t = performance.now();
    const ago = t - w.at;
    if (!w.timed) return 0.3 + 0.35 * Math.abs(Math.sin(t / 130) * Math.sin(t / 470)) + 0.12 * Math.abs(Math.sin(t / 61));
    // Up fast, a flutter for the syllables, then down until the next word.
    const rise = Math.min(1, ago / 45);
    return Math.max(0.04, w.size * rise * Math.exp(-ago / (170 + w.size * 190)) * (0.82 + 0.18 * Math.sin(ago / 24)));
  }, []);

  return {
    level,
    /** To choose from. Empty when only the browser's own voice works: it picks the best one itself. */
    voices: natural === "failed" ? [] : INTERVIEWER_VOICES,
    voice: chosen,
    setVoice,
    /** Start loading it, the first time about 118 MB. */
    load: loadVoice,
    loading: natural === "loading" ? progress : null,
    speak,
    cancel,
    pace,
    setPace,
  };
}
