// How the fit score and outreach draft requests are put together. Shared by
// the real features (actions/ai.ts) and admin's prompt comparison
// (actions/admin-prompt-compare.ts), so a comparison sends exactly what the
// feature would. Pure; safe anywhere.

/** The job description sent for a fit score. */
export const FIT_JD_CHARS = 12000;
/** Enough résumé for the draft to pick out real experience without a huge prompt. */
export const DRAFT_RESUME_CHARS = 8000;

/** The score prompt plus a reply format the app can read, whatever the prompt says. */
export function fitScoreSystem(base: string): string {
  return `${base}\n\nReply with ONLY minified JSON: {"score": <integer 0-100>, "rationale": "<one sentence>"}. No other text.`;
}

export function fitScoreContext(p: {
  title: string;
  company: string;
  jd: string;
  resumeLabel: string;
  resumeText: string;
  career?: string;
}): string {
  return [
    `Role: ${p.title} at ${p.company}`,
    `Job description:\n${p.jd.slice(0, FIT_JD_CHARS)}`,
    `Candidate resume (${p.resumeLabel}):\n${p.resumeText}`,
    ...(p.career ? [`Candidate's career profile (their stated goals and skills; the resume is the evidence):\n${p.career}`] : []),
  ].join("\n\n");
}

/** The score and reason from the AI's reply, or null when there's no score in it. */
export function parseFitScore(raw: string): { score: number; rationale: string } | null {
  const json = raw.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  let score: number | undefined;
  let rationale = "";
  try {
    const parsed = JSON.parse(json) as { score?: unknown; rationale?: unknown };
    score = Math.round(Number(parsed.score));
    rationale = (parsed.rationale ?? "").toString();
  } catch {
    // Fallback for a non-JSON custom prompt: take the first 0–100 number.
    const m = raw.match(/\b(100|\d{1,2})\b/);
    if (m) {
      score = Number(m[1]);
      rationale = raw.trim().slice(0, 300);
    }
  }
  if (score === undefined || !Number.isFinite(score)) return null;
  return { score: Math.max(0, Math.min(100, score)), rationale };
}

export function draftContext(p: {
  messageType: string;
  recipientName: string;
  recipientTitle?: string | null;
  connection: string;
  title: string;
  company: string;
  jobContext: string;
  resume?: { label: string; text: string } | null;
  career?: string;
}): string {
  const resumeText = p.resume?.text?.trim();
  return [
    `Message type: ${p.messageType}`,
    `Recipient: ${p.recipientName}${p.recipientTitle ? `, ${p.recipientTitle}` : ""} (${p.connection})`,
    `Role: ${p.title} at ${p.company}`,
    `Job context: ${p.jobContext}`,
    ...(resumeText ? [`My resume (${p.resume!.label}):\n${resumeText.slice(0, DRAFT_RESUME_CHARS)}`] : []),
    ...(p.career ? [`My career profile:\n${p.career}`] : []),
  ].join("\n");
}
