// Who speaks in a spoken AI interview, and the settings admin has for it
// (Interview settings → Conversation mode). Client-safe.
//
// Two kinds of provider. "device": the voice is made in the browser
// (components/mock-interviews/talk/natural-voice.ts). "service": a paid company
// makes it and our server fetches it (voice-service.ts). To add another service:
// an entry here, its voices below, and its call in voice-service.ts.

export interface VoiceProvider {
  id: string;
  /** Only admins see this. Candidates see a first name and nothing else. */
  name: string;
  about: string;
  where: "device" | "service";
  /** The pace settings as this provider's own speeds. Each one's 1 is a different speed. */
  speeds: Record<PaceId, number>;
  /** The voices ticked when admin switches to it, the first one picked to begin with. */
  starts: string[];
  /** Services only: the price to begin with, in paise per 1,000 characters, before GST. */
  pricePer1kPaise?: number;
  /** It's built. The rest show as "Not connected yet". */
  ready: boolean;
  warning?: string;
}

export const VOICE_PROVIDERS: VoiceProvider[] = [
  {
    id: "goonj",
    name: "goonj",
    about: "Free. The voice is made on the candidate's own computer, after one download of about 135 MB.",
    where: "device",
    speeds: { slower: 1.15, normal: 1.3, faster: 1.45, fastest: 1.6 },
    starts: ["divya", "sameer"],
    ready: true,
    // scripts/voice/README.md
    warning:
      "Settle the license before customers hear these voices: the model's maker trained it on audio from ElevenLabs and Fish Audio, whose terms may not allow that in a paid product.",
  },
  {
    id: "sarvam",
    name: "Sarvam",
    about: "Paid by the character, about ₹6 to ₹8 for 15 minutes with GST. Nothing to download, and it answers faster.",
    where: "service",
    speeds: { slower: 0.9, normal: 1, faster: 1.15, fastest: 1.3 },
    starts: ["zarina", "shubh"],
    pricePer1kPaise: 200,
    ready: true,
    warning:
      "Before candidates use these voices, opt out of training in your Sarvam account settings. Otherwise Sarvam may use what the interviewer says to train its models, and questions can mention a resume. Also ask Sarvam to confirm that Bulbul v4 Flash may be used in a paid product: its license page only names v3.",
  },
];

export interface InterviewerVoice {
  id: string;
  provider: string;
  name: string;
  who: "woman" | "man";
  /** Device voices: the voice file in public/voice. */
  file?: string;
  /** Service voices: what the service calls it. */
  service?: { model: string; speaker: string };
}

const goonj = (name: string, who: InterviewerVoice["who"]): InterviewerVoice => ({ id: name.toLowerCase(), provider: "goonj", name, who, file: `${name.toLowerCase()}.bin` });

const sarvam = (name: string, who: InterviewerVoice["who"], style: string, id = name.toLowerCase()): InterviewerVoice => ({
  id,
  provider: "sarvam",
  name,
  who,
  service: { model: "bulbul:v4-flash", speaker: `${name.toLowerCase()}_en_${style}` },
});

/** The owner picked by ear: Divya and Sameer (December 12, 2026), Zarina and Shubh (December 13). */
export const INTERVIEWER_VOICES: InterviewerVoice[] = [
  goonj("Divya", "woman"),
  goonj("Ananya", "woman"),
  goonj("Nisha", "woman"),
  goonj("Priya", "woman"),
  goonj("Tara", "woman"),
  goonj("Sameer", "man"),
  goonj("Aman", "man"),
  goonj("Arjun", "man"),
  goonj("Dev", "man"),
  goonj("Kabir", "man"),
  sarvam("Zarina", "woman", "conversation"),
  sarvam("Simran", "woman", "customer"),
  sarvam("Ishita", "woman", "customer"),
  sarvam("Neha", "woman", "customer"),
  sarvam("Roopa", "woman", "conversational"),
  sarvam("Shalini", "woman", "customer"),
  sarvam("Sanchita", "woman", "insurance"),
  sarvam("Aparna", "woman", "companion"),
  sarvam("Shubh", "man", "numbers"),
  sarvam("Dev", "man", "conversational", "dev-sarvam"),
  sarvam("Deven", "man", "conversation"),
  sarvam("Kalpit", "man", "edtech"),
  sarvam("Rohan", "man", "recovery"),
  sarvam("Sunny", "man", "social"),
];

