// The Home page (copy approved December 15, 2026: docs/website/home-copy.md).
// Every number on it comes from the live settings (trial days, plans, prices,
// job sites), and anything that isn't open yet (AI mock interviews, the resume
// checker, Expert interviews) is worded or hidden to match, so it's always true.
// Public copy says what we offer, never how it works inside (owner rule).

import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, Bot, Check, FileSearch, GraduationCap, Hand, Inbox, LayoutGrid, ListChecks, Mail, MailCheck, MessageCircle, ScanSearch, ShieldCheck, Sparkles, UserRound, type LucideIcon } from "lucide-react";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-chrome";
import { FaqCards } from "@/components/marketing/faq-cards";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { Phrases } from "@/components/marketing/phrases";
import { SOFT_BUTTON } from "@/components/marketing/button-styles";
import { BackToTop } from "@/components/marketing/back-to-top";
import { BusinessAddress } from "@/components/marketing/business-address";
import { HomeHeroVisual } from "@/components/marketing/home-hero-visual";
import { InterviewerClip } from "@/components/marketing/interviewer-clip";
import { INTERVIEWER_CLIP } from "@/components/marketing/interviewer-sample";
import { ACTION_BUTTON_BG } from "@/components/ui/button";
import { getAppName, getSupportEmail } from "@/lib/branding";
import { freeStartLabel, isRegistrationOpen } from "@/lib/plans";
import { getPricingPlans } from "@/lib/pricing";
import { jobSitesAnswer, planHighlights } from "@/lib/plan-highlights";
import { formatPrice } from "@/lib/billing-model";
import { getSessionUserId } from "@/lib/current-user";
import { supportedSiteExamples } from "@/lib/email-intake-data";
import { absoluteUrl, siteUrl } from "@/lib/site-url";
import { getPublicBusiness } from "@/lib/billing-data";
import { getPublicAiInterviews } from "@/lib/mock-interviews/public";
import { rupees } from "@/lib/mock-interviews/model";
import { publicAtsCheckOpen } from "@/lib/ats-reports/public";
import { AdviceCards } from "@/components/marketing/advice-cards";
import { ADVICE_PATH, HOME_ROW_FROM, homeArticles } from "@/lib/career-advice/model";
import { publishedArticles } from "@/lib/career-advice/data";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const DESCRIPTION =
  "Keep your whole job search in one place, make your resume fit every job, and practice your interview with an AI interviewer before the real one. Free trial, no card needed.";

export async function generateMetadata(): Promise<Metadata> {
  const appName = await getAppName();
  const title = `${appName}: Job Search Tracker, ATS Resume Check and AI Mock Interviews`;
  return {
    title: { absolute: title },
    description: DESCRIPTION,
    alternates: { canonical: "/" },
    openGraph: { type: "website", url: "/", title, description: DESCRIPTION, siteName: appName },
    twitter: { card: "summary_large_image", title, description: DESCRIPTION },
  };
}

const CLIP = INTERVIEWER_CLIP;

const primaryBtn = `inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-medium transition-all active:translate-y-px ${ACTION_BUTTON_BG}`;
const secondaryBtn = "glass inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium transition-colors hover:bg-white/80";

