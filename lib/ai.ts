import "server-only";

// AI provider client. Every call runs on the central keys admin sets in
// Settings → AI (docs/central-ai/spec.md): the App AI keys for user features
// and admin tools, the Mock interviews AI keys for interviews. Each area has a
// primary and an optional backup key; a call tries the primary and moves to
// the backup on the failures listed in D5, skipping a refused or out-of-credit
// primary for 10 minutes (D6). App AI picks its model by the feature's group
// (D4). Every attempt is logged in AI usage with the key that made it (D7).
// Calls the providers' REST APIs directly (no SDK). Server-only: keys never
// reach the client.

import { getAreaKeys, modelFor, skipPrimary, type AreaKey } from "@/lib/ai-keys";
import { onAiBackupUsed, onAiKeysFailing } from "@/lib/ai-alerts";
import { logAiUsage } from "@/lib/ai-usage";
import { aiErrorKind, type AiFeature, type AiKeyKind } from "@/lib/ai-usage-model";
import { countsTowardPlan, featureGroup, type AiArea, type AiKeyTestResult, type AiModelGroup, type AiSlot } from "@/lib/central-ai-model";
import { assertAiAllowance } from "@/lib/ai-allowance";
import type { AiProvider } from "@/lib/types";

/** Thrown when App AI has no key (admin Settings → AI). */
export const AI_NOT_CONFIGURED = "AI_NOT_CONFIGURED";
/** Thrown by admin-side AI when App AI has no key. */
export const ADMIN_AI_NOT_CONFIGURED = "ADMIN_AI_NOT_CONFIGURED";
/** Thrown when Mock interviews AI has no key. */
export const MODULE_AI_NOT_CONFIGURED = "MODULE_AI_NOT_CONFIGURED";

interface UserAi {
  provider: AiProvider;
  model: string;
  key: string;
}

/** Optional per-call settings (defaults keep the existing behaviour). */
export interface AiCallOptions {
  temperature?: number;
  /** Abort the provider request after this long. */
  timeoutMs?: number;
}

/** Every call names the feature it's for (admin Monitoring → AI usage). */
export interface AiUsageTag {
  feature: AiFeature;
}

/** A provider reply with what it used. */
interface CallResult {
  text: string;
  /** All input tokens, cached ones included. */
  tokensIn: number;
  tokensCached: number;
  tokensOut: number;
  /** The model that answered, as the provider reports it. */
  model?: string;
}

/** A provider answered with an error status. The message keeps the old "X error 429: …" shape. */
class AiHttpError extends Error {
  constructor(
    label: string,
    readonly status: number,
    readonly body: string,
  ) {
    super(`${label} error ${status}: ${body.slice(0, 200)}`);
    this.name = "AiHttpError";
  }
}

