// The interviewer's natural voice: loads the model once (about 118 MB, kept by
// the browser), makes each sentence in background workers and plays them one
// after another with human pauses. One copy for the whole app, so what the prep
// page loads is ready when the interview starts. No React here; voice.ts uses it.

import { VOICE_MODEL, VOICE_MODEL_BYTES, VOICE_PATH, type InterviewerVoice, type SpokenSentence } from "@/lib/mock-interviews/voices";

export type VoiceState = "idle" | "loading" | "ready" | "failed";

const CACHE = "jobtiva-voice-v2";
const RATE = 24_000;

let state: VoiceState = "idle";
let progress = 0;
const listeners = new Set<() => void>();
function set(next: VoiceState, p = progress) {
  state = next;
  progress = p;
  listeners.forEach((f) => f());
}
export const voiceState = () => state;
/** 0 to 100 while loading. */
export const voiceProgress = () => progress;
export function onVoiceChange(f: () => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}

/* ---------------- workers ---------------- */

type Reply = { id: number; audio?: Float32Array; error?: string };
type Job = { message: object; done: (r: Reply) => void };
/** A voice worker, wherever it runs. */
interface Line {
  post: (message: object, transfer?: Transferable[]) => void;
  listen: (f: (r: Reply) => void, broken: (why: string) => void) => void;
  close: () => void;
}
const workers: { w: Line; busy: Job | null }[] = [];
let queue: Job[] = [];
let nextId = 1;

function pump() {
  for (const slot of workers) {
    if (slot.busy) continue;
    const job = queue.shift();
    if (!job) return;
    slot.busy = job;
    slot.w.post(job.message);
  }
}

/** One core: a worker of this page. */
function plainLine(): Line {
  const w = new Worker("/voice-worker.mjs", { type: "module" });
  return {
    post: (m, t = []) => w.postMessage(m, t),
    listen: (f, broken) => {
      w.onmessage = (e: MessageEvent<Reply>) => f(e.data);
      w.onerror = (e) => broken(e.message || "worker");
    },
    close: () => w.terminate(),
  };
}

/** Several cores: a worker of the hidden page (public/voice-frame.html). Null where the browser doesn't allow it. */
function isolatedLine(): Promise<Line | null> {
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.src = "/voice-frame.html";
    // Not display: none. Chrome gives a hidden page the slow cores, and the voice took twice as long.
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:2px;height:2px;border:0;opacity:0.01;pointer-events:none";
    frame.tabIndex = -1;
    frame.title = "Interviewer's voice";
    frame.setAttribute("aria-hidden", "true");
    let broken: (why: string) => void = () => {};
    const give = (line: Line | null) => {
      clearTimeout(t);
      if (!line) {
        removeEventListener("message", hear);
        frame.remove();
      }
      resolve(line);
    };
    const t = setTimeout(() => give(null), 4000);
    const hear = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
      if (e.data?.kind === "voice-error") return broken(e.data.error);
      if (e.data?.kind !== "voice-frame") return;
      if (!e.data.isolated) return give(null);
      const { port1, port2 } = new MessageChannel();
      frame.contentWindow!.postMessage({ kind: "worker" }, location.origin, [port2]);
      give({
        post: (m, tr = []) => port1.postMessage(m, tr),
        listen: (f, b) => {
          broken = b;
          port1.onmessage = (m: MessageEvent<Reply>) => f(m.data);
        },
        close: () => frame.remove(),
      });
    };
    addEventListener("message", hear);
    document.body.append(frame);
  });
}

function startWorker(line: Line, model: ArrayBuffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const slot: (typeof workers)[number] = { w: line, busy: null };
    line.listen(
      (r) => {
        if (r.id === 0) {
          if (r.error) {
            line.close();
            return reject(new Error(r.error));
          }
          workers.push(slot);
          resolve();
          return pump();
        }
        const job = slot.busy;
        slot.busy = null;
        job?.done(r);
        pump();
      },
      (why) => {
        reject(new Error(why));
        slot.busy?.done({ id: 0, error: why });
        slot.busy = null;
        const at = workers.indexOf(slot);
        if (at >= 0) workers.splice(at, 1);
      },
    );
    line.post({ kind: "load", id: 0, model, path: VOICE_PATH }, [model]);
  });
}

