"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

// Speak instead of type: the browser's built-in speech recognition (Web Speech
// API) turns speech into text in the answer box, where the candidate can fix it
// before pressing Send. Chrome, Edge and Safari support it; each sends the audio
// to its maker's speech service (Google, Microsoft, Apple). Firefox doesn't, so
// the button isn't shown there. No key, no package, nothing reaches our server
// until the candidate sends the text.

// Minimal typing: TypeScript's DOM library doesn't declare the constructor.
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: SpeechRecognitionResultList }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** English variant for recognition: the browser's own if it's English (en-IN, en-GB…), else US English. */
function speechLang(): string {
  const l = typeof navigator !== "undefined" ? navigator.language : "";
  return /^en(-|$)/i.test(l) ? l : "en-US";
}

/** The box's text now, with a space to join the next spoken words onto. */
function boxText(t: string): string {
  return t && !/\s$/.test(t) ? `${t} ` : t;
}

// Spoken punctuation (owner, November 17, 2026). "period" is left out on
// purpose: it's a common word in answers ("notice period", "trial period").
const COMMANDS: [RegExp, string][] = [
  [/\s*\bnew paragraph\b\s*/gi, "\n\n"],
  [/\s*\b(?:new|next) line\b\s*/gi, "\n"],
  [/\s*\bfull stop\b/gi, "."],
  [/\s*\bquestion mark\b/gi, "?"],
  [/\s*\bexclamation (?:mark|point)\b/gi, "!"],
  [/\s*\bcomma\b/gi, ","],
  [/\s*\bcolon\b/gi, ":"],
];

/**
 * Tidies dictated words: spoken commands become punctuation or line breaks, a
 * lone "i" becomes "I", and sentences start with a capital. `before` is the text
 * already in the box, to know whether the next word starts a sentence.
 */
export function formatSpoken(spoken: string, before: string, commands = true): string {
  let t = spoken;
  if (commands) for (const [re, out] of COMMANDS) t = t.replace(re, out);
  t = t
    .replace(/([.,?!:])(?=[A-Za-z])/g, "$1 ") // a space after punctuation
    .replace(/ {2,}/g, " ")
    .replace(/\n +/g, "\n")
    .replace(/\bi\b/g, "I"); // "i", "i'm", "i've" → "I", "I'm", "I've"
  // A capital after a sentence ends, and at the very start.
  t = t.replace(/([.!?]\s+|\n+)([a-z])/g, (_, gap: string, c: string) => gap + c.toUpperCase());
  const startsSentence = before.trim() === "" || /[.!?]\s*$|\n\s*$/.test(before);
  if (startsSentence) t = t.replace(/^(\s*)([a-z])/, (_, sp: string, c: string) => sp + c.toUpperCase());
  return t;
}

/** Joins the box text and new dictated text without a space before punctuation. */
function joinSpoken(before: string, spoken: string, commands: boolean): string {
  const formatted = formatSpoken(spoken, before, commands);
  return /^[.,?!:\n]/.test(formatted) ? before.replace(/\s+$/, "") + formatted : before + formatted;
}

const ERRORS: Record<string, [string, string]> = {
  "not-allowed": ["Microphone blocked", "Allow the microphone for this site in your browser's settings, then try again."],
  "service-not-allowed": ["Speech to text isn't available", "Your browser's speech service is turned off. You can still type your answer."],
  "audio-capture": ["No microphone found", "Check that a microphone is connected and not used by another app."],
  network: ["Speech to text needs the internet", "Your browser converts speech online. Check your connection and try again."],
};

/**
 * Dictation into a text value. `text` is the current value; `onText` receives
 * the value with what was said appended (interim words included, so they show
 * as they're spoken). `max` caps the length.
 *
 * Conversation mode also passes `onProblem`, to show what went wrong in its own
 * place instead of a toast, and turns `commands` off: nobody dictates
 * punctuation in a conversation, and "comma" may be a word they mean.
 */