function usageFromOpenAi(data: {
  model?: string;
  choices?: { message?: { content?: string } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
}): CallResult {
  return {
    text: (data.choices?.[0]?.message?.content ?? "").trim(),
    tokensIn: Number(data.usage?.prompt_tokens ?? 0),
    tokensCached: Number(data.usage?.prompt_tokens_details?.cached_tokens ?? 0),
    tokensOut: Number(data.usage?.completion_tokens ?? 0),
    model: data.model,
  };
}

function usageFromAnthropic(data: {
  model?: string;
  content?: { text?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number };
}): CallResult {
  return {
    text: (data.content?.[0]?.text ?? "").trim(),
    // Anthropic reports cache reads separately from input_tokens.
    tokensIn: Number(data.usage?.input_tokens ?? 0) + Number(data.usage?.cache_read_input_tokens ?? 0),
    tokensCached: Number(data.usage?.cache_read_input_tokens ?? 0),
    tokensOut: Number(data.usage?.output_tokens ?? 0),
    model: data.model,
  };
}

type LogTag = { feature: AiFeature; keyKind: AiKeyKind; userId?: string | null; keySlot?: AiSlot; fallbackReason?: string | null; freePlan?: boolean; interviewId?: string | null };

/** Run one provider call and log it (ok or failed), then pass on the result or the error. */
async function logged<T extends CallResult>(ai: UserAi, tag: LogTag, call: () => Promise<T>): Promise<T> {
  const started = Date.now();
  try {
    const r = await call();
    await logAiUsage({ ...tag, provider: ai.provider, model: ai.model, tokensIn: r.tokensIn, tokensCached: r.tokensCached, tokensOut: r.tokensOut, ok: true, durationMs: Date.now() - started });
    return r;
  } catch (err) {
    await logAiUsage({ ...tag, provider: ai.provider, model: ai.model, tokensIn: 0, tokensCached: 0, tokensOut: 0, ok: false, error: aiErrorKind(err), durationMs: Date.now() - started });
    throw err;
  }
}

/* ------------------------------------------------------------------ */
/* Failover (D5, D6)                                                   */
/* ------------------------------------------------------------------ */

interface Failure {
  /** Short reason, as AI usage shows it. */
  kind: string;
  /** Move to the backup key. */
  switches: boolean;
  /** Skip the primary for 10 minutes (refused or out of credit). */
  skip: boolean;
  /** A plain rate limit: retry the primary once first. */
  rateLimited: boolean;
}

const SKIP_MINUTES = 10;
const RATE_RETRY_MS = 1500;

/** What a failed call means for failover (D5). */
export function classifyAiFailure(err: unknown): Failure {
  const kind = aiErrorKind(err);
  const f = (switches: boolean, skip = false, rateLimited = false): Failure => ({ kind, switches, skip, rateLimited });
  if (err instanceof AiHttpError) {
    const s = err.status;
    if (s === 401 || s === 403 || s === 402) return f(true, true);
    if (s === 429) return /insufficient_quota|quota|credit|billing/i.test(err.body) ? f(true, true) : f(true, false, true);
    if (s === 404 || s === 500 || s === 502 || s === 503 || s === 504 || s === 529) return f(true);
    return f(false); // 400 and the rest: the backup would fail the same way
  }
  if (kind === "timeout" || kind === "network") return f(true);
  return f(false);
}

/**
 * Run a call on an area's keys: the primary first (unless it's being skipped),
 * then the backup when the primary fails in a way that switches (D5).
 * Returns the reply and which key and model answered.
 */
async function runArea<T extends CallResult>(
  area: AiArea,
  group: string,
  tag: Omit<LogTag, "keySlot" | "fallbackReason">,
  call: (ai: UserAi) => Promise<T>,
  notConfigured: string,
): Promise<{ r: T; ai: UserAi; slot: AiSlot }> {
  const keys = await getAreaKeys(area);
  if (!keys.primary && !keys.backup) throw new Error(notConfigured);
  const resolve = (k: AreaKey): UserAi => ({ provider: k.provider, key: k.key, model: modelFor(k, group) });
  const skipping = !!keys.primary && !!keys.backup && !!keys.skipPrimaryUntil && keys.skipPrimaryUntil.getTime() > Date.now();
  let reason: string | null = !keys.primary ? "no_primary" : skipping ? "primary_skipped" : null;

  if (keys.primary && !skipping) {
    const ai = resolve(keys.primary);
    const attempt = () => logged(ai, { ...tag, keySlot: "primary" }, () => call(ai));
    try {
      return { r: await attempt(), ai, slot: "primary" };
    } catch (first) {
      let err: unknown = first;
      let f = classifyAiFailure(err);
      if (f.rateLimited) {
        await new Promise((res) => setTimeout(res, RATE_RETRY_MS));
        try {
          return { r: await attempt(), ai, slot: "primary" };
        } catch (second) {
          err = second;
          f = classifyAiFailure(err);
        }
      }
      if (!f.switches) throw err;
      if (!keys.backup) {
        void onAiKeysFailing(area, f.kind);
        throw err;
      }
      if (f.skip) await skipPrimary(area, SKIP_MINUTES);
      reason = f.kind;
    }
  }

  const backup = keys.backup!;
  const ai = resolve(backup);
  try {
    const r = await logged(ai, { ...tag, keySlot: "backup", fallbackReason: reason }, () => call(ai));
    void onAiBackupUsed(area, reason ?? "primary_failed");
    return { r, ai, slot: "backup" };
  } catch (err) {
    const f = classifyAiFailure(err);
    if (f.switches) void onAiKeysFailing(area, f.kind);
    throw err;
  }
}

/* ------------------------------------------------------------------ */
/* Providers                                                           */
/* ------------------------------------------------------------------ */

/**
 * The token and temperature fields for an OpenAI-style chat request. OpenAI's
 * newer reasoning models (gpt-5…, gpt-6…, o-series) refuse `temperature` and
 * `max_tokens` with a 400, so they get `max_completion_tokens` (or
 * OpenRouter's `reasoning`) and the lowest thinking effort each allows, the
 * same rule the mock interviews use (reasoningEffortFor). Thinking counts
 * against the limit, so above "none" it gets room of its own.
 */
export function generationFields(url: string, model: string, maxTokens: number, temperature: number): Record<string, unknown> {
  const effort = reasoningEffortFor(model);
  if (!effort) return { temperature, max_tokens: maxTokens };
  const limit = effort === "none" ? maxTokens : maxTokens + 2048;
  return url.includes("openrouter") ? { max_tokens: limit, reasoning: { effort } } : { max_completion_tokens: limit, reasoning_effort: effort };
}

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const OPENROUTER_HEADERS = { "HTTP-Referer": "https://github.com/job-management-portal", "X-Title": "Jobtiva" };

async function callOpenAI(ai: UserAi, system: string, user: string, maxTokens: number, opts: AiCallOptions = {}): Promise<CallResult> {
  const res = await fetch(OPENAI_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${ai.key}`,
    },
    body: JSON.stringify({
      model: ai.model,
      ...generationFields(OPENAI_URL, ai.model, maxTokens, opts.temperature ?? 0.4),
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: opts.timeoutMs ? AbortSignal.timeout(opts.timeoutMs) : undefined,
  });
  if (!res.ok) throw new AiHttpError("OpenAI", res.status, await res.text());
  return usageFromOpenAi(await res.json());
}

// OpenRouter is OpenAI-compatible; same request/response shape, different base
// URL + Bearer key. The Referer/Title headers are optional attribution only.
async function callOpenRouter(ai: UserAi, system: string, user: string, maxTokens: number, opts: AiCallOptions = {}): Promise<CallResult> {
  const res = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${ai.key}`,
      ...OPENROUTER_HEADERS,
    },
    body: JSON.stringify({
      model: ai.model,
      ...generationFields(OPENROUTER_URL, ai.model, maxTokens, opts.temperature ?? 0.4),
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: opts.timeoutMs ? AbortSignal.timeout(opts.timeoutMs) : undefined,
  });
  if (!res.ok) throw new AiHttpError("OpenRouter", res.status, await res.text());
  return usageFromOpenAi(await res.json());
}

async function callAnthropic(ai: UserAi, system: string, user: string, maxTokens: number, opts: AiCallOptions = {}): Promise<CallResult> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": ai.key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: ai.model,
      max_tokens: maxTokens,
      ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
      system,
      messages: [{ role: "user", content: user }],
    }),
    signal: opts.timeoutMs ? AbortSignal.timeout(opts.timeoutMs) : undefined,
  });
  if (!res.ok) throw new AiHttpError("Anthropic", res.status, await res.text());
  return usageFromAnthropic(await res.json());
}

