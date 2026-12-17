// The public Resume ATS checker (docs/ats-reports/spec.md, step 4; page copy
// approved December 17, 2026: docs/website/resume-ats-checker-copy.md). The form
// does a few quick checks without AI; the full report needs a free account. A 404
// while sign-up is closed or the sign-up plan has no reports. Indexed and in the
// sitemap while open. Checks per plan come from each plan's ATS setting.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Check, Columns3, FileText, ListChecks, ShieldCheck, Tags, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-chrome";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { BackToTop } from "@/components/marketing/back-to-top";
import { FaqCards } from "@/components/marketing/faq-cards";
import { Phrases } from "@/components/marketing/phrases";
import { SOFT_BUTTON } from "@/components/marketing/button-styles";
import { AtsSampleReport } from "@/components/marketing/ats-sample-report";
import { PublicAtsCheck } from "@/components/ats/public-ats-check";
import { ACTION_BUTTON_BG } from "@/components/ui/button";
import { captchaSiteKey } from "@/lib/captcha";
import { getSessionUserId } from "@/lib/current-user";
import { getAppName } from "@/lib/branding";
import { getPricingPlans, type PublicPlan } from "@/lib/pricing";
import { durationText } from "@/lib/ats-reports/config-model";
import { ATS_FORM_LIMITS } from "@/lib/ats-reports/model";
import { getAtsConfig, publicAtsCheckOpen } from "@/lib/ats-reports/public";
import { guardMaintenance } from "@/lib/maintenance";
import { absoluteUrl, siteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

const PATH = "/resume-ats-checker";
const DESCRIPTION = "Check your resume against the job you want. See your ATS score, the keywords you're missing and what to fix first. Free.";

export async function generateMetadata(): Promise<Metadata> {
  const appName = await getAppName();
  const title = `Free Resume ATS Checker: See What to Fix First | ${appName}`;
  return {
    title: { absolute: title },
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { type: "website", url: PATH, title, description: DESCRIPTION, siteName: appName },
    twitter: { card: "summary_large_image", title, description: DESCRIPTION },
  };
}

const heading = "text-[1.75rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl";
const AFTER: Record<string, string> = { day: "a day", month: "a month", total: "in total" };

/** "Free includes 2 checks in total. Pro includes 10 a day." Plans with 0 aren't mentioned. */
function checksLine(plans: PublicPlan[]): string {
  return plans
    .filter((p) => p.atsReportsLimit !== 0)
    .map((p, i) => {
      const v = p.atsReportsLimit;
      const what = v === null ? "unlimited checks" : i === 0 ? `${v} ${v === 1 ? "check" : "checks"} ${AFTER[p.atsReportsPeriod] ?? ""}` : `${v} ${AFTER[p.atsReportsPeriod] ?? ""}`;
      return `${p.name} includes ${what.trim()}.`;
    })
    .join(" ");
}

export default async function ResumeAtsCheckerPage() {
  await guardMaintenance();
  if (!(await publicAtsCheckOpen())) notFound();
  const [sessionId, siteKey, config, plans, appName] = await Promise.all([getSessionUserId(), captchaSiteKey(), getAtsConfig(), getPricingPlans(), getAppName()]);
  const keptFor = durationText(config.holdMinutes);
  const free = plans.find((p) => p.isFree && p.atsReportsLimit !== 0);
  const perPlan = checksLine(plans);

  const FAQ_ITEMS = [
    {
      q: "What is an ATS?",
      a: "An applicant tracking system is the software many employers use to collect and sort the resumes they get. If yours doesn't show the words a job asks for, or the system can't read part of it, it can be passed over before a person sees it.",
    },
    {
      q: "Is it free?",
      a: `Yes. Checking is free, and so is the account you need to see your report.${free ? ` ${free.name} includes ${free.atsReportsLimit === null ? "unlimited reports" : `${free.atsReportsLimit} ${free.atsReportsLimit === 1 ? "report" : "reports"} ${AFTER[free.atsReportsPeriod] ?? ""}`.trim()}.` : ""}`,
    },
    {
      q: "Why do I need an account to see the report?",
      a: "So your report is kept and you can come back to it, compare it with your next check, and use it with the jobs you're tracking.",
    },
    {
      q: "Which files can I use?",
      a: `PDF or Word (.docx), up to ${ATS_FORM_LIMITS.fileMb} MB, or paste the text. An old Word file (.doc) needs saving as .docx or PDF first.`,
    },
    {
      q: "What happens to my resume?",
      a: `If you don't create an account, we delete your resume and the job after ${keptFor}. If you do, they become your first report and your resume is saved in your account. We never share it with employers.`,
    },
    {
      q: "Will a high score get me the interview?",
      a: "No checker can promise that. A good score means the software can read your resume and finds what the job asks for, so a person is more likely to see it. The rest is up to your experience and how you tell it.",
    },
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: `${appName} resume ATS checker`,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        description: DESCRIPTION,
        url: absoluteUrl(PATH),
        provider: { "@type": "Organization", name: appName, url: siteUrl() },
        offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
      },
      { "@type": "FAQPage", mainEntity: FAQ_ITEMS.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
    ],
  };

  return (
    <div className="relative isolate min-h-dvh">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <GlassBackdrop />
      <PublicHeader />

      <main>
        {/* 1. Hero and the form */}
        <section id="check" className="mx-auto max-w-5xl scroll-mt-24 px-4 pt-12 pb-16 sm:px-6 lg:pt-16 lg:pb-24">
          <div className="mx-auto max-w-2xl text-center">
            <h1 className="text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl">
              <Phrases text="Will your resume | get past the software?" />
            </h1>
            <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
              Many employers sort resumes with an applicant tracking system before anyone reads them. Add yours and the job you want, and see what to fix first.
            </p>
          </div>
          <div className="mt-10">
            {sessionId ? (
              <div className="glass rounded-3xl p-8 text-center">
                <p className="text-sm text-muted-foreground">You&apos;re logged in, so every check is kept in your account.</p>
                <Link href="/ats-reports" className={`mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium ${ACTION_BUTTON_BG}`}>
                  Open ATS Check and Report <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
            ) : (
              <>
                <PublicAtsCheck captchaSiteKey={siteKey} keptFor={keptFor} />
                <ul className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
                  {["Free, no card needed", "PDF, Word or pasted text", `Deleted after ${keptFor} if you don't sign up`].map((t) => (
                    <li key={t} className="flex items-center gap-1.5">
                      <Check className="size-4 text-emerald-600" aria-hidden /> {t}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>

        {/* 2. What you get */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 sm:px-6 lg:grid-cols-2 lg:gap-14 lg:pb-24">
          <div>
            <h2 className={heading}>
              <Phrases text="A report you can | act on tonight" />
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">Not just a number. Your report shows what&apos;s holding your resume back, in the order worth fixing.</p>
            <ul className="mt-6 space-y-3">
              {[
                ["Your score out of 100,", "with Strong, Decent or Needs work"],
                ["Fix these first,", "sorted into biggest wins, worth doing and quick fixes"],
                ["Keywords for this job,", "the ones you have and the ones it asks for that you don't show yet"],
                ["Stronger versions of your own lines,", "with brackets where your real numbers go"],
              ].map(([b, t]) => (
                <li key={b} className="flex items-start gap-2.5 text-sm leading-relaxed">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Check className="size-3.5" aria-hidden />
                  </span>
                  <span>
                    <span className="font-semibold">{b}</span> {t}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <AtsSampleReport />
        </section>

        {/* 3. Why it matters */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <h2 className={heading}>
            <Phrases text="The software reads it | before a person does" />
          </h2>
          <div className="mt-10 grid gap-4 lg:grid-cols-3">
            {[
              { icon: Tags, title: "The job's own words", text: "If your resume doesn't use the words the job asks for, it can rank below people with the same skills who do." },
              { icon: Columns3, title: "A layout it can read", text: "Tables, columns and text in images can leave gaps in what the system sees. We show you what it can actually read." },
              { icon: TrendingUp, title: "Results, not duties", text: "Lines with numbers stand out to people and systems alike. We point out the ones that would land harder with a result." },
            ].map(({ icon: Icon, title, text }) => (
              <article key={title} className="glass rounded-3xl p-6">
                <span className="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm shadow-primary/20">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* 4. How it works */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <h2 className={heading}>
            <Phrases text="Three steps, | about a minute" />
          </h2>
          <ol className="mt-10 grid gap-4 lg:grid-cols-3">
            {[
              { icon: FileText, title: "Add your resume and the job", text: "Upload a PDF or Word file, or paste the text. Paste the job description, or just type the job title." },
              { icon: ListChecks, title: "See what we found", text: "A few quick checks run straight away and tell you how many things need fixing." },
              { icon: ShieldCheck, title: "Create your free account to see the report", text: "Confirm your email, and your full report is waiting when you log in. Your resume is saved too." },
            ].map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="glass flex gap-4 rounded-3xl p-6">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-violet-600 text-sm font-semibold text-white shadow-sm">{i + 1}</span>
                <span>
                  <span className="flex items-center gap-2 text-base font-semibold">
                    <Icon className="size-4 text-primary" aria-hidden /> {title}
                  </span>
                  <span className="mt-1.5 block text-sm leading-relaxed text-muted-foreground">{text}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        {/* 5. Our promise, and 6. checks per plan */}
        <section className="mx-auto grid max-w-6xl gap-5 px-4 pb-16 sm:px-6 lg:grid-cols-2 lg:pb-24">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary/12 via-white/70 to-violet-500/10 p-6 ring-1 ring-primary/15 sm:p-8">
            <h2 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              <Phrases text="We never make up | facts about you" />
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Every stronger line is written from what&apos;s already on your resume. Where a number would help, we leave a bracket for your real one, like &ldquo;Cut costs by
              [amount]&rdquo;. And a missing keyword is worth adding only if it&apos;s true: the interviewer will ask about it.
            </p>
          </div>
          {perPlan && (
            <div className="glass flex flex-col rounded-3xl p-6 sm:p-8">
              <h2 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
                <Phrases text="One check per job | you apply to" />
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
                Each job asks for different things, so check your resume against each one. {perPlan} Every report is kept, so you can see your score go up as you fix things.
              </p>
              <Link href="/pricing" className={cn(SOFT_BUTTON, "mt-5 self-start")}>
                Compare plans <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          )}
        </section>

        {/* 7. Questions */}
        <section id="faq" className="mx-auto grid max-w-6xl scroll-mt-24 gap-8 px-4 pb-16 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:gap-12 lg:pb-24">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <h2 className={heading}>Questions</h2>
            <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">Ready to try it?</p>
            <a href="#check" className={cn(SOFT_BUTTON, "mt-4")}>
              Check my resume <ArrowRight className="size-4 -rotate-90" aria-hidden />
            </a>
          </div>
          <FaqCards items={FAQ_ITEMS} />
        </section>

        {/* 8. Last call */}
        <section aria-label="Check your resume" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-[oklch(0.46_0.22_294)] to-[oklch(0.5_0.2_308)] px-5 py-10 text-primary-foreground shadow-xl sm:px-10 sm:py-12">
            <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-white/10 blur-2xl" />
            <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-10 size-72 rounded-full bg-white/10 blur-2xl" />
            <div className="relative grid items-center gap-8 lg:grid-cols-[1.3fr_1fr]">
              <div>
                <h2 className="max-w-xl text-[1.6rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl">Check it before you send it</h2>
                <p className="mt-3 max-w-lg text-sm leading-relaxed text-primary-foreground/85 sm:text-base">It takes about a minute, and it&apos;s free.</p>
              </div>
              <a
                href="#check"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-semibold text-primary shadow-sm transition-transform hover:scale-[1.02] motion-reduce:hover:scale-100"
              >
                Check my resume <ArrowRight className="size-4 -rotate-90" aria-hidden />
              </a>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
      <BackToTop />
    </div>
  );
}
