// Who speaks in a spoken AI interview, and the settings admin has for it
// (Interview settings → Conversation mode). Client-safe.
//
// Paid companies make the voice and our server fetches it (voice-service.ts). They
// stand in admin's order: an interview gets a voice from the first one that works,
// and the next takes over if that one stops. Candidates don't choose (owner,
// December 20, 2026): the kind of interview can ask for a woman or a man, and the
// voice is picked at random among the ones admin ticked.
//
// To add another company: an entry here, its voices and sound below, its schema in
// voice-sound.ts and its call in voice-service.ts.

export type VoiceProviderId = "murf" | "sarvam" | "gnani";
export type Who = "woman" | "man";

export interface VoiceProvider {
  id: VoiceProviderId;
  /** Only admins see this. Candidates hear a first name and nothing else. */
  name: string;
  about: string;
  /** The voices ticked to begin with. */
  starts: string[];
  /** The price to begin with, in paise per 1,000 characters, before GST. */
  pricePer1kPaise: number;
  /** How many requests it answers at the same time on our account, if it says. More than that wait, or go to the next company. */
  atOnce?: number;
}

/** In the order a new environment starts with: the cheapest first. */
export const VOICE_PROVIDERS: VoiceProvider[] = [
  { id: "murf", name: "Murf", about: "About ₹3 to ₹4 for 15 minutes with GST.", starts: ["anisha", "kavya", "nimisha", "samar", "pranav"], pricePer1kPaise: 93, atOnce: 5 },
  { id: "sarvam", name: "Sarvam", about: "About ₹6 to ₹8 for 15 minutes with GST.", starts: ["zarina", "shubh"], pricePer1kPaise: 200 },
  { id: "gnani", name: "Gnani", about: "About ₹6 to ₹7 for 15 minutes with GST. Speaks for one interview at a time.", starts: ["priya", "sunaina", "shlok"], pricePer1kPaise: 180, atOnce: 1 },
];

export const voiceProvider = (id: string) => VOICE_PROVIDERS.find((p) => p.id === id);
/** For a company's name in a sentence; whatever is stored if it's one we no longer use. */
export const voiceProviderName = (id: string) => voiceProvider(id)?.name ?? id;

/** GST on top of every voice price. */
export const VOICE_GST_PERCENT = 18;

export interface InterviewerVoice {
  id: string;
  provider: VoiceProviderId;
  name: string;
  who: Who;
  /** What the service calls it. */
  service: { model: string; speaker: string };
  /** Brings it to the loudness of Sarvam's voices at 1x, so a change of voice isn't a change of volume. Measured on December 20, 2026. */
  level: number;
}

const sarvam = (name: string, who: Who, style: string): InterviewerVoice => ({
  id: name.toLowerCase(),
  provider: "sarvam",
  name,
  who,
  service: { model: "bulbul:v4-flash", speaker: `${name.toLowerCase()}_en_${style}` },
  level: 1,
});
const murf = (name: string, who: Who, speaker: string, level: number): InterviewerVoice => ({ id: name.toLowerCase(), provider: "murf", name, who, service: { model: "falcon-2.1", speaker }, level });
const gnani = (name: string, who: Who, speaker: string, model: string, level: number): InterviewerVoice => ({ id: name.toLowerCase(), provider: "gnani", name, who, service: { model, speaker }, level });

