import { getAppName } from "@/lib/branding";
import { supportedSiteExamples } from "@/lib/email-intake-data";
import { absoluteUrl } from "@/lib/site-url";
import { freeStartLabel } from "@/lib/plans";
import { getPricingPlans } from "@/lib/pricing";
import { upgradeSentence } from "@/lib/plan-highlights";
import { getPublicAiInterviews } from "@/lib/mock-interviews/public";
import { publicAtsCheckOpen } from "@/lib/ats-reports/public";
import { rupees } from "@/lib/mock-interviews/model";
import { LEGAL_PAGES } from "@/lib/legal-dates";
import { ADVICE_PATH } from "@/lib/career-advice/model";
import { publishedArticles } from "@/lib/career-advice/data";

// /llms.txt: a plain summary of the product for AI assistants and answer
// engines (llmstxt.org format). Follows the public-copy rules (December 18,
// 2026): what people get, never how it works inside (no AI keys, allowances,
// processing or timings), the public site's words (resume, jobs) and audience
// (anyone looking for a job, students especially). Pages are listed only while open.

export const dynamic = "force-dynamic";

export async function GET() {
  const [appName, sites, freeStart, pricingPlans, ai, ats, articles] = await Promise.all([
    getAppName(),
    supportedSiteExamples().catch(() => "LinkedIn and Naukri"),
    freeStartLabel().catch(() => ({ label: "free trial", trialDays: 14 })),
    getPricingPlans(),
    getPublicAiInterviews(), // null while AI mock interviews are on Coming soon
    publicAtsCheckOpen().catch(() => false),
    publishedArticles(),
  ]);
  const upgrade = upgradeSentence(pricingPlans, 20, { words: "public" });
  const page = (path: string, label: string, about = "") => `- [${label}](${absoluteUrl(path)})${about ? `: ${about}` : ""}`;

  const body = `# ${appName}

> ${appName} helps people keep their job search in one place and practice for interviews before the real ones. It turns the job alerts they already get into one list of jobs, checks their resume against each job, and${ai ? " lets them practice the interview with an AI interviewer" : " helps them prepare strong applications"}. It never applies to jobs or sends messages on anyone's behalf.

## What it offers

- **Job tracker:** job alerts from sites like ${sites}, and many more, arrive in one list by themselves once the user sets up a Gmail filter. Any other job can be added by pasting the post or a screenshot. Each job moves through New, Shortlisted, Applied, Interview and Offer Received, as a board or a list, with Top Choices, reminders, to-dos and recruiter contacts.
- **Fit and summaries:** a short summary of each role and a fit score against the user's resume, with salary estimates on some plans.
- **Resume ATS checker:** a score out of 100, the job's keywords the resume is missing, what to fix first, and stronger versions of the user's own lines. It never makes up facts about the user.${ats ? " The check is free to start on the website; the full report needs a free account." : ""}${
    ai
      ? `\n- **AI mock interviews:** practice the round you're facing with an AI interviewer who knows your resume and the job, asks out loud and follows up on thin answers. A report scores five skills and shows stronger versions of weak answers. From ${rupees(ai.fromPerMinutePaise)} a minute, ${ai.durations.length > 1 ? `${ai.durations.slice(0, -1).join(", ")} or ${ai.durations[ai.durations.length - 1]}` : ai.durations[0]} minutes long. The idea: make your mistakes in practice, not in the real interview.`
      : ""
  }
- **Expert interviews:** practice with an experienced professional from your field. Coming soon, with a waitlist.
- **Messages to recruiters:** help writing outreach and follow-ups; the user edits and sends them.

## Who it is for

Anyone looking for a job, whatever their experience, and students especially: people who would rather apply carefully to fewer, well-matched jobs than send a hundred applications they can't keep track of.

## Key facts

- Not an auto-apply tool: the user always reviews, applies and sends.
- Privacy: it never opens the user's inbox; it only receives the job alerts they choose to send. Data is never sold or used for ads.
- AI is built in, with nothing to set up.
- Plans: new accounts start with a ${freeStart.label}, with no card needed, and plans never renew by themselves.${upgrade ? ` ${upgrade}` : ""} Prices are on the pricing page.

## Pages

${[
  page("/", "Home", "product overview and FAQ"),
  page("/job-tracker", "Job tracker", "how the job list works"),
  ...(ats ? [page("/resume-ats-checker", "Resume ATS checker", "check a resume against a job")] : []),
  ...(ai ? [page("/ai-mock-interviews", "AI mock interviews", "practice interviews and what they cost")] : []),
  page("/expert-interviews", "Expert interviews", "coming soon, with a waitlist"),
  page("/pricing", "Pricing", "plans, prices and what each includes"),
  page("/help", "Guides", "step-by-step help"),
  page("/about", "About", "who we are and how to reach us"),
  page("/signup", "Sign up", "start a free account"),
].join("\n")}
${articles.length ? `\n## Career advice\n\n${articles.map((a) => page(`${ADVICE_PATH}/${a.slug}`, a.title, a.summary)).join("\n")}\n` : ""}
## Policies

${(Object.keys(LEGAL_PAGES) as (keyof typeof LEGAL_PAGES)[]).map((p) => page(p, LEGAL_PAGES[p].title)).join("\n")}
`;

  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
