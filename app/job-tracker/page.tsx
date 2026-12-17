// Public page for the job tracker (copy approved December 15, 2026:
// docs/website/job-tracker-copy.md). Says what people get, never how it works
// inside. Plan limits and plan-only features come from the live plans, the
// job sites from the forwarding senders, so the page stays true when either
// changes.

import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, BellRing, Bot, Crown, Inbox, Layers, ListChecks, NotebookPen, ShieldCheck, Sparkles, Star, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-chrome";
import { FaqCards } from "@/components/marketing/faq-cards";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { BackToTop } from "@/components/marketing/back-to-top";
import { Phrases } from "@/components/marketing/phrases";
import { SOFT_BUTTON } from "@/components/marketing/button-styles";
import { AlertsMock, FitMock, FollowUpMock, InterviewTileVisual, NotesVisual, QuietJobStory, TrackerBoardMock } from "@/components/marketing/job-tracker-visuals";
import { ACTION_BUTTON_BG } from "@/components/ui/button";
import { getAppName } from "@/lib/branding";
import { freeStartLabel, isRegistrationOpen } from "@/lib/plans";
import { getPricingPlans, type PublicPlan } from "@/lib/pricing";
import { formatPrice } from "@/lib/billing-model";
import { getSessionUserId } from "@/lib/current-user";
import { absoluteUrl, siteUrl } from "@/lib/site-url";
import { supportedSiteExamples } from "@/lib/email-intake-data";
import { publicAiInterviewsOpen } from "@/lib/mock-interviews/config";
import { publicAtsCheckOpen } from "@/lib/ats-reports/public";

export const dynamic = "force-dynamic";

const PATH = "/job-tracker";
const DESCRIPTION =
  "Track every job you apply to in one list. Your job alerts come in by themselves, each job moves from New to Offer, and you get a nudge when it's time to follow up.";

export async function generateMetadata(): Promise<Metadata> {
  const appName = await getAppName();
  const title = `Job Application Tracker: Every Job in One List | ${appName}`;
  return {
    title: { absolute: title },
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { type: "website", url: PATH, title, description: DESCRIPTION, siteName: appName },
    twitter: { card: "summary_large_image", title, description: DESCRIPTION },
  };
}

// A touch smaller on phones than elsewhere, so each phrase fits on its own line.
const heading = "text-[1.75rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl";
const primary = `inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-medium transition-all active:translate-y-px ${ACTION_BUTTON_BG}`;
const secondary = "glass inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium transition-colors hover:bg-white/80";

const join = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : (xs[0] ?? ""));

/** "Premium and Pro" for a plan-only feature; null when no plan has it, "" when every plan does. */
function plansWith(plans: PublicPlan[], has: (p: PublicPlan) => boolean): string | null {
  const yes = plans.filter(has);
  if (!yes.length) return null;
  if (yes.length === plans.length) return "";
  return join(yes.map((p) => p.name));
}

function PlanChip({ names }: { names: string | null }) {
  if (!names) return null;
  return (
    <span className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 align-middle text-[11px] font-medium whitespace-nowrap text-amber-800 ring-1 ring-amber-200">
      <Crown className="size-3" aria-hidden /> {names}
    </span>
  );
}

function Tick({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 text-sm leading-relaxed">
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <svg viewBox="0 0 16 16" className="size-3" aria-hidden>
          <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span>{children}</span>
    </li>
  );
}