export const interviewerVoice = (id: string | null | undefined) => INTERVIEWER_VOICES.find((v) => v.id === id);

/** What a sample says: a hello on the prep page, a question in Interview settings. */
export type SampleKind = "hello" | "question";
export const sampleText = (v: Pick<InterviewerVoice, "name">, kind: SampleKind) =>
  `Hi, I'm ${v.name}. It's nice to meet you. ${
    kind === "hello"
      ? "If you can hear me clearly, we're ready to start. Shall we?"
      : "Three teams and twenty-two engineers is a lot to keep in step. What would you do differently if you started that project again?"
  }`;

/** How fast they speak, for every provider (its own speeds are in VOICE_PROVIDERS). */
export const PACES = [
  { id: "slower", label: "Slower" },
  { id: "normal", label: "Normal" },
  { id: "faster", label: "Faster" },
  { id: "fastest", label: "Fastest" },
] as const;
export type PaceId = (typeof PACES)[number]["id"];
export const paceOf = (id: string | null | undefined) => PACES.find((p) => p.id === id) ?? PACES[1];
export const speedOf = (provider: string, pace: string | null | undefined) => VOICE_PROVIDERS.find((p) => p.id === provider)?.speeds[paceOf(pace).id] ?? 1;

/** A service's key and price, for admin: never the key itself. */
export interface VoiceKeyStatus {
  last4: string | null;
  pricePer1kPaise: number;
}

/** Seconds: the fewest and the most admin can set. */
export const SILENCE_RANGE = [2, 10] as const;
export const COUNTDOWN_RANGE = [0, 5] as const;

/** Interview settings → Conversation mode. */
export interface TalkSettings {
  /** Off: interviews are typed. */
  on: boolean;
  provider: string;
  /** The voices candidates can pick from. */
  voices: string[];
  /** The one picked to begin with. */
  defaultVoice: string;
  pace: PaceId;
  /** Quiet before the countdown to sending. */
  silenceSec: number;
  countdownSec: number;
}

export const TALK_DEFAULTS: TalkSettings = { on: false, provider: "goonj", voices: ["divya", "sameer"], defaultVoice: "divya", pace: "normal", silenceSec: 4, countdownSec: 3 };

/** What a candidate's screens need. Null when interviews are typed. */
export interface TalkConfig {
  voices: InterviewerVoice[];
  defaultVoice: string;
  speed: number;
  silenceMs: number;
  countdown: number;
}

export function talkConfig(t: TalkSettings): TalkConfig | null {
  if (!t.on) return null;
  const ready = VOICE_PROVIDERS.some((p) => p.id === t.provider && p.ready);
  // With nothing to offer it still talks, in the browser's own voice.
  const voices = ready ? INTERVIEWER_VOICES.filter((v) => v.provider === t.provider && t.voices.includes(v.id)) : [];
  return {
    voices,
    defaultVoice: voices.some((v) => v.id === t.defaultVoice) ? t.defaultVoice : (voices[0]?.id ?? ""),
    speed: speedOf(t.provider, t.pace),
    silenceMs: t.silenceSec * 1000,
    countdown: t.countdownSec,
  };
}

/** Where the files live. The version is in the path, so browsers can keep them for good. */
export const VOICE_PATH = "/voice/v2";
export const VOICE_MODEL = `${VOICE_PATH}/model.onnx`;
/** For the progress shown while it loads the first time. */
export const VOICE_MODEL_BYTES = 118055640;

/** One sentence ready to be spoken. */
export interface SpokenSentence {
  /** The model's sound codes. */
  tokens: number[];
  /** Seconds of quiet after it. */
  pause: number;
}
