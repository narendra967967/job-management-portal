import "server-only";

import { bitrateApplies, TOP_STREAM_RATE, type AnySound, type GnaniSound, type MurfSound, type VoiceProviderId, type VoiceSound } from "./voices";

// One call to each voice service: text in, a sound file out. Trying again, the next
// service and the costs are voice-service.ts's job.

export class VoiceError extends Error {
  constructor(public status: number) {
    super(`voice service ${status}`);
  }
}

type Ask = (key: string, text: string, voice: { model: string; speaker: string }, sound: AnySound, signal: AbortSignal) => Promise<Buffer>;

async function post(url: string, headers: Record<string, string>, body: object, signal: AbortSignal): Promise<Response> {
  const r = await fetch(url, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(body), signal });
  if (!r.ok) throw new VoiceError(r.status);
  return r;
}

async function soundFile(r: Response): Promise<Buffer> {
  const audio = Buffer.from(await r.arrayBuffer());
  if (!audio.length) throw new VoiceError(502);
  return audio;
}

const SARVAM_URL = "https://api.sarvam.ai/text-to-speech";

const sarvam: Ask = async (key, text, voice, anySound, signal) => {
  const sound = anySound as VoiceSound;
  // Only its streaming address sets a bitrate, and only its usual one goes above 24k.
  const streamed = sound.rate <= TOP_STREAM_RATE;
  const r = await post(
    streamed ? `${SARVAM_URL}/stream` : SARVAM_URL,
    { "api-subscription-key": key },
    {
      text,
      target_language_code: "en-IN",
      model: voice.model,
      speaker: voice.speaker,
      pace: sound.pace,
      loudness: sound.loudness,
      pitch: sound.pitch,
      speech_sample_rate: sound.rate,
      output_audio_codec: sound.codec,
      ...(bitrateApplies(sound) && { output_audio_bitrate: sound.bitrate }),
      enable_preprocessing: true,
    },
    signal,
  );
  if (streamed) return soundFile(r);
  const { audios } = (await r.json()) as { audios?: string[] };
  if (!audios?.[0]) throw new VoiceError(502);
  return Buffer.from(audios[0], "base64");
};

/** Its address in India: the interviewer's words stay in the country, and it starts sooner. */
const murf: Ask = async (key, text, voice, anySound, signal) => {
  const { rate, pitch } = anySound as MurfSound;
  return soundFile(
    await post(
      "https://in.api.murf.ai/v1/speech/stream",
      { "api-key": key },
      { text, voiceId: voice.speaker, model: voice.model, locale: "en-IN", style: "Conversational", format: "MP3", sampleRate: 24000, channelType: "MONO", rate, pitch },
      signal,
    ),
  );
};

/** The only speeds each model takes, as its own errors say (December 20, 2026). */
const GNANI_SPEED: Record<string, Record<GnaniSound["speed"], number>> = {
  "timbre-v3.0": { slower: 0.8, normal: 1, faster: 1.2 },
  "timbre-v2.5": { slower: 0.85, normal: 1, faster: 1.15 },
};

const gnani: Ask = async (key, text, voice, anySound, signal) => {
  const speed = GNANI_SPEED[voice.model]?.[(anySound as GnaniSound).speed] ?? 1;
  const r = await post(
    "https://api.vachana.ai/api/v1/tts/inference",
    { "X-API-Key-ID": key },
    { text, voice: voice.speaker, model: voice.model, language: "en-IN", speed, audio_config: { container: "mp3", sample_rate: 24000, bitrate: "128k" } },
    signal,
  );
  // It can answer 200 with an error in JSON.
  if (!r.headers.get("content-type")?.startsWith("audio/")) throw new VoiceError(502);
  return soundFile(r);
};

export const VOICE_ASKS: Record<VoiceProviderId, Ask> = { sarvam, murf, gnani };
