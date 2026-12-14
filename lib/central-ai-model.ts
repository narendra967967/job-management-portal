// Central AI (docs/central-ai/spec.md): the two AI areas, their primary and
// backup keys, the App AI model groups, and the per-user AI token limits set
// on each plan. Client-safe: shared by admin Settings → AI, the plan
// editor, the user's AI meter and (from phase 3) the AI engine.

import { aiErrorKind, type AiFeature } from "@/lib/ai-usage-model";
import type { AiProvider } from "@/lib/types";

export type AiArea = "app" | "interviews";
export type AiSlot = "primary" | "backup";

export const AI_AREA_LABELS: Record<AiArea, string> = {
  app: "App AI",
  interviews: "Mock interviews AI",
};

export const AI_SLOT_LABELS: Record<AiSlot, string> = {
  primary: "Primary key",
  backup: "Backup key",
};

export const AI_PROVIDER_LABELS: Record<AiProvider, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  openrouter: "OpenRouter",
};

/** App AI model groups (D4). Each has a primary model and a backup model. */
export type AiModelGroup = "quick" | "writing" | "reading" | "admin";

export const AI_MODEL_GROUPS: { key: AiModelGroup; label: string; features: AiFeature[] }[] = [
  { key: "quick", label: "Quick", features: ["lead_summary", "fit_score", "topic_suggest", "contact_parse"] },
  { key: "writing", label: "Writing", features: ["outreach_draft", "salary_insight", "ats_check", "prompt_test"] },
  { key: "reading", label: "Reading", features: ["alert_reader", "add_with_ai", "add_with_ai_image"] },
  { key: "admin", label: "Admin", features: ["kb_assistant", "price_lookup", "key_test", "prompt_compare"] },
];

/** The App AI group a feature's calls use (D4). Admin-side features and anything unlisted use Admin. */
export function featureGroup(feature: AiFeature): AiModelGroup {
  return AI_MODEL_GROUPS.find((g) => g.features.includes(feature))?.key ?? "admin";
}

/** Whether a feature's tokens count against the user's plan (D15): every App AI
 *  feature except the Admin group (knowledge base, price lookup, key tests). */
export function countsTowardPlan(feature: AiFeature): boolean {
  return featureGroup(feature) !== "admin" && !OWN_LIMIT.has(feature);
}

/** Features each plan counts on their own (a number of ATS reports), so they never use up AI tokens. */
export const OWN_LIMIT: ReadonlySet<AiFeature> = new Set<AiFeature>(["ats_check"]);

/* ---------------- token limits (D11, D14, D20) ---------------- */

export type AiLimitKind = "day" | "month" | "free";

/** Thrown (as "AI_LIMIT_REACHED:day" and so on) when a user's plan limit is used up. */
export const AI_LIMIT_REACHED = "AI_LIMIT_REACHED";

/** What a user sees when a limit is used up. */
export const AI_LIMIT_MESSAGES: Record<AiLimitKind, string> = {
  day: "You've used today's AI allowance. It resets at midnight, or upgrade your plan for more.",
  month: "You've used this month's AI allowance. It resets on the 1st, or upgrade your plan for more.",
  free: "You've used the AI included with the free plan. Upgrade to keep using AI features.",
};

/** The user-facing message for an AI limit error, or null when it's another error. */
export function aiLimitMessage(err: unknown): string | null {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const kind = msg.startsWith(`${AI_LIMIT_REACHED}:`) ? (msg.slice(AI_LIMIT_REACHED.length + 1) as AiLimitKind) : null;
  return kind && kind in AI_LIMIT_MESSAGES ? AI_LIMIT_MESSAGES[kind] : null;
}

/** What users see when AI can't run: no App AI key, or every key failed (admins are alerted). */
export const AI_UNAVAILABLE_MESSAGE = "AI isn't available right now. Please try again in a little while.";
export const AI_FAILED_MESSAGE = "AI couldn't finish that just now. Please try again in a few minutes.";

/**
 * The message a user sees for a failed AI call: the plan limit they reached,
 * AI not being set up, or a plain "try again" for a provider failure. Never
 * the provider's own error text, which can echo account details.
 */
export function aiUserMessage(err: unknown, fallback = AI_FAILED_MESSAGE): string {
  const limit = aiLimitMessage(err);
  if (limit) return limit;
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (/^(ADMIN_|MODULE_)?AI_NOT_CONFIGURED$/.test(msg)) return AI_UNAVAILABLE_MESSAGE;
  if (aiErrorKind(err) !== "failed" || / error \d{3}\b/.test(msg)) return fallback;
  return msg || fallback;
}

/** Tokens a typical AI action uses before there's real data (a summary or a fit score). */
export const DEFAULT_TOKENS_PER_ACTION = 4_000;
/** Rupees per million tokens before there's real data (gpt-6-luna, mostly input). */
export const DEFAULT_COST_PER_MTOK = 15;

