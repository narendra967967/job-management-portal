// Central AI (docs/central-ai/spec.md): the two AI areas, their primary and
// backup keys, the App AI model groups, AI credit weights and the Free plan
// spending cap. Client-safe: shared by admin Settings → AI, the plan editor,
// the user's credit meter and (from phase 3) the AI engine.

import type { AiFeature } from "@/lib/ai-usage-model";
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
  { key: "admin", label: "Admin", features: ["kb_assistant", "price_lookup", "key_test"] },
];

/** Features that spend a user's AI credits, with their default weight (D10). */
export const DEFAULT_CREDIT_WEIGHTS: Partial<Record<AiFeature, number>> = {
  lead_summary: 1,
  fit_score: 1,
  topic_suggest: 1,
  contact_parse: 1,
  prompt_test: 1,
  outreach_draft: 2,
  add_with_ai: 2,
  alert_reader: 2,
  salary_insight: 3,
  ats_check: 3,
  add_with_ai_image: 3,
};

export const CREDIT_WEIGHT_MAX = 50;

/** The Free plan's shared spending cap (D12), in rupees. */
export const DEFAULT_FREE_CAP = { perDayRupees: 20, perMonthRupees: 300 };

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

export interface AiCreditsSettings {
  weights: Partial<Record<AiFeature, number>>;
  freeCap: { perDayRupees: number; perMonthRupees: number };
  /** What Free-plan users have spent today and this month, in rupees. */
  freeSpent: { today: number; month: number };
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
    case "timeout":
      return { title: "No answer in time", fix: "The provider didn't reply within 20 seconds. Try again; if it keeps happening, check the provider's status page.", switches: true };
    case "http_400":
      return { title: "The request was rejected", fix: "Usually a setting the model doesn't accept. Try the provider's default model.", switches: false };
    default:
      return { title: "The call failed", fix: "Check the key, the provider and the model, then test again.", switches: true };
  }
}
