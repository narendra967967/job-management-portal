import { z } from "zod";
import {
  GNANI_SPEEDS,
  INTERVIEWER_VOICES,
  LOUDNESS_RANGE,
  MURF_RANGES,
  PROVIDER_SOUNDS,
  SOUND_BITRATES,
  SOUND_CODECS,
  SOUND_RANGES,
  SOUND_RATES,
  soundError,
  startService,
  VOICE_PROVIDERS,
  type AnySound,
  type GnaniSound,
  type VoiceProviderId,
  type VoiceServiceSettings,
  type VoiceSound,
} from "./voices";

// Interview settings → Conversation mode → each company's voices and sound: checking
// what admin sends and what's stored. Apart from voices.ts so browsers don't load Zod for it.

const among = ([min, max]: readonly [number, number, number], name: string) => z.number().min(min, `${name} can't be below ${min}.`).max(max, `${name} can't be above ${max}.`);

const SOUND_SCHEMAS = {
  sarvam: z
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
    }),
  murf: z.object({
    rate: among(MURF_RANGES.rate, "Speed").int("Speed: whole numbers only."),
    pitch: among(MURF_RANGES.pitch, "Pitch").int("Pitch: whole numbers only."),
    loudness: among(LOUDNESS_RANGE, "Loudness"),
  }),
  gnani: z.object({
    speed: z.enum(GNANI_SPEEDS.map((s) => s.id) as [GnaniSound["speed"], ...GnaniSound["speed"][]]),
    loudness: among(LOUDNESS_RANGE, "Loudness"),
  }),
} satisfies Record<VoiceProviderId, z.ZodType<AnySound>>;

/** A sound admin sends for one company, or why it can't be used. */
export function parseSound(provider: VoiceProviderId, v: unknown): { ok: true; sound: AnySound } | { ok: false; error: string } {
  const r = SOUND_SCHEMAS[provider].safeParse(v);
  return r.success ? { ok: true, sound: r.data } : { ok: false, error: r.error.issues[0]?.message ?? "Check the voice settings." };
}

const base = z.object({ id: z.enum(VOICE_PROVIDERS.map((p) => p.id) as [VoiceProviderId, ...VoiceProviderId[]], "That voice service isn't connected."), on: z.boolean(), voices: z.array(z.string().max(40)).max(50), sound: z.unknown() });

/** Every company exactly once, in admin's order, each with its own voices and sound. */
export const servicesSchema = z
  .array(base)
  .length(VOICE_PROVIDERS.length, "Every voice service must be in the order once.")
  .superRefine((list, ctx) => {
    if (new Set(list.map((s) => s.id)).size !== list.length) ctx.addIssue({ code: "custom", message: "Every voice service must be in the order once." });
    for (const s of list) {
      const p = parseSound(s.id, s.sound);
      if (!p.ok) ctx.addIssue({ code: "custom", message: p.error });
      if (!s.voices.every((id) => INTERVIEWER_VOICES.some((v) => v.id === id && v.provider === s.id))) ctx.addIssue({ code: "custom", message: "One of those voices doesn't belong to its service." });
    }
  })
  .transform((list) =>
    list.map((s) => {
      const p = parseSound(s.id, s.sound);
      return { id: s.id, on: s.on, voices: [...new Set(s.voices)], sound: p.ok ? p.sound : PROVIDER_SOUNDS[s.id] } as VoiceServiceSettings;
    }),
  );

/** What's stored, made whole: a company added since joins at the end, switched off, and odd values fall back to the defaults. */
export function storedServices(v: unknown): VoiceServiceSettings[] {
  const list = (Array.isArray(v) ? v : []).flatMap((x): VoiceServiceSettings[] => {
    const id = VOICE_PROVIDERS.find((p) => p.id === x?.id)?.id;
    if (!id) return [];
    const sound = parseSound(id, { ...PROVIDER_SOUNDS[id], ...(x.sound && typeof x.sound === "object" ? x.sound : {}) });
    const voices = (Array.isArray(x.voices) ? x.voices : []).filter((n: unknown) => INTERVIEWER_VOICES.some((i) => i.id === n && i.provider === id));
    return [{ id, on: x.on === true, voices, sound: sound.ok ? sound.sound : PROVIDER_SOUNDS[id] } as VoiceServiceSettings];
  });
  const seen = list.filter((s, i) => list.findIndex((o) => o.id === s.id) === i);
  return [...seen, ...VOICE_PROVIDERS.filter((p) => !seen.some((s) => s.id === p.id)).map((p) => (list.length ? { ...startService(p.id), on: false } : startService(p.id)))];
}