function complete(ai: UserAi, system: string, user: string, maxTokens: number, opts: AiCallOptions): Promise<CallResult> {
  switch (ai.provider) {
    case "anthropic":
      return callAnthropic(ai, system, user, maxTokens, opts);
    case "openrouter":
      return callOpenRouter(ai, system, user, maxTokens, opts);
    default:
      return callOpenAI(ai, system, user, maxTokens, opts);
  }
}

/* ------------------------------------------------------------------ */
/* App AI                                                              */
/* ------------------------------------------------------------------ */

/** Before a user's feature calls AI: their plan's token limits (D11). Throws "AI_LIMIT_REACHED:<kind>". */
async function allowance(userId: string, feature: AiFeature): Promise<{ freePlan: boolean }> {
  return countsTowardPlan(feature) ? assertAiAllowance(userId) : { freePlan: false };
}

/**
 * Run one system+user prompt for a user's feature, on the App AI keys with its
 * group's model, or another group's (`group`) when a call imitates a feature,
 * as prompt comparison does.
 */
export async function aiComplete(
  userId: string,
  system: string,
  user: string,
  maxTokens: number,
  opts: AiCallOptions & AiUsageTag & { group?: AiModelGroup },
): Promise<string> {
  const { freePlan } = await allowance(userId, opts.feature);
  const { r } = await runArea(
    "app",
    opts.group ?? featureGroup(opts.feature),
    { feature: opts.feature, keyKind: "admin", userId, freePlan },
    (ai) => complete(ai, system, user, maxTokens, opts),
    AI_NOT_CONFIGURED,
  );
  return r.text;
}

