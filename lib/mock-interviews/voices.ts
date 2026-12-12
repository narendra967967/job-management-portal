// Who speaks in a spoken AI interview, and the settings admin has for it
// (Interview settings → Conversation mode). Client-safe.
//
// To add a provider: an entry here, its voices below, and a way to say a sentence
// with it in components/mock-interviews/talk/natural-voice.ts (sayNaturally).
// Nothing else depends on which one is used.

export interface VoiceProvider {
  id: string;
  /** Only admins see this. Candidates see a first name and nothing else. */
  name: string;
  about: string;
  /** It's built. The rest show as "Not connected yet". */
  ready: boolean;
  warning?: string;
}

export const VOICE_PROVIDERS: VoiceProvider[] = [
  {
    id: "goonj",
    name: "goonj",
    about: "Free. The voice is made on the candidate's own computer, after one download of about 135 MB.",
    ready: true,
    // scripts/voice/README.md
    warning:
      "Settle the license before customers hear these voices: the model's maker trained it on audio from ElevenLabs and Fish Audio, whose terms may not allow that in a paid product.",
  },
  { id: "sarvam", name: "Sarvam", about: "A paid service with Indian voices. Needs an API key and a cost per interview.", ready: false },
];

export interface InterviewerVoice {
  id: string;
  provider: string;
  name: string;
  who: "woman" | "man";
  /** The voice file in public/voice. */
  file: string;
}

const goonj = (name: string, who: InterviewerVoice["who"]): InterviewerVoice => ({ id: name.toLowerCase(), provider: "goonj", name, who, file: `${name.toLowerCase()}.bin` });

/** The owner picked Divya and Sameer by ear (December 12, 2026). */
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
];

export const interviewerVoice = (id: string | null | undefined) => INTERVIEWER_VOICES.find((v) => v.id === id);

/** How fast they speak. 1 is the model's own pace, too slow for a conversation; the owner chose 1.3 as the usual one. */
export const PACES = [
  { id: "slower", label: "Slower", speed: 1.15 },
  { id: "normal", label: "Normal", speed: 1.3 },
  { id: "faster", label: "Faster", speed: 1.45 },
  { id: "fastest", label: "Fastest", speed: 1.6 },
] as const;
export type PaceId = (typeof PACES)[number]["id"];
export const paceOf = (id: string | null | undefined) => PACES.find((p) => p.id === id) ?? PACES[1];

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
    speed: paceOf(t.pace).speed,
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
