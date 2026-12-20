import "server-only";

import { and, desc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiInterviewEvents, aiInterviewMessages, aiInterviews, voiceProviderKeys } from "@/db/schema";
import { onVoiceFailing } from "@/lib/ai-alerts";
import { aiReasonText } from "@/lib/central-ai-model";
import { logAiUsage } from "@/lib/ai-usage";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getModuleSettings } from "./config";
import { VOICE_ASKS, VoiceError } from "./voice-apis";
import {
  activeServices,
  interviewerVoice,
  offeredVoices,
  PROVIDER_SOUNDS,
  sampleText,
  VOICE_PROVIDERS,
  voiceProvider,
  voiceProviderName,
  type AnySound,
  type GnaniSound,
  type InterviewerVoice,
  type MurfSound,
  type SampleKind,
  type TalkSettings,
  type VoiceKeyStatus,
  type VoiceProviderId,
  type VoiceServiceSettings,
  type Who,
} from "./voices";

// Voices made by paid services, for spoken AI interviews. Each service's key is
// admin's, encrypted, and never leaves the server, so the browser asks us for the
// sound and we ask the service (voice-apis.ts).
//
// Who speaks is ours to decide. An interview gets a voice from the first service in
// admin's order that works, keeps it, and moves to the next service's voice only
// when that one fails. With none left, the browser's own voice speaks.
//
// Every character costs money, so nobody can have just any text spoken: only a
// message of their own interview, up to a limit per interview, or one of our
// fixed samples, which is made once and kept.

/** More than twice what an interviewer says, with room to hear questions again. */
const CHARS_PER_MINUTE = 500;

/* ---------------- the keys and the prices ---------------- */

export async function voiceKeyStatuses(): Promise<Record<string, VoiceKeyStatus>> {
  const rows = await db.select().from(voiceProviderKeys);
  return Object.fromEntries(
    VOICE_PROVIDERS.map((p) => {
      const r = rows.find((x) => x.provider === p.id);
      return [p.id, { last4: r?.keyLast4 ?? null, pricePer1kPaise: r?.pricePer1kPaise ?? p.pricePer1kPaise, failing: r?.failingAt ? (r.failingReason ?? "failed") : null }];
    }),
  );
}

export async function hasVoiceKey(provider: string): Promise<boolean> {
  const [r] = await db.select({ last4: voiceProviderKeys.keyLast4 }).from(voiceProviderKeys).where(eq(voiceProviderKeys.provider, provider));
  return !!r?.last4;
}

/** The services that are on and don't work, for the dashboard, and who speaks meanwhile (null: the browser's own voice). */
export async function voiceTrouble(talk: TalkSettings): Promise<{ failing: { name: string; reason: string | null }[]; instead: string | null } | null> {
  const rows = await db.select().from(voiceProviderKeys);
  const on = activeServices(talk).map((s) => ({ name: voiceProviderName(s.id), row: rows.find((r) => r.provider === s.id) }));
  const failing = on.filter((s) => !s.row || s.row.failingAt).map((s) => ({ name: s.name, reason: s.row?.failingReason ?? null }));
  if (!failing.length) return null;
  return { failing, instead: on.find((s) => s.row && !s.row.failingAt)?.name ?? null };
}

type Key = { key: string; pricePer1kPaise: number };

async function keyOf(provider: string): Promise<Key | null> {
  const [r] = await db.select().from(voiceProviderKeys).where(eq(voiceProviderKeys.provider, provider));
  return r ? { key: decryptSecret(r.keyCiphertext), pricePer1kPaise: r.pricePer1kPaise } : null;
}