export default async function HomePage() {
  const [appName, signupAllowed, supportEmail, sessionId, sites, freeStart, plans, business, ai, ats, articles] = await Promise.all([
    getAppName(),
    isRegistrationOpen(),
    getSupportEmail(),
    getSessionUserId(),
    supportedSiteExamples(),
    freeStartLabel(),
    getPricingPlans(),
    getPublicBusiness(),
    getPublicAiInterviews(),
    publicAtsCheckOpen(),
    publishedArticles(),
  ]);
  const loggedIn = !!sessionId;
  const trial = freeStart.trialDays > 0;
  const interviews = !!ai;

  const Start = ({ className = primaryBtn }: { className?: string }) =>
    loggedIn ? (
      <Link href="/leads" className={className}>
        Go to dashboard <ArrowRight className="size-4" aria-hidden />
      </Link>
    ) : signupAllowed ? (
      <Link href="/signup" className={className}>
        {trial ? "Start free trial" : "Get started free"} <ArrowRight className="size-4" aria-hidden />
      </Link>
    ) : (
      <Link href="/login" className={className}>
        Log in <ArrowRight className="size-4" aria-hidden />
      </Link>
    );
  const CheckResume = ({ className = secondaryBtn }: { className?: string }) =>
    ats ? (
      <Link href="/resume-ats-checker" className={className}>
        <ScanSearch className="size-4 text-primary" aria-hidden /> Check my resume free
      </Link>
    ) : null;

  const MODULES: { icon: LucideIcon; title: string; body: string; soon?: boolean; link?: { href: string; label: string } }[] = [
    {
      icon: LayoutGrid,
      title: "Job tracker",
      body: "Every job from your job alerts lands in one list, and any job you find somewhere else goes in with it. See each application at a glance, from New to Offer, and get a nudge when it's time to follow up.",
      link: { href: "/job-tracker", label: "See the job tracker" },
    },
    {
      icon: FileSearch,
      title: "ATS Check and Report",
      body: "Many employers screen resumes before a person ever reads them. Check yours against the exact job you want and see your score, the keywords you're missing and the lines worth rewriting first.",
      link: ats ? { href: "/resume-ats-checker", label: "Check my resume free" } : undefined,
    },
    {
      icon: Bot,
      title: "AI mock interviews",
      body: "Practice with an AI interviewer who knows your resume and the job you want. It asks out loud, follows up when an answer is thin, and gives you a scored report with better answers. Get it wrong here, so you get it right in the real one.",
      soon: !interviews,
      link: interviews ? { href: "/ai-mock-interviews", label: "See how it works" } : undefined,
    },
    {
      icon: UserRound,
      title: "Expert interviews",
      body: "Book a practice interview with someone who has done the job you want, and get their honest feedback.",
      soon: true,
      link: { href: "/expert-interviews", label: "Join the waitlist" },
    },
  ];

  const STEPS = [
    { title: "A job | catches your eye", body: "It's in your list with every other job you're going for, so nothing gets lost." },
    { title: "You see | if it's right for you", body: "A short summary of the role, and a fit score that shows how well you match it." },
    { title: "You make | your resume fit", body: "See the keywords you're missing and the lines to make stronger, before you apply." },
    { title: "You apply, | and follow up", body: `You apply on the company's site yourself, and ${appName} reminds you when it's time to follow up.` },
    {
      title: "You get the call",
      body: interviews
        ? "Practice that exact interview, make your mistakes, and learn from your report before the real one."
        : "Keep your notes and contacts on the job, and get reminded on the day.",
    },
  ];

  const FAQ_ITEMS = [
    { q: `Does ${appName} apply to jobs for me?`, a: "No. It helps you find the right jobs and prepare strong applications, but you apply to every job yourself." },
    {
      q: `Who is ${appName} for?`,
      a: `Anyone looking for a job, from students hunting for their first role to experienced professionals planning their next move. Whatever your stage, it keeps your search organized, helps your resume stand up to employers' screening, and lets you practice interviews until you feel ready.`,
    },
    {
      q: `Does ${appName} read my emails?`,
      a: `No. ${appName} never opens your inbox. It only gets the job alerts you choose to send it, and you can stop that whenever you like.`,
    },
    { q: "Which job sites does it work with?", a: jobSitesAnswer(sites, plans) },
    {
      q: "What is an ATS, and why should I care?",
      a: "An applicant tracking system is what many employers use to screen resumes. If yours doesn't show what the job asks for, it can be passed over before a person reads it. Our check shows you where yours stands and what to fix.",
    },
    ...(interviews
      ? [{ q: "Is the AI interviewer a real person?", a: "No, it's AI, so you can practice as often as you like without feeling judged. It asks about your resume and the job, follows up like a real interviewer, and gives you a scored report at the end. Expert interviews with real people are coming soon." }]
      : []),
    { q: trial ? "What happens when my free trial ends?" : "What happens when my plan ends?", a: `Your jobs and notes stay. To keep using ${appName}, pick a plan. Nothing is charged automatically, ever.` },
  ];

  const url = siteUrl();
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": `${url}/#organization`, name: appName, url, logo: absoluteUrl("/api/branding/logo"), ...(supportEmail ? { email: supportEmail } : {}) },
      { "@type": "WebSite", "@id": `${url}/#website`, name: appName, url, publisher: { "@id": `${url}/#organization` } },
      {
        "@type": "SoftwareApplication",
        name: appName,
        url,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        description: DESCRIPTION,
        featureList: MODULES.filter((m) => !m.soon).map((m) => m.title),
        offers: { "@type": "Offer", price: "0", priceCurrency: "INR", description: trial ? `${freeStart.trialDays}-day free trial` : "Free plan" },
        publisher: { "@id": `${url}/#organization` },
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
        <section id="home" className="scroll-mt-24">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-12 pb-10 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-20 lg:pb-16">
            <div>
              <h1 className="text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl lg:text-[3.4rem]">Stop losing track of your job search</h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                {appName} keeps every job you&apos;re going for in one tidy list, shows you how to make your resume fit each one
                {interviews ? ", and lets you practice the interview before the real one. Make your mistakes here, so you don't make them there." : ", and reminds you when to follow up, so no application goes quiet."}
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <Start />
                {!loggedIn && <CheckResume />}
              </div>
              {!loggedIn && signupAllowed && trial && <p className="mt-4 text-sm text-muted-foreground">Free for {freeStart.trialDays} days. No card needed.</p>}
            </div>
            <HomeHeroVisual interviews={interviews} />
          </div>
        </section>

        {/* 2. Three facts */}
        <section aria-label="In short" className="mx-auto max-w-6xl px-4 sm:px-6">
          <ul className="glass-subtle grid gap-3 rounded-2xl px-5 py-4 text-sm text-muted-foreground md:grid-cols-3 md:gap-6">
            {[
              { icon: Inbox, text: `Works with job alerts from sites like ${sites}, and many more` },
              { icon: Sparkles, text: "Made for students and job seekers at every stage" },
              { icon: ShieldCheck, text: "Your data is never sold or used for ads" },
            ].map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-2.5">
                <Icon className="size-4 shrink-0 text-primary" aria-hidden />
                {text}
              </li>
            ))}
          </ul>
        </section>

        {/* 3. What you get */}
        <section id="features" className="scroll-mt-24">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
            <h2 className="max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl"><Phrases text="Everything | a job search needs, | in one place" /></h2>
            <div className="mt-10 grid gap-4 md:grid-cols-2">
              {MODULES.map(({ icon: Icon, title, body, soon, link }) => (
                <article key={title} className={cn("glass flex flex-col rounded-3xl p-6", soon && "bg-white/30")}>
                  <div className="flex items-center gap-3">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary/15 to-violet-500/15 text-primary ring-1 ring-white/70">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <h3 className="text-lg font-semibold">{title}</h3>
                    {soon && <span className="ml-auto shrink-0 rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-muted-foreground">Coming soon</span>}
                  </div>
                  <p className="mt-4 flex-1 text-sm leading-relaxed text-muted-foreground">{body}</p>
                  {link && (
                    <Link href={link.href} className={cn(SOFT_BUTTON, "mt-5 self-start")}>
                      {link.label} <ArrowRight className="size-4" aria-hidden />
                    </Link>
                  )}
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 4. One job, start to finish */}
        <section>
          <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Here&apos;s what it looks like with one job</h2>
            <ol className="glass mt-10 grid gap-0 rounded-3xl p-5 sm:p-8 lg:grid-cols-5 lg:gap-6">
              {STEPS.map((s, i) => (
                <li key={s.title} className="relative flex gap-4 pb-7 last:pb-0 lg:flex-col lg:gap-3 lg:pb-0">
                  {i < STEPS.length - 1 && <span aria-hidden className="absolute top-10 bottom-0 left-5 w-0.5 bg-primary/20 lg:top-5 lg:right-[-1.5rem] lg:bottom-auto lg:left-10 lg:h-0.5 lg:w-auto" />}
                  <span className="relative z-10 flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-violet-600 text-sm font-semibold text-white shadow-sm ring-4 ring-white/70">{i + 1}</span>
                  <div>
                    <h3 className="text-base font-semibold text-balance">
                      <Phrases text={s.title} />
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 5. Hear the interviewer (only while AI interviews are open) */}
        {ai && (
          <section>
            <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 pb-16 sm:px-6 lg:grid-cols-2 lg:pb-24">
              <div>
                <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl"><Phrases text="Make your mistakes here, | not in the real interview" /></h2>
                <p className="mt-4 max-w-lg text-base leading-relaxed text-muted-foreground">
                  Our AI interviewer speaks, listens and reacts to your answers like a real one. Freeze on a question, ramble, lose your thread: it&apos;s all fine here. Your report shows what to fix, so by the real interview you&apos;ve already learned it. Hear it for yourself.
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Link href="/ai-mock-interviews" className={primaryBtn}>
                    Try an AI mock interview <ArrowRight className="size-4" aria-hidden />
                  </Link>
                  <span className="text-sm text-muted-foreground">From {rupees(ai.fromPerMinutePaise)} a minute</span>
                </div>
              </div>
              <InterviewerClip src={CLIP.src} name={CLIP.name} words={CLIP.words} />
            </div>
          </section>
        )}

        {/* 6. You stay in control */}
        <section id="about" className="scroll-mt-24">
          <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
            <div className="glass grid gap-8 rounded-3xl p-5 sm:p-10 lg:grid-cols-[1.2fr_1fr] lg:items-center">
              <div>
                <h2 className="text-[1.6rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl"><Phrases text="Built for people | who'd rather apply well | than apply everywhere" /></h2>
                <p className="mt-4 text-base leading-relaxed text-muted-foreground">
                  Sending a hundred generic applications rarely works, and you lose track of where they went. {appName} is built the other way round: a short list of jobs that suit you, each one researched and applied to properly.
                </p>
              </div>
              <ul className="space-y-3">
                {[
                  { icon: Hand, title: "You're always in control", text: `${appName} never applies to jobs or messages anyone for you.` },
                  { icon: MailCheck, title: "Your inbox stays private", text: "We never read your email." },
                  interviews
                    ? { icon: GraduationCap, title: "Learn before it counts", text: "Every practice interview ends with a report on what to fix before the real one." }
                    : { icon: ListChecks, title: "Everything about a job, together", text: "Notes, contacts and reminders stay with each job you're going for." },
                ].map(({ icon: Icon, title, text }) => (
                  <li key={title} className="flex items-start gap-4 rounded-2xl bg-white/70 p-4 shadow-sm ring-1 ring-white/80">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm shadow-primary/20">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 pt-0.5">
                      <span className="block text-sm font-semibold">{title}</span>
                      <span className="mt-0.5 block text-sm leading-relaxed text-muted-foreground">{text}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* 7. Prices */}
        {plans.length > 0 && (
          <section>
            <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
              <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl"><Phrases text="Start free, | pay when it's working for you" /></h2>
              <div className={cn("mt-10 grid gap-4", plans.length >= 3 ? "md:grid-cols-3" : "md:grid-cols-2")}>
                {plans.map((p, i) => {
                  const { intro, items } = planHighlights(p, plans[i - 1], { words: "public", interviews });
                  return (
                    <article key={p.id} className={cn("glass flex flex-col rounded-3xl p-6", p.popular && "ring-2 ring-primary/40")}>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-semibold">{p.name}</h3>
                        {p.popular && <span className="shrink-0 rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-primary-foreground">Most popular</span>}
                      </div>
                      <p className="mt-3">
                        {p.isFree ? (
                          <span className="text-3xl font-semibold tracking-tight">Free</span>
                        ) : p.monthlyPrice > 0 ? (
                          <>
                            <span className="text-3xl font-semibold tracking-tight">{formatPrice(p.monthlyPrice, p.currency)}</span>
                            <span className="text-sm text-muted-foreground"> a month</span>
                          </>
                        ) : (
                          <>
                            <span className="text-3xl font-semibold tracking-tight">{formatPrice(p.yearlyPrice, p.currency)}</span>
                            <span className="text-sm text-muted-foreground"> a year</span>
                          </>
                        )}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {p.isFree
                          ? p.freeDurationDays > 0
                            ? `For ${p.freeDurationDays} days, no card needed`
                            : "No card needed"
                          : p.monthlyPrice > 0 && p.yearlyPrice > 0
                            ? `or ${formatPrice(p.yearlyPrice, p.currency)} a year`
                            : " "}
                      </p>
                      {intro && <p className="mt-4 text-xs font-medium text-muted-foreground">{intro}</p>}
                      <ul className={cn("space-y-2 text-sm", intro ? "mt-2" : "mt-4")}>
                        {items.slice(0, 3).map((it) => (
                          <li key={it} className="flex items-start gap-2">
                            <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                            {it}
                          </li>
                        ))}
                      </ul>
                    </article>
                  );
                })}
              </div>
              <div className="mt-6 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted-foreground">Plans don&apos;t renew by themselves. You pay for a month or a year, and we remind you before it ends.</p>
                <Link href="/pricing" className={cn(secondaryBtn, "shrink-0")}>
                  Compare plans <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* Career advice: the newest from three topics, once there are enough to choose from */}
        {articles.length >= HOME_ROW_FROM && (
          <section aria-labelledby="advice-heading" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
            <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between">
              <h2 id="advice-heading" className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
                <Phrases text="Straight answers | for your job search" />
              </h2>
              <Link href={ADVICE_PATH} className={cn(SOFT_BUTTON, "shrink-0")}>
                All articles <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
            {/* Two columns on tablets: the third card takes the whole row, so no gap. */}
            <AdviceCards articles={homeArticles(articles)} heading="h3" className="mt-8 sm:max-lg:[&>li:last-child]:col-span-2" />
          </section>
        )}

        {/* 8. Questions, with how to reach us beside them */}
        <section id="faq" className="scroll-mt-24">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 pb-16 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:gap-12 lg:pb-24">
            <div className="lg:sticky lg:top-28 lg:self-start">
              <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Questions people ask first</h2>
              <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">Can&apos;t find yours here? Write to us and we&apos;ll get back to you.</p>
              <div id="contact" className="glass mt-6 scroll-mt-28 space-y-4 rounded-3xl p-5 sm:p-6">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white">
                    <MessageCircle className="size-4" aria-hidden />
                  </span>
                  Talk to us
                </p>
                {supportEmail ? (
                  <a href={`mailto:${supportEmail}`} className="flex min-h-11 items-center gap-2 rounded-xl bg-white/70 px-4 py-2.5 text-sm font-medium break-all transition-colors hover:bg-white">
                    <Mail className="size-4 shrink-0 text-primary" aria-hidden /> {supportEmail}
                  </a>
                ) : (
                  <p className="text-sm text-muted-foreground">Reach us any time through Help &amp; support in the app.</p>
                )}
                {business && <BusinessAddress business={business} className="rounded-xl bg-white/50 px-4 py-3" />}
                <Link href="/help" className={cn(SOFT_BUTTON, "w-full")}>
                  Browse the guides <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
            </div>
            <FaqCards items={FAQ_ITEMS} />
          </div>
        </section>

        {/* 9. Last call */}
        <section aria-label="Get started" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-[oklch(0.46_0.22_294)] to-[oklch(0.5_0.2_308)] px-6 py-10 text-primary-foreground shadow-xl sm:px-10 sm:py-12">
            <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-white/10 blur-2xl" />
            <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-10 size-72 rounded-full bg-white/10 blur-2xl" />
            <div className="relative grid items-center gap-8 lg:grid-cols-[1.3fr_1fr]">
              <div>
                <h2 className="max-w-xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl"><Phrases text="Your next job search | can be a calmer one" /></h2>
                <p className="mt-3 max-w-lg text-sm leading-relaxed text-primary-foreground/85 sm:text-base">Start free, and walk into your next interview having already practiced it.</p>
                <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-primary-foreground/90">
                  {[trial ? `Free for ${freeStart.trialDays} days` : "Start free", "No card needed", "Nothing charged automatically"].map((t) => (
                    <li key={t} className="flex items-center gap-1.5">
                      <Check className="size-4" aria-hidden /> {t}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
                <Start className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-semibold text-primary shadow-sm transition-transform hover:scale-[1.02] motion-reduce:hover:scale-100" />
                {!loggedIn && <CheckResume className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-white/10 px-5 text-sm font-medium text-primary-foreground ring-1 ring-white/30 ring-inset hover:bg-white/15 [&_svg]:text-primary-foreground" />}
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
      <BackToTop />
    </div>
  );
}
