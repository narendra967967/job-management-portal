// Makes public/voice/v2, the interviewer's voice (not in git: about 135 MB).
//
//   npm run voice        needs Docker; about 2 minutes, longer the first time
//
// Fetches goonj 1 82M at a pinned revision, checks it, converts it in a container
// with no network, and copies the runtime that plays it. See README.md first: the
// model isn't cleared for release.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = process.cwd();
const HERE = path.join(ROOT, "scripts", "voice");
const OUT = path.join(ROOT, "public", "voice", "v2");
const REPO = "https://huggingface.co/BH-Builds/goonj-1-82M/resolve/7056ccc";
const VOICES = ["divya", "ananya", "nisha", "priya", "tara", "sameer", "aman", "arjun", "dev", "kabir"];
const FILES = [
  ["kokoro_hindi_final.pth", "model.pth", "beb3b2c31a2339a150bcb7faeb456c2861e0a738906cd816a28c0a448960d154"],
  ["config.json", "config.json", "5abb01e2403b072bf03d04fde160443e209d7a0dad49a423be15196b9b43c17f"],
  ["voices/en_ananya.pt", "en_ananya.pt", "8c31ff3422c8c49bdabd0f2b4dbf88eb78bf54e91ac537c34de749893040c740"],
  ["voices/en_divya.pt", "en_divya.pt", "bcb297521e1d3b350b731a9370867730bf90af9e6ae3b07042a848c727910502"],
  ["voices/en_nisha.pt", "en_nisha.pt", "ec8516af9719b34052eeb6533b6e0f5a09f0ae26cfa7586835bdd87e69dc62b6"],
  ["voices/en_priya.pt", "en_priya.pt", "4e24424f158d129f2e91a998973980a32921cbaacc5459084c81732852a56d5e"],
  ["voices/en_tara.pt", "en_tara.pt", "fbfc5fa9f9ab1e796c10c166ea92153e1e2085c9a07e1413789cb8983135e84b"],
  ["voices/en_aman.pt", "en_aman.pt", "0e82f0381630eee80f6f40f6566d43e583e1a4333cd72bb9b4b3d1f1f22ead14"],
  ["voices/en_arjun.pt", "en_arjun.pt", "61ce0a26cf138262a879bb40943b3f227bdbaedfdcf899f90415d6df546ff160"],
  ["voices/en_dev.pt", "en_dev.pt", "a39a001f2c9113460d887203c6c4fbcb585080811d6540d90a0a73844500608d"],
  ["voices/en_kabir.pt", "en_kabir.pt", "0497238365b4307e1ecfafaaf4287ac35487d66e3711740314220d939b1d8604"],
  ["voices/en_sameer.pt", "en_sameer.pt", "95d4b1dc53a4fc6aec188df7b53160a336424e8dc50fa2e81fc00f1ab4072be2"],
];
const RUNTIME = ["ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"];

const done = ["model.onnx", ...VOICES.map((v) => `${v}.bin`)].every((f) => existsSync(path.join(OUT, f)));
mkdirSync(OUT, { recursive: true });
if (done && !process.argv.includes("--again")) console.log("The voice is already there (--again makes it anew).");
else {
  const work = mkdtempSync(path.join(os.tmpdir(), "jobtiva-voice-"));
  mkdirSync(path.join(work, "in"));
  for (const [from, to, want] of FILES) {
    const r = await fetch(`${REPO}/${from}`);
    if (!r.ok) throw new Error(`${from}: ${r.status}`);
    const b = Buffer.from(await r.arrayBuffer());
    if (createHash("sha256").update(b).digest("hex") !== want) throw new Error(`${from}: not the file we expect`);
    writeFileSync(path.join(work, "in", to), b);
    console.log(`fetched ${to}`);
  }
  copyFileSync(path.join(HERE, "convert.py"), path.join(work, "convert.py"));
  execFileSync("docker", ["build", "-q", "-t", "jobtiva-voice", HERE], { stdio: "inherit" });
  execFileSync("docker", ["run", "--rm", "--network", "none", "--memory", "8g", "-v", `${work}:/w`, "-w", "/w", "jobtiva-voice", "python", "convert.py", ...VOICES], { stdio: ["ignore", "inherit", "ignore"] });
  for (const f of ["model.onnx", ...VOICES.map((v) => `${v}.bin`)]) writeFileSync(path.join(OUT, f), readFileSync(path.join(work, "out", f)));
  rmSync(work, { recursive: true, force: true });
}
for (const f of RUNTIME) copyFileSync(path.join(ROOT, "node_modules", "onnxruntime-web", "dist", f), path.join(OUT, f));
console.log(`Ready in ${path.relative(ROOT, OUT)}`);