/** "About N AI actions": a monthly (or free total) token limit over the average action, rounded down to a round number. */
export function aiActionsEstimate(tokens: number, tokensPerAction: number): number {
  const n = tokens / Math.max(1, tokensPerAction);
  if (n < 10) return Math.floor(n);
  const step = n < 100 ? 10 : n < 1000 ? 50 : n < 10_000 ? 100 : 1000;
  return Math.floor(n / step) * step;
}

/** Model names admins can type: letters, digits and . _ / : - (e.g. openai/gpt-6-luna, claude-sonnet-5). */
export const MODEL_NAME_RE = /^[A-Za-z0-9._/:-]{0,120}$/;

/** The most a plan's token limit can be set to, as a typo guard. */
export const AI_TOKENS_MAX = 10_000_000_000;

/** Tokens in short form for admins: 999, 274.7K, 2.2M, 10B. Show the exact
 *  number with it (components/admin/ui/token-count.tsx). */
export function formatTokens(n: number): string {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

/** A user's share of this month's AI, as a whole percent (D14). */
export function aiUsedPercent(used: number, limit: number | null): number | null {
  if (limit == null) return null;
  if (limit <= 0) return 100;
  return Math.min(100, Math.floor((used / limit) * 100));
}

/** One key's settings as admin sees them. The key itself never leaves the server. */
export interface AiKeySlot {
  provider: AiProvider;
  /** Last 4 characters of the saved key; null = no key saved. */
  keyLast4: string | null;
  lastTest: AiKeyTestResult | null;
}

/** App AI: a model per group, for the primary and the backup key. Blank = provider default. */
export type AiGroupModels = Record<AiModelGroup, { primary: string; backup: string }>;

export interface AiAreaSettings {
  primary: AiKeySlot;
  backup: AiKeySlot;
  /** App AI only. */
  groups?: AiGroupModels;
  /** Mock interviews AI only: one model per key. */
  models?: { primary: string; backup: string };
  /** Set while the primary is being skipped after a key-level failure (D6). */
  skippingPrimaryUntil: string | null;
}

export interface AiKeyTestResult {
  ok: boolean;
  at: string;
  /** The model that answered, as the provider reports it. */
  model: string | null;
  ms: number;
  tokensIn: number;
  tokensOut: number;
  /** The reply, cut short. */
  reply: string | null;
  /** Short error kind on failure (http_401, timeout, failed…). */
  error: string | null;
}


/** A failure in a few plain words, for alert emails and messages: "the key was refused (401)". */
export function aiReasonText(kind: string): string {
  const status = kind.match(/^http_(\d{3})$/)?.[1];
  switch (kind) {
    case "primary_skipped":
      return "the primary key failed recently and is being skipped for a few minutes";
    case "no_primary":
      return "there's no primary key";
    case "timeout":
      return "the provider didn't answer in time";
    case "network":
      return "the provider couldn't be reached";
  }
  if (status === "401" || status === "403") return `the key was refused (${status})`;
  if (status === "402") return "the account is out of credit (402)";
  if (status === "429") return "the provider is rate limiting or the account is over its quota (429)";
  if (status === "404") return "the model wasn't found (404)";
  if (status && status >= "500") return `the provider had a problem of its own (${status})`;
  return status ? `the call failed (${status})` : "the call failed";
}

/** What a failed key test means and what to do, from its error kind (D5, D9). */
export function keyErrorAdvice(error: string | null): { title: string; fix: string; switches: boolean } {
  switch (error) {
    case "http_401":
    case "http_403":
      return { title: "The key was refused", fix: "It's wrong, revoked or for a different provider. Copy it again from the provider's dashboard and check the provider matches.", switches: true };
    case "http_402":
      return { title: "The account is out of credit", fix: "Add credit or raise the spending limit on the provider's billing page.", switches: true };
    case "http_429":
      return { title: "Rate limited or over quota", fix: "The provider is turning requests away. If it lasts, check the account's quota and billing.", switches: true };
    case "http_404":
      return { title: "That model doesn't exist", fix: "Check the model name against the provider's model list. Leave it blank to use the provider's default.", switches: true };
    case "http_500":
    case "http_502":
    case "http_503":
    case "http_504":
    case "http_529":
      return { title: "The provider is having problems", fix: "It's on their side. Try again in a few minutes; the backup key takes over meanwhile.", switches: true };
    case "network":
      return { title: "Couldn't reach the provider", fix: "The connection failed before the provider answered. Check the server's internet access and the provider's status page.", switches: true };
    case "timeout":
      return { title: "No answer in time", fix: "The provider didn't reply within 20 seconds. Try again; if it keeps happening, check the provider's status page.", switches: true };
    case "http_400":
      return { title: "The request was rejected", fix: "Usually a setting the model doesn't accept. Try the provider's default model.", switches: false };
    default:
      return { title: "The call failed", fix: "Check the key, the provider and the model, then test again.", switches: true };
  }
}
