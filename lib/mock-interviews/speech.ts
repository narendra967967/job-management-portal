import "server-only";

import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { phonemize } from "phonemizer";
import type { SpokenSentence } from "./voices";

// Turns what the interviewer says into sounds for the voice model. The voice
// itself runs in the browser; this step stays on the server because the word
// list is big and eSpeak NG (GPL, for words not in it) is something we run but
// never hand out.
//
// The Indian accent is in the voices, not here: they were trained on these
// American sounds from misaki (Apache 2.0), so anything else makes them worse.
// data/words-en.tsv.gz is misaki's dictionary; scripts/voice/README.md says how
// it was made.

/** The model's alphabet (Kokoro 82M v1.0 tokenizer). */
const VOCAB: Record<string, number> = {";":1,":":2,",":3,".":4,"!":5,"?":6,"—":9,"…":10,"\"":11,"(":12,")":13,"“":14,"”":15," ":16,"̃":17,"ʣ":18,"ʥ":19,"ʦ":20,"ʨ":21,"ᵝ":22,"ꭧ":23,"A":24,"I":25,"O":31,"Q":33,"S":35,"T":36,"W":39,"Y":41,"ᵊ":42,"a":43,"b":44,"c":45,"d":46,"e":47,"f":48,"h":50,"i":51,"j":52,"k":53,"l":54,"m":55,"n":56,"o":57,"p":58,"q":59,"r":60,"s":61,"t":62,"u":63,"v":64,"w":65,"x":66,"y":67,"z":68,"ɑ":69,"ɐ":70,"ɒ":71,"æ":72,"β":75,"ɔ":76,"ɕ":77,"ç":78,"ɖ":80,"ð":81,"ʤ":82,"ə":83,"ɚ":85,"ɛ":86,"ɜ":87,"ɟ":90,"ɡ":92,"ɥ":99,"ɨ":101,"ɪ":102,"ʝ":103,"ɯ":110,"ɰ":111,"ŋ":112,"ɳ":113,"ɲ":114,"ɴ":115,"ø":116,"ɸ":118,"θ":119,"œ":120,"ɹ":123,"ɾ":125,"ɻ":126,"ʁ":128,"ɽ":129,"ʂ":130,"ʃ":131,"ʈ":132,"ʧ":133,"ʊ":135,"ʋ":136,"ʌ":138,"ɣ":139,"ɤ":140,"χ":142,"ʎ":143,"ʒ":147,"ʔ":148,"ˈ":156,"ˌ":157,"ː":158,"ʰ":162,"ʲ":164,"↓":169,"→":171,"↗":172,"↘":173,"ᵻ":177};

let words: Map<string, string> | null = null;
function dictionary(): Map<string, string> {
  if (words) return words;
  const file = path.join(process.cwd(), "lib", "mock-interviews", "data", "words-en.tsv.gz");
  words = new Map(
    gunzipSync(readFileSync(file))
      .toString("utf8")
      .split("\n")
      .map((l) => l.split("\t") as [string, string]),
  );
  return words;
}

/* ---------------- text people write → words people say ---------------- */

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "  twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

/** 1250000 → "twelve lakh fifty thousand", the way it's said in India. */
export function numberWords(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : "");
  for (const [size, name] of [[10_000_000, "crore"], [100_000, "lakh"], [1_000, "thousand"], [100, "hundred"]] as const) {
    if (n >= size) return `${numberWords(Math.floor(n / size))} ${name}${n % size ? ` ${name === "hundred" ? "and " : ""}${numberWords(n % size)}` : ""}`;
  }
  return String(n);
}

const SAY: [RegExp, string][] = [
  [/\bCI\/CD\b/gi, "CI CD"],
  [/\be\.g\.,?/gi, "for example"],
  [/\bi\.e\.,?/gi, "that is"],
  [/\betc\./gi, "etcetera"],
  [/\bvs\.?(?=\s)/gi, "versus"],
  [/(\w)\/(\w)/g, "$1 or $2"],
  [/&/g, " and "],
  [/(\w)\.js\b/gi, "$1 JS"],
  [/\bC\+\+/g, "C plus plus"],
];

