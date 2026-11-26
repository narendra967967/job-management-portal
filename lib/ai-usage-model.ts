// AI usage (admin Monitoring → AI usage): which feature made each AI call and
// whose key paid for it. Client-safe: shared by the logger (lib/ai-usage.ts),
// the page and its filters. A new AI feature gets a key here and is passed as
// `feature` to the call in lib/ai.ts; the stored value is the key, so labels
// can change freely.

export type AiKeyKind = "user" | "admin" | "module";

export const AI_KEY_KIND_LABELS: Record<AiKeyKind, string> = {
  user: "User's own key",
  admin: "Admin key",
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
  lead_summary: { label: "Job summary", section: "leads", key: "user" },
  fit_score: { label: "Fit score", section: "leads", key: "user" },
  outreach_draft: { label: "Outreach draft", section: "leads", key: "user" },
  contact_parse: { label: "Contact from pasted text", section: "leads", key: "user" },
  add_with_ai: { label: "Add with AI (text)", section: "leads", key: "user" },
  add_with_ai_image: { label: "Add with AI (screenshot)", section: "leads", key: "user" },
  salary_insight: { label: "Salary insight", section: "leads", key: "user" },
  alert_reader: { label: "AI reads forwarded alerts", section: "intake", key: "user" },
  ats_check: { label: "Résumé ATS check", section: "resumes", key: "user" },
  topic_suggest: { label: "Interview topic suggestions", section: "interviews", key: "user" },
  interview_plan: { label: "Interview question plan", section: "interviews", key: "module" },
  interview_turn: { label: "Interviewer replies", section: "interviews", key: "module" },
  interview_report: { label: "Interview report", section: "interviews", key: "module" },
  module_key_test: { label: "Module key test", section: "interviews", key: "module" },
  key_test: { label: "AI key test", section: "settings", key: "user" },
  prompt_test: { label: "Custom prompt test", section: "settings", key: "user" },
  kb_assistant: { label: "Knowledge base assistant", section: "knowledge", key: "admin" },
  price_lookup: { label: "AI model price lookup", section: "settings", key: "admin" },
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
  const status = msg.match(/error (\d{3})/i)?.[1];
  return status ? `http_${status}` : "failed";
}
