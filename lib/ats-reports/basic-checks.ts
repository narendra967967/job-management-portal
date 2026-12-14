// The ATS checks that need no AI: standard sections, contact details, lines with
// numbers and length. They run in a moment and cost nothing, so the public page
// can run them before anyone signs up, and what it says it found is what the
// full report shows. Client-safe, no imports beyond types.

import type { AtsPartKey } from "@/lib/ats-model";
import type { AtsFix, AtsReadItem } from "./model";

export interface BasicChecks {
  scores: Record<Exclude<AtsPartKey, "keywords" | "role">, number>;
  fixes: AtsFix[];
  contact: AtsReadItem[];
  sections: { label: string; found: boolean }[];
  words: number;
}

const SECTIONS: [string, RegExp][] = [
  ["Summary", /\b(summary|profile|objective|about me)\b/i],
  ["Experience", /\b(experience|employment|work history|career history)\b/i],
  ["Education", /\b(education|academic|qualifications?)\b/i],
  ["Skills", /\b(skills|competencies|expertise|technologies|tech stack)\b/i],
];

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]*\w/;
const PHONE = /\+?\d[\d\s().-]{8,}\d/;
const LINKEDIN = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[\w%-]+/i;

const TARGET_NUMBERS = 6;

const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0]);

/** The name, when the top line looks like one. Never reported as missing: we can't be sure. */
function nameAtTop(lines: string[]): string | null {
  const first = (lines[0] ?? "").replace(/\*|#/g, "").trim();
  const words = first.split(/\s+/);
  return first.length <= 45 && words.length >= 2 && words.length <= 5 && /^[\p{L} .'’-]+$/u.test(first) && !SECTIONS.some(([, re]) => re.test(first)) && !/resume|résumé|curriculum/i.test(first) ? first : null;
}

export function runBasicChecks(raw: string): BasicChecks {
  const text = raw.replace(/\r/g, "");
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const words = text.split(/\s+/).filter(Boolean).length;
  const fixes: AtsFix[] = [];

  // Headings are short lines; a word found only inside a longer line gets half credit.
  const short = lines.filter((l) => l.length <= 40);
  let sectionScore = 0;
  const sections = SECTIONS.map(([label, re]) => {
    const heading = short.some((l) => re.test(l));
    if (heading) sectionScore += 25;
    else if (lines.some((l) => re.test(l))) sectionScore += 12;
    return { label, found: heading };
  });
  const missing = sections.filter((s) => !s.found).map((s) => s.label);
  if (missing.length)
    fixes.push({
      part: "sections",
      level: missing.length > 1 || missing.includes("Experience") ? "high" : "medium",
      title: missing.length > 1 ? `Add sections titled ${list(missing)}` : `Add a section titled ${missing[0]}`,
      detail: "A system looks for headings it knows and reads what's under them. Put each heading on a line of its own.",
    });

  const email = EMAIL.exec(text)?.[0] ?? null;
  const phone = PHONE.exec(text)?.[0].trim() ?? null;
  const linkedin = LINKEDIN.exec(text)?.[0] ?? null;
  if (!email) fixes.push({ part: "contact", level: "high", title: "Add your email address", detail: "Put it at the top, on its own line. Without it, nobody can write back." });
  if (!phone) fixes.push({ part: "contact", level: "high", title: "Add your phone number", detail: "Put it at the top, next to your email." });
  if (!linkedin) fixes.push({ part: "contact", level: "low", title: "Add your LinkedIn link", detail: "It goes next to your email and phone number at the top." });

  // A line with a number left once years, dates and contact details are taken
  // out ("185 live sites", "40%", "25-member team", "12+ products").
  const numbers = lines.filter((l) => {
    if (/@|linkedin\.com/i.test(l) || PHONE.test(l)) return false;
    const rest = l.replace(/^\s*\d+[.)]\s+/, "").replace(/\b(19|20)\d{2}\b/g, "").replace(/\b\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?\b/g, "");
    return /\d/.test(rest);
  }).length;
  if (numbers < TARGET_NUMBERS)
    fixes.push({
      part: "impact",
      level: numbers < 3 ? "high" : "medium",
      title: numbers ? "Put numbers on more of your achievements" : "Put numbers on your achievements",
      detail: `${numbers === 0 ? "None" : `Only ${numbers}`} of your lines ${numbers === 1 || numbers === 0 ? "has" : "have"} a number. Aim for ${TARGET_NUMBERS}: team size, money, time saved or how many projects you ran.`,
    });

  let length = 100;
  if (words < 400) {
    length = words >= 300 ? 75 : words >= 200 ? 50 : 25;
    fixes.push({ part: "length", level: "medium", title: "Say more about your recent work", detail: `Your resume has ${words} words. Between 400 and 900 gives a system enough to match.` });
  } else if (words > 900) {
    length = words <= 1200 ? 75 : words <= 1600 ? 50 : 25;
    fixes.push({ part: "length", level: "medium", title: "Trim your resume", detail: `It has ${words.toLocaleString("en-IN")} words. Shorten the older roles and keep it under about 900.` });
  }

  const name = nameAtTop(lines);
  return {
    scores: {
      sections: sectionScore,
      impact: Math.min(100, Math.round((numbers / TARGET_NUMBERS) * 100)),
      contact: (email ? 40 : 0) + (phone ? 40 : 0) + (linkedin ? 20 : 0),
      length,
    },
    fixes,
    contact: [...(name ? [{ label: "Name", value: name }] : []), { label: "Email", value: email }, { label: "Phone", value: phone }, { label: "LinkedIn", value: linkedin }],
    sections,
    words,
  };
}
