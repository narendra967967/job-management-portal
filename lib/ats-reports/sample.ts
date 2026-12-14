// Sample ATS reports for the first version of the screens. Everybody and every
// company here is made up. Goes away when reports are stored (step 3).

import { ATS_WEIGHTS, type AtsPart, type AtsPartKey } from "@/lib/ats-model";
import type { AtsReport, AtsReportSummary } from "./model";

const parts = (scores: Record<AtsPartKey, number>): AtsPart[] =>
  (Object.keys(ATS_WEIGHTS) as AtsPartKey[]).map((key) => ({ key, ...ATS_WEIGHTS[key], score: scores[key] }));

const overall = (p: AtsPart[]) => Math.round(p.reduce((sum, x) => sum + (x.score * x.weight) / 100, 0));

const NOW = parts({ keywords: 62, role: 74, sections: 75, impact: 50, contact: 80, length: 100 });
const BEFORE = { keywords: 48, role: 70, sections: 75, impact: 33, contact: 80, length: 75 };

const KEYWORDS: AtsReport["keywords"] = [
  { term: "Stakeholder management", found: true, must: true },
  { term: "Agile", found: true, must: true },
  { term: "Jira", found: true, must: true },
  { term: "Risk management", found: false, must: true },
  { term: "Budget ownership", found: false, must: true },
  { term: "Vendor management", found: false, must: true },
  { term: "Project planning", found: true, must: true },
  { term: "SQL", found: true, must: false },
  { term: "Confluence", found: true, must: false },
  { term: "Release planning", found: true, must: false },
  { term: "Power BI", found: false, must: false },
  { term: "PMP", found: false, must: false },
];

export const SAMPLE_REPORT: AtsReport = {
  id: "sample-1",
  date: "2026-12-14T05:40:00.000Z",
  resumeLabel: "Project manager resume",
  kind: "jd",
  role: "Technical Project Manager",
  company: "Northwind Systems",
  score: overall(NOW),
  found: KEYWORDS.filter((k) => k.found).length,
  missing: KEYWORDS.filter((k) => !k.found).length,
  parts: NOW,
  previous: { score: 58, parts: BEFORE },
  fixes: [
    {
      part: "keywords",
      level: "high",
      title: "Show your risk, budget and vendor work",
      detail: "The job asks for all three and your resume mentions none of them. If you've done this work, name it in your last two roles.",
    },
    {
      part: "impact",
      level: "high",
      title: "Put numbers on more of your achievements",
      detail: "Only 3 of your lines have a number. Aim for 6: team size, money, time saved or how many projects you ran.",
    },
    {
      part: "sections",
      level: "medium",
      title: "Add a section titled Skills",
      detail: "Your skills are spread through the text. A system looks for a heading it knows, then reads the list under it.",
    },
    {
      part: "contact",
      level: "low",
      title: "Add your LinkedIn link",
      detail: "It goes next to your email and phone number at the top.",
    },
  ],
  keywords: KEYWORDS,
  contact: [
    { label: "Name", value: "Riya Sample" },
    { label: "Email", value: "riya@example.com" },
    { label: "Phone", value: "+91 90000 00000" },
    { label: "LinkedIn", value: null },
  ],
  sections: [
    { label: "Summary", found: true },
    { label: "Experience", found: true },
    { label: "Education", found: true },
    { label: "Skills", found: false },
  ],
  words: 612,
  rewrites: [
    {
      before: "Responsible for handling client projects and coordinating with teams.",
      after: "Led [number] client projects from planning to launch, coordinating [number] people across engineering, design and QA.",
      why: "Says what you led and how big it was, instead of what you were responsible for.",
    },
    {
      before: "Worked on reducing delays in delivery.",
      after: "Cut late deliveries from [number] to [number] a quarter by adding a weekly risk review with vendors.",
      why: "Shows the result, and brings in risk and vendor work if that's how you did it.",
    },
  ],
};

export const SAMPLE_REPORTS: AtsReportSummary[] = [
  SAMPLE_REPORT,
  { id: "sample-2", date: "2026-12-12T11:05:00.000Z", resumeLabel: "Project manager resume", kind: "jd", role: "Technical Project Manager", company: "Northwind Systems", score: 58, found: 5, missing: 7 },
  { id: "sample-3", date: "2026-12-11T08:20:00.000Z", resumeLabel: "Delivery lead resume", kind: "lead", role: "Delivery Lead", company: "Corewave", score: 84, found: 11, missing: 2 },
  { id: "sample-4", date: "2026-12-09T15:45:00.000Z", resumeLabel: "General resume", kind: "role", role: "Program Manager", score: 66, found: 8, missing: 4 },
  { id: "sample-5", date: "2026-12-05T06:30:00.000Z", resumeLabel: "General resume", kind: "role", role: "Scrum Master", score: 47, found: 4, missing: 8 },
];

/** Every sample row opens the one full sample report, under its own name and score. */
export function sampleReport(id: string): AtsReport | null {
  if (id === SAMPLE_REPORT.id) return SAMPLE_REPORT;
  const row = SAMPLE_REPORTS.find((r) => r.id === id);
  return row ? { ...SAMPLE_REPORT, id: row.id, date: row.date, resumeLabel: row.resumeLabel, kind: row.kind, role: row.role, company: row.company, previous: null } : null;
}