/**
 * Run one system+user prompt for an admin tool, on the App AI keys with the
 * Admin group's model, or another group's (`group`) when the tool imitates a
 * user feature, as prompt comparison does. Never counts toward a user's plan.
 */
export async function adminAiComplete(
  system: string,
  user: string,
  maxTokens: number,
  opts: AiCallOptions & AiUsageTag & { userId?: string | null; group?: AiModelGroup },
): Promise<string> {
  const { r } = await runArea(
    "app",
    opts.group ?? "admin",
    { feature: opts.feature, keyKind: "admin", userId: opts.userId },
    (ai) => complete(ai, system, user, maxTokens, opts),
    ADMIN_AI_NOT_CONFIGURED,
  );
  return r.text;
}

/** Whether App AI has a key at all (no decryption, no provider call). */
export async function aiAvailable(): Promise<boolean> {
  const k = await getAreaKeys("app");
  return !!(k.primary || k.backup);
}

/* ------------------------------------------------------------------ */
/* Vision — one text prompt + image(s) (used by AI lead extraction)    */
/* ------------------------------------------------------------------ */

/** A base64-encoded image to send to a vision model. */
export interface VisionImage {
  /** Raw base64 (no `data:` prefix). */
  base64: string;
  /** e.g. "image/png", "image/jpeg", "image/webp". */
  mimeType: string;
}

