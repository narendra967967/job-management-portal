// Phase 1 of central AI (docs/central-ai/spec.md): mock data for the new admin
// screens, until phase 2 adds the tables and phase 3 wires them. Delete with
// the phase 3 commit.

import type { AiAllowanceSettings, AiAreaSettings } from "@/lib/central-ai-model";
import { DEFAULT_FREE_TOKEN_CAP } from "@/lib/central-ai-model";

const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

export const MOCK_AI_AREAS: Record<"app" | "interviews", AiAreaSettings> = {
  app: {
    primary: {
      provider: "openrouter",
      keyLast4: "9f2c",
      lastTest: { ok: true, at: at(42), model: "openai/gpt-6-luna-20261020", ms: 1180, tokensIn: 21, tokensOut: 2, reply: "OK", error: null },
    },
    backup: { provider: "openai", keyLast4: null, lastTest: null },
    groups: {
      quick: { primary: "openai/gpt-6-luna", backup: "" },
      writing: { primary: "openai/gpt-6.2-sol", backup: "" },
      reading: { primary: "openai/gpt-6-luna", backup: "" },
      admin: { primary: "", backup: "" },
    },
    skippingPrimaryUntil: null,
  },
  interviews: {
    primary: {
      provider: "openai",
      keyLast4: "a71d",
      lastTest: { ok: true, at: at(60 * 26), model: "gpt-6-luna-2026-10-20", ms: 940, tokensIn: 18, tokensOut: 2, reply: "OK", error: null },
    },
    backup: {
      provider: "openrouter",
      keyLast4: "03be",
      lastTest: { ok: false, at: at(60 * 26), model: null, ms: 610, tokensIn: 0, tokensOut: 0, reply: null, error: "http_402" },
    },
    models: { primary: "gpt-6-luna", backup: "openai/gpt-6-luna" },
    skippingPrimaryUntil: null,
  },
};

export const MOCK_AI_ALLOWANCE: AiAllowanceSettings = {
  freeCap: { ...DEFAULT_FREE_TOKEN_CAP },
  freeUsed: { today: 412_000, month: 7_930_000 },
};

/** A user's AI tokens this month, for the meter in their Settings. */
export const MOCK_USER_TOKENS = { used: 1_240_000, limit: 2_200_000 as number | null };

/** Real cost per million tokens over the last 30 days, in rupees (phase 4 reads AI usage). */
export const MOCK_COST_PER_MTOK = 15;
