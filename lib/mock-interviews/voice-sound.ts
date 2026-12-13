import { z } from "zod";
import { SOUND_BITRATES, SOUND_CODECS, SOUND_DEFAULTS, SOUND_RANGES, SOUND_RATES, soundError, type VoiceSound } from "./voices";

// Interview settings → Conversation mode → Voice settings: checking what admin sends
// and what's stored. Apart from voices.ts so browsers don't load Zod for it.

const among = ([min, max]: readonly [number, number, number], name: string) => z.number().min(min, `${name} can't be below ${min}.`).max(max, `${name} can't be above ${max}.`);

export const soundSchema = z
  .object({
    pace: among(SOUND_RANGES.pace, "Pace"),
    loudness: among(SOUND_RANGES.loudness, "Loudness"),
    pitch: among(SOUND_RANGES.pitch, "Pitch"),
    rate: z.number().refine((r) => SOUND_RATES.some((x) => x.id === r), "Pick a sample rate from the list."),
    codec: z.enum(SOUND_CODECS.map((c) => c.id) as [VoiceSound["codec"], ...VoiceSound["codec"][]]),
    bitrate: z.enum(SOUND_BITRATES.map((b) => b.id) as [VoiceSound["bitrate"], ...VoiceSound["bitrate"][]]),
  })
  .superRefine((s, ctx) => {
    const error = soundError(s);
    if (error) ctx.addIssue({ code: "custom", message: error });
  });

export function storedSound(v: unknown): VoiceSound {
  const r = soundSchema.safeParse({ ...SOUND_DEFAULTS, ...(v && typeof v === "object" ? v : {}) });
  return r.success ? r.data : SOUND_DEFAULTS;
}