/** The owner picked Zarina and Shubh by ear (December 13, 2026), and Murf's and Gnani's (December 20, 2026). */
export const INTERVIEWER_VOICES: InterviewerVoice[] = [
  murf("Anisha", "woman", "en-IN-anisha", 1.78),
  murf("Kavya", "woman", "hi-IN-kavya", 1.16),
  murf("Nimisha", "woman", "ml-IN-nimisha", 1.25),
  murf("Samar", "man", "en-IN-samar", 1.02),
  murf("Pranav", "man", "hi-IN-pranav", 1.2),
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
  // Gnani calls this one Priyasharm. The interviewer says the name out loud.
  gnani("Priya", "woman", "Priyasharm", "timbre-v3.0", 2.24),
  gnani("Sunaina", "woman", "Sunaina", "timbre-v3.0", 1.78),
  gnani("Shlok", "man", "Shlok", "timbre-v2.5", 0.66),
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

/** How Sarvam's voices sound: its own settings, its ranges, checked against its API on December 13, 2026. */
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

/** Murf's own speed and pitch, checked against its API on December 20, 2026. It has no loudness, so the browser does that. */
export interface MurfSound {
  rate: number;
  pitch: number;
  loudness: number;
}
/** Gnani only takes a few speeds, different ones for each model. Loudness is the browser's here too. */
export interface GnaniSound {
  speed: "slower" | "normal" | "faster";
  loudness: number;
}
export interface ProviderSounds {
  murf: MurfSound;
  sarvam: VoiceSound;
  gnani: GnaniSound;
}
export type AnySound = ProviderSounds[VoiceProviderId];

export const PROVIDER_SOUNDS: ProviderSounds = {
  murf: { rate: 0, pitch: 0, loudness: 1 },
  sarvam: SOUND_DEFAULTS,
  gnani: { speed: "normal", loudness: 1 },
};
export const MURF_RANGES = { rate: [-50, 50, 1], pitch: [-50, 50, 1] } as const;
/** The same scale as Sarvam's loudness. */
export const LOUDNESS_RANGE = SOUND_RANGES.loudness;
export const GNANI_SPEEDS = [
  { id: "slower", label: "Slower" },
  { id: "normal", label: "Normal (default)" },
  { id: "faster", label: "Faster" },
] as const;

/** A service's key and price, for admin: never the key itself. */
export interface VoiceKeyStatus {
  last4: string | null;
  pricePer1kPaise: number;
  /** It isn't working now: why (as ai_usage_log.error). */
  failing: string | null;
}

/** Seconds: the fewest and the most admin can set. */
export const SILENCE_RANGE = [2, 10] as const;
export const COUNTDOWN_RANGE = [0, 5] as const;

/** One company's place in the order, and what it offers. */
export type VoiceServiceSettings = {
  [P in VoiceProviderId]: { id: P; on: boolean; /** Voice ids interviews can get. */ voices: string[]; sound: ProviderSounds[P] };
}[VoiceProviderId];

/** Interview settings → Conversation mode. */
export interface TalkSettings {
  /** Off: interviews are typed. */
  on: boolean;
  /** Every company, in the order they're tried. */
  services: VoiceServiceSettings[];
  /** Kinds of interview that always get a woman's or a man's voice. The rest get either. */
  interviewers: Record<string, Who>;
  /** Quiet before the countdown to sending. */
  silenceSec: number;
  countdownSec: number;
}

/** A company as it starts. Only Sarvam is on: Murf and Gnani wait for admin. */
export function startService(id: VoiceProviderId): VoiceServiceSettings {
  return { id, on: id === "sarvam", voices: voiceProvider(id)!.starts, sound: PROVIDER_SOUNDS[id] } as VoiceServiceSettings;
}

export const TALK_DEFAULTS: TalkSettings = { on: false, services: VOICE_PROVIDERS.map((p) => startService(p.id)), interviewers: {}, silenceSec: 4, countdownSec: 3 };

export const activeServices = (t: Pick<TalkSettings, "services">) => t.services.filter((s) => s.on);
/** The voices ticked for a company, in the list's own order. */
export const offeredVoices = (s: VoiceServiceSettings, who?: Who) => INTERVIEWER_VOICES.filter((v) => v.provider === s.id && s.voices.includes(v.id) && (!who || v.who === who));
/** Why a company can't be switched on as it is. Its key is checked apart. */
export const serviceError = (s: VoiceServiceSettings): string | undefined =>
  !offeredVoices(s, "woman").length || !offeredVoices(s, "man").length ? `Tick at least one woman and one man for ${voiceProviderName(s.id)}.` : undefined;

/** What a candidate's screens need. Null when interviews are typed. Never who speaks or which company makes it. */
export interface TalkConfig {
  /** A company makes the voice. False: the browser's own voice speaks. */
  service: boolean;
  /** For the browser's own voice, when it has to take over. */
  speed: number;
  silenceMs: number;
  countdown: number;
}

export function talkConfig(t: TalkSettings): TalkConfig | null {
  if (!t.on) return null;
  return {
    // With nothing on, it still talks, in the browser's own voice.
    service: activeServices(t).length > 0,
    speed: t.services.find((s) => s.id === "sarvam")?.sound.pace ?? 1,
    silenceMs: t.silenceSec * 1000,
    countdown: t.countdownSec,
  };
}