/** Save a key, the price, or both. The key is tried first, so a wrong one is never stored. */
export async function saveVoiceKey(provider: VoiceProviderId, v: { key?: string; pricePer1kPaise: number }, adminId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!v.key) {
    const done = await db.update(voiceProviderKeys).set({ pricePer1kPaise: v.pricePer1kPaise, updatedBy: adminId }).where(eq(voiceProviderKeys.provider, provider)).returning({ p: voiceProviderKeys.provider });
    return done.length ? { ok: true } : { ok: false, error: "Add the API key first." };
  }
  const { name, starts } = voiceProvider(provider)!;
  try {
    await ask(interviewerVoice(starts[0])!, v.key, "Good to meet you.", PROVIDER_SOUNDS[provider], true);
  } catch (err) {
    const status = err instanceof VoiceError ? err.status : 0;
    return {
      ok: false,
      error:
        status === 401 || status === 403
          ? `${name} didn't accept that key. Check it and paste it again.`
          : status === 402
            ? `${name} accepted the key, but the account has no credits left. Add some, then save again.`
            : status === 429
              ? `${name} is busy on your account right now, so the key wasn't saved. Try again in a moment.`
              : `${name} didn't answer, so the key wasn't saved. Try again in a moment.`,
    };
  }
  const row = { keyCiphertext: encryptSecret(v.key), keyLast4: v.key.slice(-4), pricePer1kPaise: v.pricePer1kPaise, updatedBy: adminId, failingReason: null, failingAt: null, alertAt: null };
  await db.insert(voiceProviderKeys).values({ provider, ...row }).onConflictDoUpdate({ target: voiceProviderKeys.provider, set: row });
  samples.clear();
  works(provider);
  return { ok: true };
}

export async function removeVoiceKey(provider: string): Promise<void> {
  await db.delete(voiceProviderKeys).where(eq(voiceProviderKeys.provider, provider));
  samples.clear();
}

/* ---------------- asking a service ---------------- */

/** Nothing is wrong with the service; our own line for it is too long. */
class LineTooLong extends VoiceError {
  constructor() {
    super(429);
  }
}

/** Requests under way and waiting, for services that only answer so many at once. */
const lines = new Map<string, { busy: number; waiting: (() => void)[] }>();

async function inLine<T>(provider: VoiceProviderId, waitMs: number, run: () => Promise<T>): Promise<T> {
  const most = voiceProvider(provider)?.atOnce;
  if (!most) return run();
  const line = lines.get(provider) ?? { busy: 0, waiting: [] };
  lines.set(provider, line);
  if (line.busy < most) line.busy++;
  else
    await new Promise<void>((resolve, reject) => {
      // Whoever finishes hands over their place, so `busy` stays as it is.
      const go = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        line.waiting.splice(line.waiting.indexOf(go), 1);
        reject(new LineTooLong());
      }, waitMs);
      line.waiting.push(go);
    });
  try {
    return await run();
  } finally {
    const next = line.waiting.shift();
    if (next) next();
    else line.busy--;
  }
}

/** `last`: no other service can say it, so it's worth waiting longer and trying twice. */
async function ask(voice: InterviewerVoice, key: string, text: string, sound: AnySound, last: boolean): Promise<Buffer> {
  return inLine(voice.provider, last ? 10_000 : 2500, async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await VOICE_ASKS[voice.provider](key, text, voice.service, sound, AbortSignal.timeout(last ? 12_000 : 6000));
      } catch (err) {
        // Busy or a hiccup: once more. A bad key or no credits won't get better, and a timeout has waited enough.
        const again = err instanceof VoiceError ? err.status === 429 || err.status >= 500 : !(err instanceof Error && err.name === "TimeoutError");
        if (!last || attempt > 0 || !again) throw err;
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  });
}

