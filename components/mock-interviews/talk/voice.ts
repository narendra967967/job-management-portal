"use client";

// The interviewer's voice in Conversation mode: the browser's own text to
// speech (conversation-mode-plan.md phase 2). No key, no package, no cost.
//
// Voices that run on the person's device come first. Online ones send the
// question to the browser's maker, and questions can mention a resume, so
// they're used only when the device has none (rule V14).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const VOICE_KEY = "jobtiva:talk-voice";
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
  const [voice, setVoiceState] = useState("");
  // Each speak() has a number. Cancelling moves it on, so nothing an old one
  // still reports can move the interview along.
  const run = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  // Chrome can drop an utterance nobody holds, and its "end" with it.
  const held = useRef<SpeechSynthesisUtterance[]>([]);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    // The list is often empty at first and arrives a moment later.
    const load = () => setVoices(pickVoices(window.speechSynthesis.getVoices()));
    load();
    window.speechSynthesis.addEventListener?.("voiceschanged", load);
    try {
      setVoiceState(localStorage.getItem(VOICE_KEY) ?? "");
    } catch {}
    return () => window.speechSynthesis.removeEventListener?.("voiceschanged", load);
  }, []);

  const current = useMemo(() => voices.find((v) => v.voiceURI === voice) ?? voices[0] ?? null, [voices, voice]);
  const latest = useRef(current);
  useEffect(() => {
    latest.current = current;
  }, [current]);

  const setVoice = useCallback((uri: string) => {
    setVoiceState(uri);
    try {
      localStorage.setItem(VOICE_KEY, uri);
    } catch {}
  }, []);

  const cancel = useCallback(() => {
    run.current++;
    clearInterval(timer.current);
    held.current = [];
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  const speak = useCallback((text: string, onEnd: (how: SpeakEnd) => void) => {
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
        u.onstart = () => {
          started = true;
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

  useEffect(() => cancel, [cancel]);

  return {
    /** For a list to choose from. */
    voices: useMemo(() => voices.map((v) => ({ id: v.voiceURI, label: v.name.replace(/^Microsoft (\w+).*$/, "$1 (Microsoft)") + (v.lang ? `, ${v.lang.replace("_", "-")}` : "") })), [voices]),
    voice: current?.voiceURI ?? "",
    setVoice,
    speak,
    cancel,
  };
}