async function callOpenAIVision(ai: UserAi, base: string, system: string, userText: string, images: VisionImage[], maxTokens: number): Promise<CallResult> {
  const res = await fetch(base, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${ai.key}`,
      ...(base.includes("openrouter") ? OPENROUTER_HEADERS : {}),
    },
    body: JSON.stringify({
      model: ai.model,
      ...generationFields(base, ai.model, maxTokens, 0.2),
      messages: [
        { role: "system", content: system },
        {
          role: "user",
          content: [
            { type: "text", text: userText },
            // "high": read at full resolution — screenshots are mostly small text.
            ...images.map((image) => ({
              type: "image_url",
              image_url: {
                url: `data:${image.mimeType};base64,${image.base64}`,
                detail: "high",
              },
            })),
          ],
        },
      ],
    }),
  });
  if (!res.ok) throw new AiHttpError("AI", res.status, await res.text());
  return usageFromOpenAi(await res.json());
}

async function callAnthropicVision(ai: UserAi, system: string, userText: string, images: VisionImage[], maxTokens: number): Promise<CallResult> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": ai.key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: ai.model,
      max_tokens: maxTokens,
      system,
      messages: [
        {
          role: "user",
          content: [
            ...images.map((image) => ({
              type: "image",
              source: {
                type: "base64",
                media_type: image.mimeType,
                data: image.base64,
              },
            })),
            { type: "text", text: userText },
          ],
        },
      ],
    }),
  });
  if (!res.ok) throw new AiHttpError("Anthropic", res.status, await res.text());
  return usageFromAnthropic(await res.json());
}

/**
 * Run one system + (text + images) prompt on the App AI keys, with the
 * feature's group model (Reading). Several images are sent in order in one
 * message (e.g. slices of a long screenshot). The model must be
 * vision-capable; a non-vision model surfaces the provider's error.
 */
export async function aiCompleteVision(
  userId: string,
  system: string,
  userText: string,
  images: VisionImage[],
  maxTokens: number,
  tag: AiUsageTag,
): Promise<string> {
  const { freePlan } = await allowance(userId, tag.feature);
  const { r } = await runArea(
    "app",
    featureGroup(tag.feature),
    { feature: tag.feature, keyKind: "admin", userId, freePlan },
    (ai) => {
      switch (ai.provider) {
        case "anthropic":
          return callAnthropicVision(ai, system, userText, images, maxTokens);
        case "openrouter":
          return callOpenAIVision(ai, OPENROUTER_URL, system, userText, images, maxTokens);
        default:
          return callOpenAIVision(ai, OPENAI_URL, system, userText, images, maxTokens);
      }
    },
    AI_NOT_CONFIGURED,
  );
  return r.text;
}

/* ------------------------------------------------------------------ */
/* Mock interviews AI — the interview area's own keys, so its use and  */
/* cost are counted on their own. Returns the tokens used with the     */
/* text, and the provider and model that answered.                     */
/* ------------------------------------------------------------------ */

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface ModuleAiResult {
  text: string;
  /** All input tokens, cached ones included. */
  tokensIn: number;
  /** Input tokens the provider served from its cache (charged less). */
  tokensCached: number;
  tokensOut: number;
  provider: AiProvider;
  model: string;
}

export interface ModuleAiOptions extends AiCallOptions, AiUsageTag {
  /** Ask for a JSON object back (OpenAI and OpenRouter honor it; Anthropic is told in the prompt). */
  json?: boolean;
  /** The candidate the call is for (AI usage). */
  userId?: string | null;
  /** The interview it's for, so admin can see its cost by step. */
  interviewId?: string | null;
}

/**
 * OpenAI's newer reasoning models (gpt-5…, gpt-6…, o-series) take
 * max_completion_tokens, no temperature, and a reasoning effort. Interviews
 * run them with as little thinking as each allows, so replies stay quick.
 */
export function reasoningEffortFor(model: string): string | null {
  const m = model.replace(/^openai\//, "").toLowerCase();
  if (/^gpt-6/.test(m)) return "none";
  if (/^gpt-5/.test(m)) return "minimal";
  if (/^o\d/.test(m)) return "low";
  return null;
}

async function chatOpenAiLike(url: string, ai: UserAi, system: string, turns: ChatTurn[], maxTokens: number, opts: ModuleAiOptions): Promise<CallResult> {
  const effort = reasoningEffortFor(ai.model);
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${ai.key}`,
      ...(url.includes("openrouter") ? OPENROUTER_HEADERS : {}),
    },
    body: JSON.stringify({
      model: ai.model,
      ...(effort
        ? url.includes("openrouter")
          ? { max_tokens: maxTokens, reasoning: { effort } }
          : { max_completion_tokens: maxTokens, reasoning_effort: effort }
        : { temperature: opts.temperature ?? 0.4, max_tokens: maxTokens }),
      ...(opts.json ? { response_format: { type: "json_object" } } : {}),
      messages: [{ role: "system", content: system }, ...turns],
    }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
  });
  if (!res.ok) throw new AiHttpError("AI", res.status, await res.text());
  return usageFromOpenAi(await res.json());
}

