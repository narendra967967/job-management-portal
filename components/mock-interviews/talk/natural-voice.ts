// The interviewer's voice: fetches what they say from our server
// (/api/mock-interviews/voice), and plays the parts one after another with human
// pauses. One copy for the whole app. No React here; voice.ts uses it.

import type { AnySound } from "@/lib/mock-interviews/voices";

/* ---------------- fetching and keeping what's said ---------------- */

type Piece = { audio: Float32Array; pause: number };

/** What is being said. The server only speaks these, never text from the browser, and picks the voice of an interview itself. The last one is admin's Listen. */
export type SpokenRef = { interview: string; message: string } | { interview: string; sample: "hello" } | { voice: string; sample: "question"; sound: AnySound };

/** The last few things said, so hearing one again is instant. */
const made = new Map<string, Promise<Piece>[]>();

function keep(key: string, all: Promise<Piece>[]) {
  all.forEach((p) => p.catch(() => made.delete(key)));
  made.set(key, all);
  if (made.size > 12) made.delete(made.keys().next().value!);
  return all;
}

/** Every rate a service offers fits in this one, so nothing is lost. */
const RATE = 48_000;

/** Cut the quiet at both ends. The loudness is admin's setting, so it's left alone. */
function tidy(a: Float32Array): Float32Array {
  let peak = 0;
  for (const x of a) peak = Math.max(peak, Math.abs(x));
  if (peak < 0.002) throw new Error("no sound");
  const loud = peak * 0.018;
  let from = 0;
  let to = a.length - 1;
  while (from < to && Math.abs(a[from]) < loud) from++;
  while (to > from && Math.abs(a[to]) < loud) to--;
  return a.slice(Math.max(0, from - RATE * 0.02), Math.min(a.length, to + RATE * 0.05));
}

/**
 * Louder or quieter, with the peaks held back instead of cut off, so nothing
 * crackles. For voices whose service has no loudness of its own.
 */
function loudened(a: Float32Array, gain: number): Float32Array {
  if (gain === 1) return a;
  const TOP = 0.95;
  const out = new Float32Array(a.length);
  // The peak of each 5 ms, so the volume comes down just before a loud moment and recovers slowly after it.
  const step = RATE * 0.005;
  const peaks = Array.from({ length: Math.ceil(a.length / step) }, (_, n) => {
    let p = 0;
    for (let i = n * step; i < Math.min(a.length, (n + 1) * step); i++) p = Math.max(p, Math.abs(a[i]));
    return p * gain;
  });
  let hold = 1;
  for (let n = 0; n < peaks.length; n++) {
    const need = Math.min(1, TOP / Math.max(TOP, peaks[n], peaks[n + 1] ?? 0));
    const next = need < hold ? need : Math.min(need, hold + 0.04);
    for (let i = 0; i < step && n * step + i < a.length; i++) {
      const x = a[n * step + i] * gain * (hold + ((next - hold) * i) / step);
      out[n * step + i] = Math.max(-TOP, Math.min(TOP, x));
    }
    hold = next;
  }
  return out;
}

async function decoded(base64: string, gain: number): Promise<Float32Array> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(bytes.buffer);
  return loudened(tidy(sound.getChannelData(0)), gain);
}

/** The parts of a message as the server sends them, one JSON line each, so the first can play while the next is on its way. */
async function fromService(ref: SpokenRef): Promise<Promise<Piece>[]> {
  const r = await fetch("/api/mock-interviews/voice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ref) });
  if (!r.ok || !r.body) throw new Error(`voice ${r.status}`);
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  const line = async (): Promise<{ parts?: number; audio?: string; pause?: number; gain?: number }> => {
    for (;;) {
      const end = rest.indexOf("\n");
      if (end >= 0) {
        const one = rest.slice(0, end);
        rest = rest.slice(end + 1);
        return JSON.parse(one);
      }
      const { done, value } = await reader.read();
      if (done) throw new Error("voice cut short");
      rest += value;
    }
  };
  const count = (await line()).parts ?? 0;
  const all: Promise<Piece>[] = [];
  for (let n = 0, before: Promise<unknown> = Promise.resolve(); n < count; n++) {
    const raw = before.then(line);
    before = raw;
    all.push(
      raw.then(async (x) => {
        if (!x.audio) throw new Error("voice failed");
        return { audio: await decoded(x.audio, x.gain ?? 1), pause: x.pause ?? 0.3 };
      }),
    );
  }
  return all;
}

async function parts(ref: SpokenRef) {
  const key = JSON.stringify(ref);
  return made.get(key) ?? keep(key, await fromService(ref));
}

/* ---------------- playing ---------------- */

let ctx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let wave: Float32Array<ArrayBuffer> | null = null;
let playing: AudioBufferSourceNode[] = [];
let turn = 0;
/** When the sound already planned ends, on the audio clock. */
let busyUntil = 0;

function audio() {
  if (!ctx || ctx.state === "closed") {
    ctx = new AudioContext();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    wave = new Float32Array(analyser.fftSize);
    analyser.connect(ctx.destination);
  }
  return ctx;
}

function play(a: Float32Array, at: number) {
  const c = audio();
  const buffer = c.createBuffer(1, a.length, RATE);
  buffer.copyToChannel(a as Float32Array<ArrayBuffer>, 0);
  const source = c.createBufferSource();
  source.buffer = buffer;
  source.connect(analyser!);
  source.start(at);
  playing.push(source);
  source.onended = () => (playing = playing.filter((x) => x !== source));
  return source;
}

/** Stop talking. */
export function stopVoice() {
  turn++;
  busyUntil = 0;
  for (const s of playing) {
    s.onended = null;
    try {
      s.stop();
    } catch {}
  }
  playing = [];
}

/** How loud the voice is right now, 0 to 1: the real sound, for the stage. */
export function voiceLevel(): number {
  if (!analyser || !wave || !playing.length) return 0;
  analyser.getFloatTimeDomainData(wave);
  let sum = 0;
  for (const v of wave) sum += v * v;
  return Math.min(1, Math.sqrt(sum / wave.length) * 4.5);
}

async function allowed(c: AudioContext): Promise<boolean> {
  if (c.state === "running") return true;
  // It never settles when the browser wants a tap first, so don't wait on it for long.
  await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
  return (c.state as string) === "running";
}

export type NaturalEnd = "ended" | "needs-tap" | "failed" | "stopped";

/** Say it. Starts as soon as the first piece is made and makes the rest meanwhile. */
export async function sayNaturally(ref: SpokenRef, onStart: () => void): Promise<NaturalEnd> {
  stopVoice();
  const mine = turn;
  const c = audio();
  const open = allowed(c);
  let started = false;
  try {
    const list = await parts(ref);
    if (!(await open)) return mine === turn ? "needs-tap" : "stopped";
    let last: AudioBufferSourceNode | null = null;
    for (const next of list) {
      const { audio: sound, pause } = await next;
      if (mine !== turn) return "stopped";
      const at = Math.max(c.currentTime + 0.04, busyUntil);
      last = play(sound, at);
      if (!started) onStart();
      started = true;
      busyUntil = at + sound.length / RATE + pause;
    }
    if (!last) return "ended";
    const left = (busyUntil - c.currentTime) * 1000;
    await new Promise((r) => setTimeout(r, Math.max(0, left - 150)));
    return mine === turn ? "ended" : "stopped";
  } catch (err) {
    if (mine !== turn) return "stopped";
    console.warn("[voice]", err instanceof Error ? err.message : err);
    // Part of it was heard and the whole question is on screen: carry on rather than start over in another voice.
    return started ? "ended" : "failed";
  }
}