function readable(text: string): string {
  let t = text.replace(/[*_#`]/g, "").replace(/[’‘]/g, "'");
  // ₹4 crore → 4 crore rupees; ₹12,50,000 → 1250000 rupees.
  t = t.replace(/(?:₹|\bRs\.?|\bINR)\s?([\d,.]*\d)(\s?(?:crores?|lakhs?|k|thousand|million|billion))?/gi, (_, n: string, unit?: string) => `${n}${unit ? ` ${unit.trim()}` : ""} rupees`);
  for (const [from, to] of SAY) t = t.replace(from, to);
  return t
    .replace(/(\d),(?=\d)/g, "$1")
    .replace(/(\d)\s?[–-]\s?(\d)/g, "$1 to $2")
    .replace(/(\d)\s?%/g, "$1 percent")
    .replace(/(\d+)\.(\d+)/g, (_, a: string, b: string) => `${numberWords(Number(a))} point ${[...b].map((d) => ONES[Number(d)]).join(" ")}`)
    .replace(/\b(19|20)(\d\d)\b(?! (?:rupees|percent))/g, (all, a: string, b: string) => (b === "00" || (a === "20" && b < "10") ? numberWords(Number(all)) : `${numberWords(Number(a))} ${Number(b) < 10 ? `oh ${ONES[Number(b)]}` : numberWords(Number(b))}`))
    .replace(/\d{1,9}/g, (n) => ` ${numberWords(Number(n))} `)
    .replace(/(\p{L})-(\p{L})/gu, "$1 $2")
    .replace(/\s+([.,!?;:])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/* ---------------- words → sounds ---------------- */

/** Said differently in India, or missing from the dictionary. */
const OURS: Record<string, string> = { crore: "kɹˈɔɹ", crores: "kɹˈɔɹz", lakh: "lˈɑk", lakhs: "lˈɑks", "résumé": "ɹˈɛzəmˌA", resume: "ɹˈɛzəmˌA", resumes: "ɹˈɛzəmˌAz", aws: "ˌAdˌʌbᵊljuˈɛs", saas: "sˈæs", infosys: "ˈɪnfOsˌɪs", ninety: "nˈInti", affect: "əfˈɛkt", affects: "əfˈɛkts", "résumés": "ɹˈɛzəmˌAz" };

const VOWEL = /^[ˈˌ]?[AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻ]/;
const flapped = /[AIOWYiuæɑəɛɪɹʊʌ]/;

const s = (p: string) => p + (/[ptkfθ]$/.test(p) ? "s" : /[szʃʒʧʤ]$/.test(p) ? "ᵻz" : "z");
const ed = (p: string) => (/[pkfθʃsʧ]$/.test(p) ? `${p}t` : p.endsWith("d") ? `${p}ᵻd` : !p.endsWith("t") ? `${p}d` : flapped.test(p.at(-2) ?? "") ? `${p.slice(0, -1)}ɾᵻd` : `${p}ᵻd`);
const ing = (p: string) => (p.endsWith("t") && flapped.test(p.at(-2) ?? "") ? `${p.slice(0, -1)}ɾɪŋ` : `${p}ɪŋ`);

/** The dictionary, then its plurals, past tenses and -ing forms, as misaki does. */
function known(w: string): string | undefined {
  const d = dictionary();
  const hit = d.get(w) ?? d.get(w.toLowerCase());
  if (hit) return hit;
  const l = w.toLowerCase();
  const of = (stem: string, f: (p: string) => string) => {
    const p = d.get(stem);
    return p ? f(p) : undefined;
  };
  if (l.length > 2 && l.endsWith("s") && !l.endsWith("ss")) {
    const p = of(l.slice(0, -1), s) ?? (l.endsWith("'s") || l.endsWith("es") ? of(l.slice(0, -2), s) : undefined) ?? (l.endsWith("ies") ? of(`${l.slice(0, -3)}y`, s) : undefined);
    if (p) return p;
  }
  if (l.length > 3 && l.endsWith("d")) {
    const p = of(l.slice(0, -1), ed) ?? (l.endsWith("ed") ? of(l.slice(0, -2), ed) : undefined);
    if (p) return p;
  }
  if (l.length > 4 && l.endsWith("ing")) {
    return of(l.slice(0, -3), ing) ?? of(`${l.slice(0, -3)}e`, ing) ?? (/([bdgklmnprt])\1ing$/.test(l) ? of(l.slice(0, -4), ing) : undefined);
  }
}

/** QA, UAT: the letters, with the weight on the last. */
function spelled(w: string): string {
  const d = dictionary();
  const all = [...w].map((c) => (d.get(c.toUpperCase()) ?? "").replace(/ˈ/g, "ˌ")).join("");
  const at = all.lastIndexOf("ˌ");
  return at < 0 ? all : `${all.slice(0, at)}ˈ${all.slice(at + 1)}`;
}

/** A word that's in no list (names, products): eSpeak's guess, in misaki's letters. */
async function guessed(w: string): Promise<string> {
  return (await phonemize(w, "en-us"))
    .join(" ")
    .trim()
    .replace(/ʔn̩/g, "ʔn")
    .replace(/aɪ/g, "I")
    .replace(/aʊ/g, "W")
    .replace(/dʒ/g, "ʤ")
    .replace(/eɪ/g, "A")
    .replace(/tʃ/g, "ʧ")
    .replace(/ɔɪ/g, "Y")
    .replace(/oʊ/g, "O")
    .replace(/əl/g, "ᵊl")
    .replace(/ʲ/g, "")
    .replace(/ɚ/g, "əɹ")
    .replace(/r/g, "ɹ")
    .replace(/[xç]/g, "k")
    .replace(/ɐ/g, "ə")
    .replace(/ɬ/g, "l")
    .replace(/ɜːɹ|ɜː/g, "ɜɹ")
    .replace(/ː/g, "")
    .replace(/e/g, "A")
    .replace(/o/g, "ɔ")
    .replace(/ɾ/g, "T")
    .replace(/ʔ/g, "t");
}

async function sounds(sentence: string): Promise<string> {
  const parts = sentence.match(/[\p{L}\p{M}']+|[^\p{L}\p{M}']+/gu) ?? [];
  let out = "";
  // Backwards, because "the", "to" and "a" depend on the sound that follows.
  let next = "";
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i];
    if (!/\p{L}/u.test(part)) {
      out = part.replace(/—|–/g, "—") + out;
      if (/[.,!?;:—]/.test(part)) next = "";
      continue;
    }
    const w = part.replace(/^'+|'+$/g, "");
    const l = w.toLowerCase();
    const vowel = VOWEL.test(next);
    let p: string | undefined = OURS[l];
    if (!p && l === "the") p = next && vowel ? "ði" : "ðə";
    if (!p && l === "to") p = !next ? "tˈu" : vowel ? "tʊ" : "tə";
    if (!p && l === "a") p = "ɐ";
    if (!p && l === "an") p = "ɐn";
    if (!p && w === "I") p = "ˌI";
    if (!p && l === "used" && /^ to$/i.test(parts.slice(i + 1, i + 3).join(""))) p = "jˈust";
    if (w === "REST") p = "ɹˈɛst";
    if (!p && /^\p{Lu}{2,5}s$/u.test(w)) p = s(spelled(w.slice(0, -1)));
    const capitals = w.length > 1 && w.length < 6 && w === w.toUpperCase() && /^\p{Lu}+$/u.test(w);
    if (!p && capitals && !dictionary().has(w)) p = spelled(w);
    p ??= known(w) ?? (await guessed(w));
    next = p;
    out = p + out;
  }
  // The voices learned these two letters for the quick American t and the caught one.
  return out.replace(/ɾ/g, "T").replace(/ʔ/g, "t").replace(/\s+/g, " ").trim();
}

/* ---------------- pieces ---------------- */

/** The longest a piece can be for the voice to start quickly and stay steady. */
const MAX_LETTERS = 170;

/** Sentences, with a long one split at a comma. The first piece is shorter, so the voice starts soon. */
export function spokenPieces(text: string): { text: string; pause: number }[] {
  const out: { text: string; pause: number }[] = [];
  for (const sentence of text.split(/(?<=[.!?…]["')\]]?) /)) {
    let rest = sentence.trim();
    for (;;) {
      const limit = out.length ? MAX_LETTERS : 55;
      if (rest.length <= limit) break;
      const marks = [...rest.matchAll(/[,;:—] /g)].map((m) => m.index + 1).filter((n) => n >= 14 && rest.length - n >= 14);
      const cut = marks.filter((n) => n <= limit).at(-1) ?? (rest.length > MAX_LETTERS ? rest.lastIndexOf(" ", MAX_LETTERS) : -1);
      if (cut <= 0) break;
      out.push({ text: rest.slice(0, cut).trim(), pause: 0.12 });
      rest = rest.slice(cut).trim();
    }
    if (rest) out.push({ text: rest, pause: 0.38 });
  }
  return out;
}

/** For the checks: the sounds of a text as written. */
export const soundsOf = (text: string) => sounds(readable(text));

/** What to say, as sounds. */
export async function toSpeech(text: string): Promise<SpokenSentence[]> {
  const out: SpokenSentence[] = [];
  for (const p of spokenPieces(readable(text))) {
    const tokens = [...(await sounds(p.text))].flatMap((c) => VOCAB[c] ?? []);
    if (tokens.length) out.push({ tokens: tokens.slice(0, 500), pause: p.pause });
  }
  return out;
}