export function useDictation({ text, onText, max, commands = true, onProblem }: { text: string; onText: (v: string) => void; max: number; commands?: boolean; onProblem?: (code: string) => void }) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const wanted = useRef(false); // the user still wants to listen (Chrome stops by itself after a pause)
  const base = useRef(""); // the text before this round of speech
  const finals = useRef(""); // finished phrases from this round
  // Each listening session has an id. Stopping moves it on, so anything an old
  // session still delivers (Chrome sends its last phrase after stop()) is ignored
  // and can't bring back text the user has since deleted.
  const session = useRef(0);
  const latest = useRef({ text, onText, max, commands, onProblem });
  latest.current = { text, onText, max, commands, onProblem };

  useEffect(() => setSupported(!!recognitionCtor()), []);

  const stop = useCallback(() => {
    wanted.current = false;
    session.current++;
    rec.current?.abort();
    rec.current = null;
    setListening(false);
  }, []);

  const start = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = speechLang();
    r.continuous = true;
    r.interimResults = true;
    const id = ++session.current;
    base.current = boxText(latest.current.text);
    finals.current = "";

    r.onresult = (e) => {
      if (session.current !== id) return;
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const phrase = e.results[i][0].transcript;
        if (e.results[i].isFinal) finals.current += phrase.trim() + " ";
        else interim += phrase;
      }
      const next = joinSpoken(base.current, finals.current + interim, latest.current.commands).slice(0, latest.current.max);
      latest.current.onText(next);
    };
    r.onerror = (e) => {
      if (session.current !== id) return;
      if (e.error === "no-speech" || e.error === "aborted") return;
      wanted.current = false;
      setListening(false);
      if (latest.current.onProblem) return latest.current.onProblem(e.error);
      const [title, desc] = ERRORS[e.error] ?? ["Speech to text stopped", "Try again, or type your answer."];
      toast.error(title, desc);
    };
    r.onend = () => {
      if (session.current !== id) return;
      // Chrome ends a session after a pause; carry on while the user hasn't
      // stopped, starting again from what's in the box now.
      if (wanted.current) {
        base.current = boxText(latest.current.text).slice(0, latest.current.max);
        finals.current = "";
        try {
          r.start();
          return;
        } catch {
          /* fall through to stopped */
        }
      }
      setListening(false);
    };

    rec.current = r;
    wanted.current = true;
    try {
      r.start();
      setListening(true);
    } catch {
      wanted.current = false;
      if (latest.current.onProblem) return latest.current.onProblem("start");
      toast.error("Speech to text didn't start", "Try again, or type your answer.");
    }
  }, []);

  useEffect(() => () => {
    wanted.current = false;
    session.current++;
    rec.current?.abort();
  }, []);

  return { supported, listening, start, stop, toggle: () => (wanted.current ? stop() : start()) };
}

/** The mic button beside Send. Renders nothing where the browser can't do speech to text. */
export function DictationButton({
  dictation,
  disabled,
}: {
  dictation: ReturnType<typeof useDictation>;
  disabled?: boolean;
}) {
  if (!dictation.supported) return null;
  const { listening, toggle } = dictation;
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={disabled}
      aria-pressed={listening}
      aria-label={listening ? "Stop speaking" : "Speak your answer"}
      title={listening ? "Stop speaking" : "Speak your answer"}
      className={cn(
        "relative inline-flex size-11 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50 sm:size-9",
        listening ? "border-rose-500 bg-rose-500 text-white shadow-sm" : "border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100",
      )}
    >
      {listening ? <MicOff className="size-4" aria-hidden /> : <Mic className="size-4" aria-hidden />}
      {listening && (
        <span className="absolute -top-0.5 -right-0.5 flex size-2.5" aria-hidden>
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-rose-400 opacity-75 motion-reduce:hidden" />
          <span className="relative inline-flex size-2.5 rounded-full bg-rose-500" />
        </span>
      )}
    </button>
  );
}