const errorKind = (err: unknown) => (err instanceof VoiceError ? `http_${err.status}` : err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network");

/* ---------------- which services work ---------------- */

/** How long interviews leave a failing service alone before trying it again. */
const REST_MS = 5 * 60_000;
const resting = new Map<string, number>();
const failuresInARow = new Map<string, number>();

function works(provider: string) {
  resting.delete(provider);
  failuresInARow.delete(provider);
}

/** A refused key or an empty account won't fix itself. Anything else counts once it has failed three times in a row. */
async function noteHealth(provider: VoiceProviderId, ok: boolean, err: unknown) {
  if (err instanceof LineTooLong) return;
  if (ok) {
    works(provider);
    await db.update(voiceProviderKeys).set({ failingReason: null, failingAt: null }).where(and(eq(voiceProviderKeys.provider, provider), isNotNull(voiceProviderKeys.failingAt)));
    return;
  }
  const times = (failuresInARow.get(provider) ?? 0) + 1;
  failuresInARow.set(provider, times);
  const kind = errorKind(err);
  if (!["http_401", "http_402", "http_403"].includes(kind) && times < 3) return;
  resting.set(provider, Date.now() + REST_MS);
  // A service nobody hears is marked for its card, without an email.
  const { talk } = await getModuleSettings();
  const on = talk.on && activeServices(talk).some((s) => s.id === provider);
  const rows = on ? await db.select().from(voiceProviderKeys) : [];
  const instead = activeServices(talk).find((s) => s.id !== provider && rows.some((r) => r.provider === s.id && !r.failingAt));
  await onVoiceFailing(provider, kind, on ? { name: voiceProviderName(provider), instead: instead ? voiceProviderName(instead.id) : null } : null);
}

/* ---------------- who speaks ---------------- */

const anyOf = <T,>(list: T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

interface Step {
  voice: InterviewerVoice;
  sound: AnySound;
  key: Key;
}

/**
 * The voices to try for an interview, best first: the one it has, then one from
 * each of the other services in admin's order. A woman is followed by a woman and
 * a man by a man. An interview without a voice yet, or whose service stopped
 * before it began, gets one at random here, not the one this person had last time.
 */
async function voiceSteps(userId: string, interviewId: string, talk: TalkSettings): Promise<Step[] | null> {
  const [i] = await db
    .select({ voiceId: aiInterviews.voiceId, category: aiInterviews.category, begun: sql<boolean>`${aiInterviews.questionPlan} is not null` })
    .from(aiInterviews)
    .where(and(eq(aiInterviews.id, interviewId), eq(aiInterviews.userId, userId)));
  if (!i) return null;
  const ready = (await Promise.all(activeServices(talk).map(async (s) => ({ s, key: await keyOf(s.id) })))).filter((x): x is { s: VoiceServiceSettings; key: Key } => !!x.key);
  const now = interviewerVoice(i.voiceId);
  const fit = ready.filter((x) => !((resting.get(x.s.id) ?? 0) > Date.now()));
  // None works as far as we know: try one anyway, so nobody waits for them all to fail.
  const usable = fit.length ? fit : [ready.find((x) => x.s.id === now?.provider) ?? ready[0]].filter((x) => !!x);
  if (!usable.length) return [];

  const keeps = now && usable.some((x) => x.s.id === now.provider && (i.begun || x.s.voices.includes(now.id)));
  const who: Who = now?.who ?? talk.interviewers[i.category] ?? (Math.random() < 0.5 ? "woman" : "man");
  const [before] = keeps
    ? []
    : await db
        .select({ voiceId: aiInterviews.voiceId })
        .from(aiInterviews)
        .where(and(eq(aiInterviews.userId, userId), ne(aiInterviews.id, interviewId), isNotNull(aiInterviews.voiceId)))
        .orderBy(sql`${aiInterviews.startedAt} desc nulls last`)
        .limit(1);
  const pick = (s: VoiceServiceSettings) => {
    const same = offeredVoices(s, who);
    const list = same.length ? same : offeredVoices(s);
    return anyOf(list.filter((v) => v.id !== before?.voiceId)) ?? anyOf(list);
  };
  const order = keeps ? [...usable.filter((x) => x.s.id === now.provider), ...usable.filter((x) => x.s.id !== now.provider)] : usable;
  const steps = order.flatMap(({ s, key }, n): Step[] => {
    const voice = n === 0 && keeps ? now : pick(s);
    return voice ? [{ voice, sound: s.sound, key }] : [];
  });
  const first = steps[0];
  if (!first || first.voice.id === now?.id) return steps;

  const kept = await setVoice(interviewId, i.voiceId, first.voice, i.begun && now ? `${voiceProviderName(now.provider)} can't be used now` : null);
  if (kept) return steps;
  // Another request chose a moment ago. Both must use the same one.
  const [fresh] = await db.select({ voiceId: aiInterviews.voiceId }).from(aiInterviews).where(eq(aiInterviews.id, interviewId));
  const theirs = interviewerVoice(fresh?.voiceId);
  const at = usable.find((x) => x.s.id === theirs?.provider);
  return theirs && at ? [{ voice: theirs, sound: at.s.sound, key: at.key }, ...steps.filter((x) => x.voice.provider !== theirs.provider)] : steps;
}

/** The interview's voice from now on, unless it changed meanwhile. `why`: what went wrong with the one before, for the event log. */
async function setVoice(interviewId: string, from: string | null, to: InterviewerVoice, why: string | null): Promise<boolean> {
  const [i] = await db
    .update(aiInterviews)
    .set({ voiceId: to.id })
    .where(and(eq(aiInterviews.id, interviewId), from === null ? isNull(aiInterviews.voiceId) : eq(aiInterviews.voiceId, from)))
    .returning({ seconds: aiInterviews.activeSeconds });
  if (i && why) {
    const detail = `${to.name} (${voiceProviderName(to.provider)}) took over from ${interviewerVoice(from)?.name ?? from}: ${why}`;
    await db.insert(aiInterviewEvents).values({ interviewId, kind: "voice_changed", detail: detail.slice(0, 500), clockSeconds: i.seconds });
  }
  return !!i;
}

/** The interviewer's name for the greeting. Null when the browser's own voice speaks: it has no name. */
export async function interviewerName(userId: string, interviewId: string, talk: TalkSettings): Promise<string | null> {
  return (await voiceSteps(userId, interviewId, talk))?.[0]?.voice.name ?? null;
}

/* ---------------- what the browser can ask for ---------------- */

export interface SpeechPart {
  audio: Buffer;
  /** Seconds of quiet after it. */
  pause: number;
  /** How much louder the browser plays it. Sarvam has its own loudness, so it stays at 1. */
  gain: number;
}

const gainOf = (voice: InterviewerVoice, sound: AnySound) => (voice.provider === "sarvam" ? 1 : Math.round((sound as MurfSound | GnaniSound).loudness * voice.level * 100) / 100);

/** The first sentence on its own, so the voice starts soon, and the rest in one go, so it flows. */
export function serviceParts(text: string): string[] {
  const t = text.trim();
  const first = /^.{12,}?[.!?…]["')\]]?(?=\s+\S{2,}\s)/.exec(t)?.[0];
  return first ? [first, t.slice(first.length).trim()] : [t];
}

/** Words a service gets wrong, spelled the way they sound. They read amounts, dates and abbreviations well by themselves. */
export function spokenText(provider: VoiceProviderId, text: string): string {
  const t = text.replace(/[*_#`]/g, "").replace(/\bCI\/CD\b/g, "CI CD");
  // Only Sarvam, and only the accented résumé: without accents it's read right, and it can be the verb.
  return provider === "sarvam" ? t.replace(/\br[eé]sumé(s?)(?!\p{L})/giu, "rezumé$1") : t;
}

/**
 * One message of the caller's own interview, spoken. Null when there's nothing to
 * say: not theirs, no such message, no service, or the interview's limit is used up.
 * The parts are being made when this returns.
 */
export async function speakMessage(userId: string, interviewId: string, messageId: string, talk: TalkSettings): Promise<Promise<SpeechPart>[] | null> {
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
  const steps = await voiceSteps(userId, interviewId, talk);
  if (!steps?.length) return missed(userId, interviewId, "there's no API key");
  const texts = serviceParts(m.text);
  const letters = texts.reduce((n, t) => n + spokenText(steps[0].voice.provider, t).length, 0);
  // Counted before it's made, in one statement, so asking many times at once can't slip past the limit.
  const within = await db
    .update(aiInterviews)
    .set({ voiceChars: sql`${aiInterviews.voiceChars} + ${letters}` })
    .where(and(eq(aiInterviews.id, interviewId), sql`${aiInterviews.voiceChars} + ${letters} <= ${aiInterviews.durationMin} * ${CHARS_PER_MINUTE}`))
    .returning({ id: aiInterviews.id });
  if (!within.length) return missed(userId, interviewId, "this interview has used its share of characters");

  const started = Date.now();
  /** What each voice tried for this message made, and what went wrong. */
  const tally = steps.map(() => ({ tried: false, chars: 0, err: undefined as unknown }));
  /** The first step worth trying: both parts skip what failed for either. */
  let at = 0;
  const make = async (text: string, from: number): Promise<{ step: number; part: SpeechPart }> => {
    for (let s = Math.max(from, at); s < steps.length; s = Math.max(s + 1, at)) {
      const { voice, sound, key } = steps[s];
      const t = spokenText(voice.provider, text);
      tally[s].tried = true;
      try {
        // Counted as the services count: exactly what's sent, spaces and all.
        const audio = await ask(voice, key.key, t, sound, s === steps.length - 1);
        tally[s].chars += t.length;
        return { step: s, part: { audio, pause: 0.3, gain: gainOf(voice, sound) } };
      } catch (err) {
        tally[s].err = err;
        at = Math.max(at, s + 1);
      }
    }
    throw tally.findLast((x) => x.err)?.err ?? new VoiceError(502);
  };
  const first = make(texts[0], 0);
  const rest = texts.slice(1).map(async (t) => {
    const mine = await make(t, 0);
    const voice = await first.catch(() => null);
    // The first sentence had to move to another voice after this was made: one message, one voice.
    return voice && voice.step > mine.step ? make(t, voice.step).catch(() => mine) : mine;
  });
  const all = [first, ...rest];
  void Promise.allSettled(all)
    .then(async (done) => {
      const took = Date.now() - started;
      const bad = done.find((x) => x.status === "rejected");
      if (bad?.status === "rejected") await missed(userId, interviewId, aiReasonText(errorKind(bad.reason)));
      const used = Math.max(...done.map((x) => (x.status === "fulfilled" ? x.value.step : 0)));
      if (used > 0) await setVoice(interviewId, steps[0].voice.id, steps[used].voice, `${voiceProviderName(steps[0].voice.provider)} failed, ${aiReasonText(errorKind(tally[0].err))}`);
      // Only what was made is charged, and counts.
      const costs = tally.map((x, s) => (x.chars / 1000) * steps[s].key.pricePer1kPaise);
      const cost = costs.reduce((a, b) => a + b, 0);
      const made = tally.reduce((n, x) => n + x.chars, 0);
      await db
        .update(aiInterviews)
        .set({
          aiCostPaise: sql`${aiInterviews.aiCostPaise} + ${cost}`,
          voiceCostPaise: sql`${aiInterviews.voiceCostPaise} + ${cost}`,
          voiceChars: sql`greatest(0, ${aiInterviews.voiceChars} + ${made - letters})`,
        })
        .where(eq(aiInterviews.id, interviewId))
        .catch(() => {});
      for (const [s, x] of tally.entries()) {
        if (!x.tried) continue;
        await logVoice({ userId, interviewId, voice: steps[s].voice, ok: !x.err, err: x.err, durationMs: took, chars: x.chars, costPaise: costs[s] });
      }
    })
    .catch((e) => console.error("[voice] couldn't record a message:", e instanceof Error ? e.message : e));
  return all.map((p) => p.then((x) => x.part));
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

/** No interview: it was a sample. */
async function logVoice({ userId = null, interviewId = null, voice, ok, err, durationMs, chars, costPaise }: { userId?: string | null; interviewId?: string | null; voice: InterviewerVoice; ok: boolean; err?: unknown; durationMs: number; chars: number; costPaise: number }) {
  await noteHealth(voice.provider, ok, err).catch((e) => console.error("[voice] couldn't record its health:", e instanceof Error ? e.message : e));
  return logAiUsage({
    feature: interviewId ? "interview_voice" : "interview_voice_sample",
    keyKind: "module",
    userId,
    interviewId,
    chars,
    provider: voice.provider,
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

/** Samples are the same for everyone, so each is made once per server start. The last 80: admin can try many settings. */
const samples = new Map<string, Promise<Buffer>>();

export async function speakSample(voice: InterviewerVoice, kind: SampleKind, sound: AnySound, last = true): Promise<SpeechPart | null> {
  // Loudness of Murf and Gnani is the browser's, so it doesn't need a new one.
  const id = `${voice.id}|${kind}|${JSON.stringify(voice.provider === "sarvam" ? sound : { ...sound, loudness: 1 })}`;
  let made = samples.get(id);
  if (!made) {
    const k = await keyOf(voice.provider);
    if (!k) return null;
    const text = spokenText(voice.provider, sampleText(voice, kind));
    const started = Date.now();
    made = ask(voice, k.key, text, sound, last);
    samples.set(id, made);
    if (samples.size > 80) samples.delete(samples.keys().next().value!);
    made.then(
      () => logVoice({ voice, ok: true, durationMs: Date.now() - started, chars: text.length, costPaise: (text.length / 1000) * k.pricePer1kPaise }),
      (err) => {
        samples.delete(id);
        return logVoice({ voice, ok: false, err, durationMs: Date.now() - started, chars: 0, costPaise: 0 });
      },
    );
  }
  return { audio: await made, pause: 0, gain: gainOf(voice, sound) };
}

/** The sound check before an interview: hello, in the voice that interview gets. */
export async function speakHello(userId: string, interviewId: string, talk: TalkSettings): Promise<SpeechPart | null> {
  const steps = (await voiceSteps(userId, interviewId, talk)) ?? [];
  for (const [n, { voice, sound }] of steps.entries()) {
    const one = await speakSample(voice, "hello", sound, n === steps.length - 1).catch(() => null);
    if (!one) continue;
    if (n > 0) await setVoice(interviewId, steps[0].voice.id, voice, `${voiceProviderName(steps[0].voice.provider)} failed at the sound check`);
    return one;
  }
  return null;
}
