// Who speaks in a spoken AI interview, and the settings admin has for it
// (Interview settings → Conversation mode). Client-safe.
//
// A paid company makes the voice and our server fetches it (voice-service.ts). To
// add another: an entry here, its voices below, and its call in voice-service.ts.

export interface VoiceProvider {
  id: string;
  /** Only admins see this. Candidates see a first name and nothing else. */
  name: string;
  about: string;
  /** The voices ticked when admin switches to it, the first one picked to begin with. */
  starts: string[];
  /** The price to begin with, in paise per 1,000 characters, before GST. */
  pricePer1kPaise: number;
  warning?: string;
}

export const VOICE_PROVIDERS: VoiceProvider[] = [
  {
    id: "sarvam",
    name: "Sarvam",
    about: "Paid by the character, about ₹6 to ₹8 for 15 minutes with GST.",
    starts: ["zarina", "shubh"],
    pricePer1kPaise: 200,
    warning:
      "Before candidates use these voices, opt out of training in your Sarvam account settings. Otherwise Sarvam may use what the interviewer says to train its models, and questions can mention a resume. Also ask Sarvam to confirm that Bulbul v4 Flash may be used in a paid product: its license page only names v3.",
  },
];

export interface InterviewerVoice {
  id: string;
  provider: string;
  name: string;
  who: "woman" | "man";
  /** What the service calls it. */
  service: { model: string; speaker: string };
}

const sarvam = (name: string, who: InterviewerVoice["who"], style: string): InterviewerVoice => ({
  id: name.toLowerCase(),
  provider: "sarvam",
  name,
  who,
  service: { model: "bulbul:v4-flash", speaker: `${name.toLowerCase()}_en_${style}` },
});

/** The owner picked Zarina and Shubh by ear (December 13, 2026). */
export const INTERVIEWER_VOICES: InterviewerVoice[] = [
  sarvam("Zarina", "woman", "conversation"),
  sarvam("Simran", "woman", "customer"),
  sarvam("Ishita", "woman", "customer"),
  sarvam("Neha", "woman", "customer"),
  sarvam("Roopa", "woman", "conversational"),
  sarvam("Shalini", "woman", "customer"),
  sarvam("Sanchita", "woman", "insurance"),
  sarvam("Aparna", "woman", "companion"),
  sarvam("Shubh", "man", "numbers"),
  sarvam("Dev", "man", "conversational"),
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

/** How a service's voices sound: Sarvam's own settings, its ranges, checked against its API on December 13, 2026. */
export interface VoiceSound {
  pace: number;
  loudness: number;
  pitch: number;
  /** Samples a second. */
  rate: number;
  codec: "mp3" | "aac" | "opus" | "flac" | "wav";
  bitrate: "32k" | "64k" | "96k" | "128k" | "192k";
}
export const SOUND_DEFAULTS: VoiceSound = { pace: 1, loudness: 1, pitch: 0, rate: 24000, codec: "mp3", bitrate: "128k" };
/** Lowest, highest, step. */
export const SOUND_RANGES = { pace: [0.5, 2, 0.05], loudness: [0.1, 2.5, 0.1], pitch: [-0.5, 0.5, 0.05] } as const;
export const SOUND_RATES = [
  { id: 8000, label: "8k (like a phone call)" },
  { id: 16000, label: "16k" },
  { id: 22050, label: "22.05k" },
  { id: 24000, label: "24k (default)" },
  { id: 32000, label: "32k" },
  { id: 44100, label: "44.1k" },
  { id: 48000, label: "48k (clearest)" },
] as const;
/** Not its linear16, mulaw and alaw: those are for phone systems, and browsers can't play them. */
export const SOUND_CODECS = [
  { id: "mp3", label: "MP3 (default)" },
  { id: "aac", label: "AAC" },
  { id: "opus", label: "Opus" },
  { id: "flac", label: "FLAC (no loss, larger)" },
  { id: "wav", label: "WAV (no loss, largest)" },
] as const;
export const SOUND_BITRATES = [
  { id: "32k", label: "32k" },
  { id: "64k", label: "64k" },
  { id: "96k", label: "96k" },
  { id: "128k", label: "128k (default)" },
  { id: "192k", label: "192k" },
] as const;
/** Above this Sarvam only answers at its usual address, which has no bitrate setting. */
export const TOP_STREAM_RATE = 24000;
export const bitrateApplies = (s: VoiceSound) => s.rate <= TOP_STREAM_RATE && s.codec !== "flac" && s.codec !== "wav";
/** A mix the service refuses, if it is one. */
export const soundError = (s: VoiceSound): string | undefined =>
  s.codec === "opus" && ![8000, 16000, 24000, 48000].includes(s.rate) ? "Opus works at 8k, 16k, 24k or 48k. Pick one of those, or another codec." : undefined;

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
  sound: VoiceSound;
  /** Quiet before the countdown to sending. */
  silenceSec: number;
  countdownSec: number;
}

export const TALK_DEFAULTS: TalkSettings = { on: false, provider: "sarvam", voices: ["zarina", "shubh"], defaultVoice: "zarina", sound: SOUND_DEFAULTS, silenceSec: 4, countdownSec: 3 };

/** What a candidate's screens need. Null when interviews are typed. */
export interface TalkConfig {
  voices: InterviewerVoice[];
  defaultVoice: string;
  /** For the browser's own voice, when it has to take over. */
  speed: number;
  silenceMs: number;
  countdown: number;
}

export function talkConfig(t: TalkSettings): TalkConfig | null {
  if (!t.on) return null;
  // With nothing to offer it still talks, in the browser's own voice.
  const voices = INTERVIEWER_VOICES.filter((v) => v.provider === t.provider && t.voices.includes(v.id));
  return {
    voices,
    defaultVoice: voices.some((v) => v.id === t.defaultVoice) ? t.defaultVoice : (voices[0]?.id ?? ""),
    speed: t.sound.pace,
    silenceMs: t.silenceSec * 1000,
    countdown: t.countdownSec,
  };
}
