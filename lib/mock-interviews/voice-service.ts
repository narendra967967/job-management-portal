import "server-only";

import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiInterviewEvents, aiInterviewMessages, aiInterviews, voiceProviderKeys } from "@/db/schema";
import { onVoiceFailing } from "@/lib/ai-alerts";
import { aiReasonText } from "@/lib/central-ai-model";
import { logAiUsage } from "@/lib/ai-usage";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { bitrateApplies, sampleText, SOUND_DEFAULTS, TOP_STREAM_RATE, VOICE_PROVIDERS, type InterviewerVoice, type SampleKind, type VoiceKeyStatus, type VoiceSound } from "./voices";

// Voices made by a paid service (Sarvam), for spoken AI interviews. The key is
// admin's, encrypted, and never leaves the server, so the browser asks us for the
// sound and we ask the service.
//
// Every character costs money, so nobody can have just any text spoken: only a
// message of their own interview, up to a limit per interview, or one of our
// fixed samples, which is made once and kept.

const SARVAM_URL = "https://api.sarvam.ai/text-to-speech";
/** More than twice what an interviewer says, with room to hear questions again. */
const CHARS_PER_MINUTE = 500;

/* ---------------- the key and the price ---------------- */

export async function voiceKeyStatuses(): Promise<Record<string, VoiceKeyStatus>> {
  const rows = await db.select().from(voiceProviderKeys);
  return Object.fromEntries(
    VOICE_PROVIDERS.map((p) => {
      const r = rows.find((x) => x.provider === p.id);
      return [p.id, { last4: r?.keyLast4 ?? null, pricePer1kPaise: r?.pricePer1kPaise ?? p.pricePer1kPaise }];
    }),
  );
}

export async function hasVoiceKey(provider: string): Promise<boolean> {
  const [r] = await db.select({ last4: voiceProviderKeys.keyLast4 }).from(voiceProviderKeys).where(eq(voiceProviderKeys.provider, provider));
  return !!r?.last4;
}

/** Whether the voice works, for the dashboard: null while it does. */
export async function voiceTrouble(provider: string): Promise<{ reason: string | null } | null> {
  const [r] = await db.select().from(voiceProviderKeys).where(eq(voiceProviderKeys.provider, provider));
  return !r ? { reason: null } : r.failingAt ? { reason: r.failingReason } : null;
}

async function keyOf(provider: string): Promise<{ key: string; pricePer1kPaise: number } | null> {
  const [r] = await db.select().from(voiceProviderKeys).where(eq(voiceProviderKeys.provider, provider));
  return r ? { key: decryptSecret(r.keyCiphertext), pricePer1kPaise: r.pricePer1kPaise } : null;
}

/** Save a key, the price, or both. The key is tried first, so a wrong one is never stored. */
export async function saveVoiceKey(provider: string, v: { key?: string; pricePer1kPaise: number }, adminId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!v.key) {
    const done = await db.update(voiceProviderKeys).set({ pricePer1kPaise: v.pricePer1kPaise, updatedBy: adminId }).where(eq(voiceProviderKeys.provider, provider)).returning({ p: voiceProviderKeys.provider });
    return done.length ? { ok: true } : { ok: false, error: "Add the API key first." };
  }
  try {
    await sarvam(v.key, "Good to meet you.", { model: "bulbul:v4-flash", speaker: "zarina_en_conversation" }, SOUND_DEFAULTS);
  } catch (err) {
    const status = err instanceof ServiceError ? err.status : 0;
    return {
      ok: false,
      error:
        status === 401 || status === 403
          ? "Sarvam didn't accept that key. Check it and paste it again."
          : status === 402
            ? "Sarvam accepted the key, but the account has no credits left. Add some, then save again."
            : "Sarvam didn't answer, so the key wasn't saved. Try again in a moment.",
    };
  }
  const row = { keyCiphertext: encryptSecret(v.key), keyLast4: v.key.slice(-4), pricePer1kPaise: v.pricePer1kPaise, updatedBy: adminId, failingReason: null, failingAt: null, alertAt: null };
  await db.insert(voiceProviderKeys).values({ provider, ...row }).onConflictDoUpdate({ target: voiceProviderKeys.provider, set: row });
  samples.clear();
  return { ok: true };
}

export async function removeVoiceKey(provider: string): Promise<void> {
  await db.delete(voiceProviderKeys).where(eq(voiceProviderKeys.provider, provider));
  samples.clear();
}

/* ---------------- Sarvam ---------------- */

