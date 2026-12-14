// The parts of an ATS score and what each is worth (docs/ats-reports/spec.md A4).
// Client-safe. Four are plain checks on the resume's text (lib/ats-reports/
// basic-checks.ts); "ai" ones come from comparing it with the job (engine.ts).

export type AtsPartKey = "keywords" | "role" | "sections" | "impact" | "contact" | "length";

export interface AtsPart {
  key: AtsPartKey;
  label: string;
  /** 0–100 for this part. */
  score: number;
  /** Share of the overall score, in percent. */
  weight: number;
  /** "ai" = from the AI match; "code" = checked directly on the text. */
  source: "ai" | "code";
}

export const ATS_WEIGHTS: Record<AtsPartKey, { label: string; weight: number; source: "ai" | "code" }> = {
  keywords: { label: "Keywords & skills", weight: 35, source: "ai" },
  role: { label: "Role alignment", weight: 20, source: "ai" },
  sections: { label: "Standard sections", weight: 15, source: "code" },
  impact: { label: "Measurable impact", weight: 15, source: "code" },
  contact: { label: "Contact details", weight: 10, source: "code" },
  length: { label: "Length", weight: 5, source: "code" },
};