export default async function JobTrackerPage() {
  const [appName, signupAllowed, sessionId, plans, sites, freeStart, interviews, ats] = await Promise.all([
    getAppName(),
    isRegistrationOpen(),
    getSessionUserId(),
    getPricingPlans(),
    supportedSiteExamples(),
    freeStartLabel().catch(() => ({ label: "free plan", trialDays: 0 })),
    publicAiInterviewsOpen(),
    publicAtsCheckOpen(),
  ]);
  const loggedIn = !!sessionId;
  const trial = freeStart.trialDays > 0;
  const free = plans.find((p) => p.isFree);
  const paid = plans.filter((p) => !p.isFree && p.monthlyPrice > 0).sort((a, b) => a.monthlyPrice - b.monthlyPrice);
  const unlimited = paid.find((p) => p.limitActiveLeads === null);
  const drafts = plansWith(plans, (p) => p.allowAiDrafts);
  const salary = plansWith(plans, (p) => p.allowSalaryInsight);
  const notes = plansWith(plans, (p) => p.allowNotes);

  const startLabel = loggedIn ? "Go to my jobs" : signupAllowed ? (trial ? "Start free trial" : "Get started free") : "Log in";
  const startHref = loggedIn ? "/leads" : signupAllowed ? "/signup" : "/login";
  const Start = ({ className = primary }: { className?: string }) => (
    <Link href={startHref} className={className}>
      {startLabel} <ArrowRight className="size-4" aria-hidden />
    </Link>
  );

  const freeBits = [
    free && free.freeDurationDays > 0 ? `Free for ${free.freeDurationDays} days` : free ? "Free plan" : null,
    free && free.limitActiveLeads !== null ? `up to ${free.limitActiveLeads} jobs` : null,
    "nothing is charged automatically",
  ].filter(Boolean) as string[];

  const PROBLEMS = [
    { icon: Inbox, title: "Alerts pile up", text: "Job alerts arrive every day, and the good ones get buried under the rest of your inbox." },
    { icon: Layers, title: "Applications blur together", text: "Which company was that? Did you send the resume with the new project on it? A week later, nobody remembers." },
    { icon: BellRing, title: "Follow-ups slip", text: "You meant to check in after three days. It's been three weeks." },
  ];

  const FAQ_ITEMS = [
    { q: `Does ${appName} apply to jobs for me?`, a: "No. It helps you find the right jobs and prepare strong applications, but you apply to every job yourself." },
    { q: "Does it read my email?", a: `No. ${appName} never opens your inbox. It only gets the job alerts you choose to send it, and you can stop that whenever you like.` },
    { q: "Which job sites does it work with?", a: `Job alerts from many sites, for example ${sites}, and more are added over time. You can add any other job you find too.` },
    { q: "Can I use it on my phone?", a: "Yes. Everything works on a phone. The drag-and-drop board is on computers; phones get the same jobs as a list." },
    ...(free ? [{ q: "What happens when my free days end?", a: `Your jobs and notes stay. To keep using ${appName}, pick a plan. Nothing is charged automatically, ever.` }] : []),
  ];

  const url = siteUrl();
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: `${appName} job tracker`,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        description: DESCRIPTION,
        url: absoluteUrl(PATH),
        provider: { "@type": "Organization", name: appName, url },
        ...(free ? { offers: { "@type": "Offer", price: "0", priceCurrency: "INR" } } : {}),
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
        {/* 1. Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-12 pb-16 sm:px-6 lg:pt-20 lg:pb-24 xl:grid-cols-[1.15fr_1fr]">
          <div>
            <h1 className="text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl lg:text-[2.75rem]">
              <Phrases text="Know where | every application stands" />
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Every job from your job alerts lands in one list, and any job you find somewhere else goes in with it. Follow each one from New to Offer, and get a nudge when it&apos;s time to follow up.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Start />
              <a href="#how" className={secondary}>
                See how it works
              </a>
            </div>
            {!loggedIn && <p className="mt-4 text-sm text-muted-foreground">{freeBits.join(" · ")}</p>}
          </div>
          <TrackerBoardMock />
        </section>

        {/* 2. The problem */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <h2 className={heading}>
            <Phrases text="Applied to forty jobs | and lost track?" />
          </h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {PROBLEMS.map(({ icon: Icon, title, text }) => (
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

        {/* 3. Getting jobs in */}
        <section id="how" className="mx-auto grid max-w-6xl scroll-mt-28 items-center gap-10 px-4 pb-16 sm:px-6 lg:grid-cols-2 lg:gap-12 lg:pb-24">
          <div>
            <h2 className={heading}>Your job alerts come to you</h2>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">
              You already get job alerts by email from sites like {sites}, and many more. {appName} turns those emails into jobs on your list. You set it up once, in Gmail:
            </p>
            <ol className="mt-6 space-y-4">
              {[
                { title: `Copy your private ${appName} address`, text: "It's waiting in your settings, and it's yours alone." },
                { title: "Add one filter in Gmail", text: "It forwards the alert emails from the job sites you choose to that address, and nothing else." },
                { title: "New jobs arrive by themselves", text: "Every alert becomes jobs on your list, with the title, company and a link to the post. The original email stays in your inbox." },
              ].map((s, i) => (
                <li key={s.title} className="flex gap-3.5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-violet-600 text-sm font-semibold text-white shadow-sm">{i + 1}</span>
                  <span>
                    <span className="block text-sm font-semibold">{s.title}</span>
                    <span className="block text-sm leading-relaxed text-muted-foreground">{s.text}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="mt-6 flex items-start gap-2 text-sm font-medium">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
              We never open your inbox. {appName} only sees the alerts your filter sends, and you can turn it off in Gmail whenever you like.
            </p>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">Found a job somewhere else? Paste the post or drop in a screenshot, and it&apos;s added for you.</p>
          </div>
          <AlertsMock />
        </section>

        {/* 4. Every job, at a glance */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <div className="glass rounded-3xl p-6 sm:p-10">
            <h2 className={heading}>One list, from New to Offer</h2>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">
              Every job sits in a stage: New, Shortlisted, Applied, Interview and Offer Received. When you&apos;re done with one, close it or discard it, and it moves out of the way.
            </p>
            <ol className="mt-8 flex flex-wrap items-center gap-2" aria-label="Stages">
              {[
                ["New", "bg-sky-50 text-sky-800 ring-sky-200"],
                ["Shortlisted", "bg-violet-50 text-violet-800 ring-violet-200"],
                ["Applied", "bg-amber-50 text-amber-800 ring-amber-200"],
                ["Interview", "bg-emerald-50 text-emerald-800 ring-emerald-200"],
                ["Offer Received", "bg-teal-50 text-teal-800 ring-teal-200"],
              ].map(([s, tone], i) => (
                <li key={s} className="flex items-center gap-2">
                  {i > 0 && <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />}
                  <span className={cn("rounded-full px-3 py-1 text-sm font-medium ring-1", tone)}>{s}</span>
                </li>
              ))}
            </ol>
            <div className="mt-8 grid gap-5 sm:grid-cols-2">
              {[
                { icon: ListChecks, title: "A board on your computer", text: "Drag a job to its next stage. On a phone, it's a tidy list." },
                { icon: Star, title: "Top Choices stand out", text: "Star your favorites, so they're easy to spot and filter." },
                { icon: Trash2, title: "Too many alerts?", text: "Tick a few dozen and discard them in one go." },
                { icon: Sparkles, title: "It keeps up with you", text: "Save a job's description and it's Shortlisted; send your message and it's Applied." },
              ].map(({ icon: Icon, title, text }) => (
                <div key={title} className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold">{title}</span>
                    <span className="block text-sm text-muted-foreground">{text}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Worth applying? */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 sm:px-6 lg:grid-cols-2 lg:gap-12 lg:pb-24">
          <div className="order-last lg:order-first">
            <FitMock />
          </div>
          <div>
            <h2 className={heading}>
              <Phrases text="Spend your time on | the jobs that fit" />
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">
              Paste a job description and get the role in a few plain lines. Then see how well your resume matches it with a fit score, before you spend an evening on the application.
            </p>
            <ul className="mt-6 space-y-3">
              <Tick>See the skills and keywords the job asks for that your resume doesn&apos;t show yet</Tick>
              {salary !== null && (
                <Tick>
                  Estimate the salary for the role
                  <PlanChip names={salary} />
                </Tick>
              )}
              <Tick>Keep the resume you used for each job with it, so you know what they saw</Tick>
            </ul>
            {ats && (
              <Link href="/resume-ats-checker" className={cn(SOFT_BUTTON, "mt-6")}>
                Try the resume check <ArrowRight className="size-4" aria-hidden />
              </Link>
            )}
          </div>
        </section>

        {/* 6. Following up */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 sm:px-6 lg:grid-cols-2 lg:gap-12 lg:pb-24">
          <div>
            <h2 className={heading}>
              <Phrases text="Follow up without | keeping it all in your head" />
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">
              Save the recruiter or the person who referred you on the job itself.{" "}
              {drafts !== null ? (
                <>
                  Write your message, or let {appName} draft one for you to edit
                  <PlanChip names={drafts} />, and send it yourself.
                </>
              ) : (
                "Write your message and send it yourself."
              )}
            </p>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">
              Mark it as sent and you&apos;ll be reminded to follow up a few days later, and again if they&apos;re still quiet. Your To-do page shows what&apos;s overdue and what&apos;s due today.
            </p>
            <p className="mt-5 flex items-start gap-2 text-sm font-medium">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
              {appName} never applies to jobs or messages anyone for you. You&apos;re always the one who hits send.
            </p>
          </div>
          <FollowUpMock />
        </section>

        {/* 7. Nothing slips: one job's story, from active to the Archive and back */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:pb-24">
          <div>
            <h2 className={heading}>
              <Phrases text="Quiet jobs don't | just disappear" />
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">
              If a job you&apos;re still going for goes quiet, its card warns you before it moves to your Archive. Nothing is deleted. Do anything on it and it&apos;s back in your list.
            </p>
            <div className="mt-6 flex items-start gap-3 rounded-2xl bg-primary/5 p-4 ring-1 ring-primary/10">
              <ListChecks className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <p className="text-sm leading-relaxed">
                <span className="font-semibold">Ready to action</span> shows the jobs you&apos;ve shortlisted or applied to, so you always know what to do next.
              </p>
            </div>
          </div>
          <div className="lg:order-first">
            <QuietJobStory />
          </div>
        </section>

        {/* 8 and 9. Interview practice and Notes, side by side, each with its own picture */}
        {(interviews || notes !== null) && (
          <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
            <div className={cn("grid gap-5", interviews && notes !== null && "lg:grid-cols-5")}>
              {interviews && (
                <article className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary/12 via-white/70 to-violet-500/10 p-6 ring-1 ring-primary/15 sm:p-8 lg:col-span-3">
                  <div aria-hidden className="pointer-events-none absolute -top-20 -right-16 size-56 rounded-full bg-primary/10 blur-2xl" />
                  <div className="relative grid items-center gap-6 sm:grid-cols-[1.1fr_1fr]">
                    <div>
                      <span className="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm shadow-primary/20">
                        <Bot className="size-5" aria-hidden />
                      </span>
                      <h2 className="mt-4 text-2xl font-semibold tracking-tight text-balance">
                        <Phrases text="Got the call? | Practice that interview" />
                      </h2>
                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                        Move a job to Interview, add the date, and practice that exact interview with an AI interviewer that has read the job description. A to-do reminds you to practice the day before.
                      </p>
                      <Link href="/ai-mock-interviews" className={cn(SOFT_BUTTON, "mt-5")}>
                        See AI mock interviews <ArrowRight className="size-4" aria-hidden />
                      </Link>
                    </div>
                    <InterviewTileVisual />
                  </div>
                </article>
              )}
              {notes !== null && (
                <article className="glass flex flex-col rounded-3xl p-6 sm:p-8 lg:col-span-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <NotebookPen className="size-5" aria-hidden />
                    </span>
                    <PlanChip names={notes} />
                  </div>
                  <h2 className="mt-4 text-2xl font-semibold tracking-tight text-balance">
                    <Phrases text="A notepad that sits | beside the job post" />
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">On a computer, keep one private notepad open beside a job site, an email or a video call. It saves as you type.</p>
                  <div className="mt-6 lg:mt-auto lg:pt-6">
                    <NotesVisual />
                  </div>
                </article>
              )}
            </div>
          </section>
        )}

        {/* 10. Plans: the free start and the first paid plan as two tickets */}
        {(free || unlimited) && (
          <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
            <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
              <div>
                <h2 className={heading}>
                  <Phrases text="Start free, | keep going | when it's working" />
                </h2>
                <p className="mt-4 flex items-start gap-2 text-base leading-relaxed text-muted-foreground">
                  <ShieldCheck className="mt-1 size-4 shrink-0 text-emerald-600" aria-hidden />
                  Plans don&apos;t renew by themselves, so nothing is charged without you choosing it.
                </p>
                <Link href="/pricing" className={cn(secondary, "mt-6")}>
                  Compare plans <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
              <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
                {free && (
                  <div className="glass flex-1 rounded-3xl p-5">
                    <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Start with</p>
                    <p className="mt-1 text-2xl font-semibold tracking-tight">Free</p>
                    <ul className="mt-3 space-y-1.5 text-sm">
                      {free.freeDurationDays > 0 && <li>{free.freeDurationDays} days to try it</li>}
                      <li>{free.limitActiveLeads !== null ? `Up to ${free.limitActiveLeads} jobs` : "Unlimited jobs"}</li>
                    </ul>
                  </div>
                )}
                {free && unlimited && (
                  <span className="flex justify-center text-primary" aria-hidden>
                    <ArrowRight className="size-5 rotate-90 sm:rotate-0" />
                  </span>
                )}
                {unlimited && (
                  <div className="relative flex-1 overflow-hidden rounded-3xl bg-gradient-to-br from-primary to-violet-600 p-5 text-primary-foreground shadow-lg shadow-primary/25">
                    <div aria-hidden className="pointer-events-none absolute -top-12 -right-10 size-32 rounded-full bg-white/15 blur-xl" />
                    <p className="relative text-[11px] font-semibold tracking-wide text-primary-foreground/80 uppercase">Keep going with</p>
                    <p className="relative mt-1 text-2xl font-semibold tracking-tight">{unlimited.name}</p>
                    <ul className="relative mt-3 space-y-1.5 text-sm">
                      <li>
                        <span className="font-semibold">{formatPrice(unlimited.monthlyPrice, unlimited.currency)}</span> a month
                      </li>
                      <li>Unlimited jobs</li>
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* 11. Questions */}
        <section id="faq" className="mx-auto grid max-w-6xl scroll-mt-24 gap-8 px-4 pb-16 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:gap-12 lg:pb-24">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <h2 className={heading}>Before you start</h2>
          </div>
          <FaqCards items={FAQ_ITEMS} />
        </section>

        {/* 12. Last call */}
        <section aria-label="Get started" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-[oklch(0.46_0.22_294)] to-[oklch(0.5_0.2_308)] px-5 py-10 text-primary-foreground shadow-xl sm:px-10 sm:py-12">
            <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-white/10 blur-2xl" />
            <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-10 size-72 rounded-full bg-white/10 blur-2xl" />
            <div className="relative grid items-center gap-8 lg:grid-cols-[1.3fr_1fr]">
              <div>
                <h2 className="max-w-xl text-[1.5rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
                  <Phrases text="Your next application | deserves a better system | than your memory" />
                </h2>
                <p className="mt-3 max-w-lg text-sm leading-relaxed text-primary-foreground/85 sm:text-base">Start free, and see every job you&apos;re going for in one place.</p>
              </div>
              <Start className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-semibold text-primary shadow-sm transition-transform hover:scale-[1.02] motion-reduce:hover:scale-100" />
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
      <BackToTop />
    </div>
  );
}