async function modelFile(): Promise<ArrayBuffer> {
  // An older voice nobody uses any more only takes up room.
  void caches.keys().then((all) => all.filter((k) => k.startsWith("jobtiva-voice-") && k !== CACHE).forEach((k) => void caches.delete(k))).catch(() => {});
  const cache = await caches.open(CACHE).catch(() => null);
  const kept = await cache?.match(VOICE_MODEL);
  if (kept) {
    set("loading", 90);
    return kept.arrayBuffer();
  }
  const r = await fetch(VOICE_MODEL);
  if (!r.ok || !r.body) throw new Error(`model ${r.status}`);
  const size = Number(r.headers.get("content-length")) || VOICE_MODEL_BYTES;
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const reader = r.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > size) throw new Error("model size");
    bytes.set(value, at);
    at += value.length;
    const p = Math.floor((at / size) * 90);
    if (p !== progress) set("loading", p);
  }
  if (at !== size) throw new Error("model cut short");
  await cache?.put(VOICE_MODEL, new Response(bytes, { headers: { "content-type": "application/octet-stream" } })).catch(() => {});
  return bytes.buffer;
}

/** Load it if it isn't already. Called from the prep page and the room; only the first does anything. */
export function loadVoice(): void {
  if (state !== "idle") return;
  if (typeof Worker === "undefined" || typeof WebAssembly === "undefined" || typeof AudioContext === "undefined") return set("failed");
  set("loading", 0);
  void (async () => {
    try {
      const [model, fast] = await Promise.all([modelFile(), isolatedLine()]);
      if (fast) {
        await startWorker(fast, model);
        return set("ready", 100);
      }
      // One core each: two workers keep ahead of the voice, if there's room for them.
      const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
      const two = memory >= 8 && (navigator.hardwareConcurrency || 2) >= 4;
      const copy = two ? model.slice(0) : null;
      await startWorker(plainLine(), model);
      set("ready", 100);
      if (copy) await startWorker(plainLine(), copy).catch(() => {});
    } catch (err) {
      console.warn("[voice] using the browser's voice:", err instanceof Error ? err.message : err);
      set(workers.length ? "ready" : "failed");
    }
  })();
}

/** Resolves once it's ready, or after `ms`. */
export function whenReady(ms: number): Promise<boolean> {
  if (state !== "loading") return Promise.resolve(state === "ready");
  return new Promise((resolve) => {
    const end = () => {
      clearTimeout(t);
      off();
      resolve(state === "ready");
    };
    const t = setTimeout(end, ms);
    const off = onVoiceChange(() => state !== "loading" && end());
  });
}

/* ---------------- making and keeping sentences ---------------- */

/** The last few things said, so hearing one again is instant. */
const made = new Map<string, Promise<{ audio: Float32Array; pause: number }>[]>();

function make(s: SpokenSentence, voice: InterviewerVoice, speed: number) {
  return new Promise<{ audio: Float32Array; pause: number }>((resolve, reject) => {
    const id = nextId++;
    queue.push({
      message: { kind: "speak", id, tokens: s.tokens, voice: `${VOICE_PATH}/${voice.file}`, speed },
      done: (r) => (r.audio ? resolve({ audio: r.audio, pause: s.pause }) : reject(new Error(r.error ?? "no sound"))),
    });
    pump();
  });
}

async function sentences(text: string, voice: InterviewerVoice, pace: number) {
  const key = `${voice.id}|${pace}|${text}`;
  const kept = made.get(key);
  if (kept) return kept;
  const r = await fetch("/api/mock-interviews/speech", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
  if (!r.ok) throw new Error(`speech ${r.status}`);
  const { sentences: list } = (await r.json()) as { sentences: SpokenSentence[] };
  // Nobody speaks at one exact pace, and someone speaking faster pauses less too.
  const all = list.map((s, n) => make({ ...s, pause: s.pause / pace }, voice, pace + [0, 0.03, -0.02, 0.02][n % 4]));
  all.forEach((p) => p.catch(() => made.delete(key)));
  made.set(key, all);
  if (made.size > 12) made.delete(made.keys().next().value!);
  return all;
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

/** Stop talking, and drop what hasn't been made yet. */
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
  const dropped = queue;
  queue = [];
  dropped.forEach((j) => j.done({ id: 0, error: "stopped" }));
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

/** Say it. The one place a voice provider matters: another one gets its sentences here. Starts as soon as the first piece is made and makes the rest meanwhile. */
export async function sayNaturally(text: string, voice: InterviewerVoice, pace: number, onStart: () => void): Promise<NaturalEnd> {
  stopVoice();
  const mine = turn;
  const c = audio();
  const open = allowed(c);
  let started = false;
  try {
    const list = await sentences(text, voice, pace);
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
