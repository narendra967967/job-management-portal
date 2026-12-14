// ATS reports (docs/ats-reports/spec.md): a resume checked against one job, kept
// as a report. Client-safe. The parts of the score and their weights are in
// lib/ats-model.ts.

import type { AtsPart, AtsPartKey } from "@/lib/ats-model";

export const ATS_REPORTS_PATH = "/ats-reports";
/** The menu item and the page's heading (owner, December 14, 2026). */
export const ATS_REPORTS_TITLE = "ATS Check and Report";

export const ATS_FORM_LIMITS = { fileMb: 5, role: 100, minText: 400, minJd: 100, paste: 20_000 } as const;

/** What the resume was checked against. */
export type AtsTargetKind = "role" | "jd" | "lead";

export const TARGET_LABELS: Record<AtsTargetKind, string> = {
  role: "Role",
  jd: "Job description",
  lead: "Lead",
};

export interface AtsReportSummary {
  id: string;
  /** ISO date and time. */
  date: string;
  /** failed: the check didn't finish, and didn't count toward the plan. */
  status: "running" | "ready" | "failed";
  /** Ready, and not opened yet. */
  isNew: boolean;
  resumeLabel: string;
  resumeId?: string;
  kind: AtsTargetKind;
  /** The role it was checked for. */
  role: string;
  company?: string;
  leadId?: string;
  score: number;
  found: number;
  missing: number;
}

export interface AtsKeyword {
  term: string;
  found: boolean;
  /** The job asks for it outright; the rest are nice to have. */
  must: boolean;
}

export interface AtsFix {
  part: AtsPartKey;
  level: "high" | "medium" | "low";
  title: string;
  detail: string;
}

export interface AtsRewrite {
  before: string;
  /** Square brackets mark facts only the person knows; numbers are never made up. */
  after: string;
  why: string;
}

/** One thing a system picks out of the resume's text, or fails to. */
export interface AtsReadItem {
  label: string;
  value: string | null;
}

/** What a check finds, stored with the report. */
export interface AtsResultData {
  parts: AtsPart[];
  fixes: AtsFix[];
  keywords: AtsKeyword[];
  contact: AtsReadItem[];
  sections: { label: string; found: boolean }[];
  words: number;
  rewrites: AtsRewrite[];
}

export interface AtsReport extends AtsReportSummary, AtsResultData {
  /** The last report for the same job, for the comparison. */
  previous: { score: number; parts: Partial<Record<AtsPartKey, number>> } | null;
}

/** Score bands: 80 and up, 60 to 79, below 60. */
export function atsBand(score: number) {
  if (score >= 80) return { word: "Strong", ring: "stroke-emerald-500", text: "text-emerald-700", fill: "bg-emerald-500", chip: "border-emerald-200 bg-emerald-50 text-emerald-800" };
  if (score >= 60) return { word: "Decent", ring: "stroke-amber-500", text: "text-amber-700", fill: "bg-amber-500", chip: "border-amber-200 bg-amber-50 text-amber-800" };
  return { word: "Needs work", ring: "stroke-rose-500", text: "text-rose-700", fill: "bg-rose-500", chip: "border-rose-200 bg-rose-50 text-rose-700" };
}

export type AtsBandKey = "strong" | "decent" | "weak";
export const atsBandKey = (score: number): AtsBandKey => (score >= 80 ? "strong" : score >= 60 ? "decent" : "weak");