async function chatAnthropic(ai: UserAi, system: string, turns: ChatTurn[], maxTokens: number, opts: ModuleAiOptions): Promise<CallResult> {
  // Anthropic wants the conversation to start with the user.
  const messages = turns[0]?.role === "assistant" ? [{ role: "user" as const, content: "(The interview begins.)" }, ...turns] : turns;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": ai.key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: ai.model,
      max_tokens: maxTokens,
      ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
      system: opts.json ? `${system}\n\nReply with one JSON object only, no other text.` : system,
      messages,
    }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
  });
  if (!res.ok) throw new AiHttpError("Anthropic", res.status, await res.text());
  return usageFromAnthropic(await res.json());
}

/** One call on the Mock interviews AI keys: a system prompt and the conversation so far. */
export async function moduleAiChat(system: string, turns: ChatTurn[], maxTokens: number, opts: ModuleAiOptions): Promise<ModuleAiResult> {
  const { r, ai } = await runArea(
    "interviews",
    "default",
    { feature: opts.feature, keyKind: "module", userId: opts.userId, interviewId: opts.interviewId },
    (k) =>
      k.provider === "anthropic"
        ? chatAnthropic(k, system, turns, maxTokens, opts)
        : chatOpenAiLike(k.provider === "openrouter" ? OPENROUTER_URL : OPENAI_URL, k, system, turns, maxTokens, opts),
    MODULE_AI_NOT_CONFIGURED,
  );
  return { text: r.text, tokensIn: r.tokensIn, tokensCached: r.tokensCached, tokensOut: r.tokensOut, provider: ai.provider, model: ai.model };
}

/* ------------------------------------------------------------------ */
/* Key tests (D9)                                                      */
/* ------------------------------------------------------------------ */

/** Thrown when the slot being tested has no saved key. */
export const AI_KEY_NOT_SAVED = "AI_KEY_NOT_SAVED";

/**
 * Settings → AI → Test key: a tiny real call with one saved key, once for
 * each different model it's set to use, so a wrong model name shows up too.
 * No failover: this tests that key alone.
 */
export async function testAiKey(area: AiArea, slot: AiSlot): Promise<AiKeyTestResult> {
  const keys = await getAreaKeys(area);
  const k = slot === "primary" ? keys.primary : keys.backup;
  if (!k) throw new Error(AI_KEY_NOT_SAVED);
  const groups = area === "app" ? ["quick", "writing", "reading", "admin"] : ["default"];
  const models = [...new Set(groups.map((g) => modelFor(k, g)))];
  const started = Date.now();
  let tokensIn = 0;
  let tokensOut = 0;
  const answered: string[] = [];
  let reply: string | null = null;
  for (const model of models) {
    const ai: UserAi = { provider: k.provider, key: k.key, model };
    try {
      const r = await logged(ai, { feature: area === "app" ? "key_test" : "module_key_test", keyKind: area === "app" ? "admin" : "module", keySlot: slot }, () =>
        complete(ai, "Reply with the single word OK.", "Test", 16, { timeoutMs: 20_000, temperature: 0 }),
      );
      tokensIn += r.tokensIn;
      tokensOut += r.tokensOut;
      answered.push(r.model || model);
      reply = r.text.slice(0, 80);
    } catch (err) {
      return { ok: false, at: new Date().toISOString(), model, ms: Date.now() - started, tokensIn, tokensOut, reply: null, error: classifyAiFailure(err).kind };
    }
  }
  return { ok: true, at: new Date().toISOString(), model: answered.join(", "), ms: Date.now() - started, tokensIn, tokensOut, reply, error: null };
}
