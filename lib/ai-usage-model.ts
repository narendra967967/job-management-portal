// AI usage (admin Monitoring → AI usage): which feature made each AI call and
// whose key paid for it. Client-safe: shared by the logger (lib/ai-usage.ts),
// the page and its filters. A new AI feature gets a key here and is passed as
// `feature` to the call in lib/ai.ts; the stored value is the key, so labels
// can change freely.

export type AiKeyKind = "user" | "admin" | "module";

// Central AI (docs/central-ai/spec.md D17): "admin" is the App AI key, used
// for every user feature and the admin tools; "user" rows are from before,
// when users brought their own key.
export const AI_KEY_KIND_LABELS: Record<AiKeyKind, string> = {
  user: "User's own key (before central AI)",
  admin: "App key",
  module: "Mock interviews key",
};

export type AiSection = "leads" | "intake" | "resumes" | "interviews" | "settings" | "knowledge";

export const AI_SECTION_LABELS: Record<AiSection, string> = {
  leads: "Leads",
  intake: "Email intake",
  resumes: "Resumes",
  interviews: "Mock interviews",
  settings: "Settings",
  knowledge: "Knowledge base",
};

export const AI_FEATURES = {
  lead_summary: { label: "Job summary", section: "leads", key: "admin" },
  fit_score: { label: "Fit score", section: "leads", key: "admin" },
  outreach_draft: { label: "Outreach draft", section: "leads", key: "admin" },
  contact_parse: { label: "Contact from pasted text", section: "leads", key: "admin" },
  add_with_ai: { label: "Add with AI (text)", section: "leads", key: "admin" },
  add_with_ai_image: { label: "Add with AI (screenshot)", section: "leads", key: "admin" },
  salary_insight: { label: "Salary insight", section: "leads", key: "admin" },
  alert_reader: { label: "AI reads forwarded alerts", section: "intake", key: "admin" },
  ats_check: { label: "ATS report", section: "resumes", key: "admin" },
  topic_suggest: { label: "Interview topic suggestions", section: "interviews", key: "admin" },
  interview_brief: { label: "Interview job brief and fit", section: "interviews", key: "module" },
  interview_plan: { label: "Interview question plan", section: "interviews", key: "module" },
  interview_turn: { label: "Interviewer replies", section: "interviews", key: "module" },
  interview_report: { label: "Interview report", section: "interviews", key: "module" },
  interview_voice: { label: "Interviewer's voice", section: "interviews", key: "module" },
  interview_voice_sample: { label: "Voice samples", section: "interviews", key: "module" },
  module_key_test: { label: "Module key test", section: "interviews", key: "module" },
  interview_prompt_compare: { label: "Interview prompt comparison", section: "interviews", key: "module" },
  key_test: { label: "AI key test", section: "settings", key: "admin" },
  prompt_test: { label: "Custom prompt comparison", section: "settings", key: "admin" },
  kb_assistant: { label: "Knowledge base assistant", section: "knowledge", key: "admin" },
  price_lookup: { label: "AI model price lookup", section: "settings", key: "admin" },
  prompt_compare: { label: "Prompt comparison", section: "settings", key: "admin" },
} as const satisfies Record<string, { label: string; section: AiSection; key: AiKeyKind }>;

export type AiFeature = keyof typeof AI_FEATURES;

export const isAiFeature = (v: string): v is AiFeature => v in AI_FEATURES;

/** Label for a stored feature, including ones since renamed or removed. */
export function aiFeatureLabel(v: string): string {
  return isAiFeature(v) ? AI_FEATURES[v].label : v;
}

/** Cost in paise from tokens and per-million prices. Cached input is charged at
 *  its own price when one is set, otherwise as normal input. */
export function aiCostPaise(
  t: { tokensIn: number; tokensCached: number; tokensOut: number },
  p: { inputPerMTok: number; cachedPerMTok: number; outputPerMTok: number },
): number {
  const cached = p.cachedPerMTok > 0 ? Math.min(t.tokensCached, t.tokensIn) : 0;
  return ((t.tokensIn - cached) * p.inputPerMTok + cached * p.cachedPerMTok + t.tokensOut * p.outputPerMTok) / 1_000_000;
}

/** A short reason for a failed call, from the error the provider call threw. */
export function aiErrorKind(err: unknown): string {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  if (/timeout|aborted/i.test(msg)) return "timeout";
  if (/fetch failed|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|socket hang up/i.test(msg)) return "network";
  const status = msg.match(/error (\d{3})/i)?.[1];
  return status ? `http_${status}` : "failed";
}