class ServiceError extends Error {
  constructor(public status: number) {
    super(`voice service ${status}`);
  }
}

/** Words it gets wrong, spelled the way they sound. It reads amounts, dates and abbreviations well by itself.
 *  Only the accented résumé: without accents it's read right, and it can be the verb. */
export function forSarvam(text: string): string {
  return text
    .replace(/[*_#`]/g, "")
    .replace(/\br[eé]sumé(s?)(?!\p{L})/giu, "rezumé$1")
    .replace(/\bCI\/CD\b/g, "CI CD");
}

async function sarvam(key: string, text: string, voice: { model: string; speaker: string }, sound: VoiceSound): Promise<Buffer> {
  // Only its streaming address sets a bitrate, and only its usual one goes above 24k.
  const streamed = sound.rate <= TOP_STREAM_RATE;
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(streamed ? `${SARVAM_URL}/stream` : SARVAM_URL, {
        method: "POST",
        headers: { "api-subscription-key": key, "content-type": "application/json" },
        body: JSON.stringify({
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
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!r.ok) throw new ServiceError(r.status);
      if (streamed) {
        const audio = Buffer.from(await r.arrayBuffer());
        if (!audio.length) throw new ServiceError(502);
        return audio;
      }
      const { audios } = (await r.json()) as { audios?: string[] };
      if (!audios?.[0]) throw new ServiceError(502);
      return Buffer.from(audios[0], "base64");
    } catch (err) {
      // Busy or a hiccup: once more. A bad key or no credits won't get better.
      const again = !(err instanceof ServiceError) || err.status === 429 || err.status >= 500;
      if (attempt > 0 || !again) throw err;
    }
  }
}

/* ---------------- what the browser can ask for ---------------- */

export interface SpeechPart {
  audio: Buffer;
  /** Seconds of quiet after it. */
  pause: number;
}

/** The first sentence on its own, so the voice starts soon, and the rest in one go, so it flows. */
export function serviceParts(text: string): string[] {
  const t = text.trim();
  const first = /^.{12,}?[.!?…]["')\]]?(?=\s+\S{2,}\s)/.exec(t)?.[0];
  return first ? [first, t.slice(first.length).trim()] : [t];
}

/**
 * One message of the caller's own interview, spoken. Null when there's nothing to
 * say: not theirs, no such message, no key, or the interview's limit is used up.
 * The parts are being made when this returns.
 */
export async function speakMessage(userId: string, interviewId: string, messageId: string, voice: InterviewerVoice, sound: VoiceSound): Promise<Promise<SpeechPart>[] | null> {
  const service = voice.service;
  const k = await keyOf(voice.provider);
  if (!k) return missed(userId, interviewId, "there's no API key");
  // The goodbye reaches the screen before it has an id of its own.
  const which = messageId === "closing" ? eq(aiInterviewMessages.kind, "closing") : eq(aiInterviewMessages.id, messageId);
  const [m] = await db
    .select({ text: aiInterviewMessages.text })
    .from(aiInterviewMessages)
    .innerJoin(aiInterviews, eq(aiInterviews.id, aiInterviewMessages.interviewId))
    .where(and(eq(aiInterviewMessages.interviewId, interviewId), eq(aiInterviews.userId, userId), eq(aiInterviewMessages.sender, "ai"), which))
    .orderBy(desc(aiInterviewMessages.seq))
    .limit(1);
  if (!m) return null;
  // Counted as Sarvam counts them: exactly what's sent, spaces and all.
  const texts = serviceParts(m.text).map(forSarvam);
  const letters = texts.reduce((n, t) => n + t.length, 0);
  // Counted before it's made, in one statement, so asking many times at once can't slip past the limit.
  const within = await db
    .update(aiInterviews)
    .set({ voiceChars: sql`${aiInterviews.voiceChars} + ${letters}` })
    .where(and(eq(aiInterviews.id, interviewId), sql`${aiInterviews.voiceChars} + ${letters} <= ${aiInterviews.durationMin} * ${CHARS_PER_MINUTE}`))
    .returning({ id: aiInterviews.id });
  if (!within.length) return missed(userId, interviewId, "this interview has used its share of characters");

  const started = Date.now();
  const parts = texts.map((t) => sarvam(k.key, t, service, sound).then((audio): SpeechPart => ({ audio, pause: 0.3 })));
  void Promise.allSettled(parts).then(async (all) => {
    const bad = all.find((x) => x.status === "rejected");
    const why = bad?.status === "rejected" ? bad.reason : null;
    if (bad) await missed(userId, interviewId, aiReasonText(errorKind(why)));
    // Only what was made is charged.
    const made = texts.reduce((n, t, i) => n + (all[i].status === "fulfilled" ? t.length : 0), 0);
    const cost = (made / 1000) * k.pricePer1kPaise;
    await db
      .update(aiInterviews)
      .set({
        aiCostPaise: sql`${aiInterviews.aiCostPaise} + ${cost}`,
        voiceCostPaise: sql`${aiInterviews.voiceCostPaise} + ${cost}`,
        // What wasn't made isn't charged, so it doesn't count.
        voiceChars: sql`greatest(0, ${aiInterviews.voiceChars} - ${letters - made})`,
      })
      .where(eq(aiInterviews.id, interviewId))
      .catch(() => {});
    await logVoice({ userId, interviewId, voice, ok: !bad, err: why, durationMs: Date.now() - started, chars: made, costPaise: cost });
  });
  return parts;
}

/** The browser's own voice has to say this one. Counted, and noted in the interview's event log. */
async function missed(userId: string, interviewId: string, why: string): Promise<null> {
  try {
    const [i] = await db
      .update(aiInterviews)
      .set({ voiceMissed: sql`${aiInterviews.voiceMissed} + 1` })
      .where(and(eq(aiInterviews.id, interviewId), eq(aiInterviews.userId, userId)))
      .returning({ seconds: aiInterviews.activeSeconds });
    if (i) await db.insert(aiInterviewEvents).values({ interviewId, kind: "voice_missed", detail: `The voice couldn't say a message, so the browser's own voice did: ${why}`.slice(0, 500), clockSeconds: i.seconds });
  } catch (e) {
    console.error("[voice] couldn't note a missed message:", e instanceof Error ? e.message : e);
  }
  return null;
}

const errorKind = (err: unknown) => (err instanceof ServiceError ? `http_${err.status}` : err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network");

/** A refused key or an empty account won't fix itself. Anything else counts once it has failed three times in a row. */
let failuresInARow = 0;
async function noteHealth(provider: string, ok: boolean, err: unknown) {
  if (ok) {
    failuresInARow = 0;
    await db.update(voiceProviderKeys).set({ failingReason: null, failingAt: null }).where(and(eq(voiceProviderKeys.provider, provider), isNotNull(voiceProviderKeys.failingAt)));
    return;
  }
  failuresInARow++;
  const kind = errorKind(err);
  if (["http_401", "http_402", "http_403"].includes(kind) || failuresInARow >= 3) await onVoiceFailing(provider, kind);
}

/** No interview: it was a sample. */
async function logVoice({ userId = null, interviewId = null, voice, ok, err, durationMs, chars, costPaise }: { userId?: string | null; interviewId?: string | null; voice: InterviewerVoice; ok: boolean; err?: unknown; durationMs: number; chars: number; costPaise: number }) {
  await noteHealth(voice.provider, ok, err).catch((e) => console.error("[voice] couldn't record its health:", e instanceof Error ? e.message : e));
  return logAiUsage({
    feature: interviewId ? "interview_voice" : "interview_voice_sample",
    keyKind: "module",
    userId,
    interviewId,
    chars,
    provider: "sarvam",
    model: voice.service.model,
    tokensIn: 0,
    tokensCached: 0,
    tokensOut: 0,
    ok,
    error: ok ? null : errorKind(err),
    durationMs,
    costPaise,
  });
}

/** Samples are the same for everyone, so each is made once per server start. The last 60: admin can try many settings. */
const samples = new Map<string, Promise<Buffer>>();

export async function speakSample(voice: InterviewerVoice, kind: SampleKind, sound: VoiceSound): Promise<SpeechPart | null> {
  const id = `${voice.id}|${kind}|${JSON.stringify(sound)}`;
  let made = samples.get(id);
  if (!made) {
    const k = await keyOf(voice.provider);
    if (!k) return null;
    const text = forSarvam(sampleText(voice, kind));
    const started = Date.now();
    made = sarvam(k.key, text, voice.service, sound);
    samples.set(id, made);
    if (samples.size > 60) samples.delete(samples.keys().next().value!);
    made.then(
      () => logVoice({ voice, ok: true, durationMs: Date.now() - started, chars: text.length, costPaise: (text.length / 1000) * k.pricePer1kPaise }),
      (err) => {
        samples.delete(id);
        return logVoice({ voice, ok: false, err, durationMs: Date.now() - started, chars: 0, costPaise: 0 });
      },
    );
  }
  return { audio: await made, pause: 0 };
}
