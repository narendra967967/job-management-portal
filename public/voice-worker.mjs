// Makes the interviewer's voice, on the candidate's own computer and off the
// main thread so the page stays smooth. Started by
// components/mock-interviews/talk/natural-voice.ts. Plain JavaScript served as
// it is: the model runtime loads its own WebAssembly, which bundlers trip over.

import * as ort from "/voice/v2/ort.wasm.min.mjs";

let session;
let styles = {};

async function load({ model, path, threads = 4 }) {
  ort.env.wasm.wasmPaths = path + "/";
  // Several cores where the browser allows it (voice-frame.html), leaving some for the page.
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(threads, Math.floor((navigator.hardwareConcurrency || 2) / 2))) : 1;
  ort.env.logLevel = "error";
  session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
}

async function style(url) {
  styles[url] ??= fetch(url).then(async (r) => {
    if (!r.ok) throw new Error("voice " + r.status);
    return new Float32Array(await r.arrayBuffer());
  });
  return styles[url];
}

/** Cut the quiet at both ends; the pauses between sentences are ours to choose. */
function trim(a, peak) {
  const loud = peak * 0.018;
  let from = 0;
  let to = a.length - 1;
  while (from < to && Math.abs(a[from]) < loud) from++;
  while (to > from && Math.abs(a[to]) < loud) to--;
  return a.slice(Math.max(0, from - 480), Math.min(a.length, to + 1200));
}

async function speak({ tokens, voice, speed }) {
  const all = await style(voice);
  // The voice has a style for each length of sentence.
  const at = Math.min(tokens.length - 1, all.length / 256 - 1) * 256;
  const out = await session.run({
    input_ids: new ort.Tensor("int64", BigInt64Array.from([0, ...tokens, 0], (n) => BigInt(n)), [1, tokens.length + 2]),
    style: new ort.Tensor("float32", all.slice(at, at + 256), [1, 256]),
    speed: new ort.Tensor("float32", new Float32Array([speed]), [1]),
  });
  const audio = out.waveform.data;
  // A broken result is silence at best and a loud click at worst.
  let peak = 0;
  for (const x of audio) {
    if (x !== x) throw new Error("broken sound");
    peak = Math.max(peak, Math.abs(x));
  }
  if (peak < 0.02) throw new Error("no sound");
  const cut = trim(audio, peak);
  // The voices differ in loudness: bring them all to the same level.
  for (let i = 0; i < cut.length; i++) cut[i] *= 0.85 / peak;
  return cut;
}

/** Where answers go: straight to the page, or through the line voice-frame.mjs handed over. */
let line = self;

async function receive({ data, ports }) {
  if (data.kind === "port") {
    line = ports[0];
    line.onmessage = receive;
    return;
  }
  try {
    if (data.kind === "load") {
      await load(data);
      line.postMessage({ id: data.id });
    } else {
      const audio = await speak(data);
      line.postMessage({ id: data.id, audio }, [audio.buffer]);
    }
  } catch (err) {
    line.postMessage({ id: data.id, error: String(err && err.message ? err.message : err) });
  }
}
self.onmessage = receive;
