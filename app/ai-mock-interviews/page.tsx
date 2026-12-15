// Public page for AI mock interviews (copy approved December 15, 2026:
// docs/website/ai-mock-interviews-copy.md). It exists only while admin has AI
// interviews switched to Open (Interview settings → Availability); on Coming
// soon it's a 404 and every link to it is hidden. Kinds of interview, lengths,
// prices and voices come from Interview settings, so the page always matches
// what booking charges. Public copy says what we offer, never how it works.

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowRight, BarChart3, Briefcase, CalendarClock, Check, Clock, Crown, Flame, Gift, MessagesSquare, Mic, Package, PencilLine, ReceiptText, ShieldCheck, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-chrome";
import { FaqCards } from "@/components/marketing/faq-cards";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { Phrases } from "@/components/marketing/phrases";
import { BackToTop } from "@/components/marketing/back-to-top";
import { InterviewerClip } from "@/components/marketing/interviewer-clip";
import { INTERVIEWER_CLIP } from "@/components/marketing/interviewer-sample";
import { getAppName } from "@/lib/branding";
import { isRegistrationOpen, freeStartLabel } from "@/lib/plans";
import { getPricingPlans } from "@/lib/pricing";
import { getSessionUserId } from "@/lib/current-user";
import { absoluteUrl, siteUrl } from "@/lib/site-url";
import { getPublicAiInterviews } from "@/lib/mock-interviews/public";
import { METRICS, rupees, type Difficulty } from "@/lib/mock-interviews/model";
import { categoryIcon } from "@/components/mock-interviews/category-icons";
import { InterviewMock, ReportMock, SampleReport, SetupMock, SpokenInterviewMock } from "@/components/marketing/ai-interviews-showcase";
import { ACTION_BUTTON_BG } from "@/components/ui/button";
import { PackageCard } from "@/components/mock-interviews/package-card";
import { getModuleSettings } from "@/lib/mock-interviews/config";
import { talkConfig } from "@/lib/mock-interviews/voices";
import { packagePrices, savingPercent } from "@/lib/mock-interviews/packages-model";
import { listPackagesOnSale } from "@/lib/mock-interviews/packages-data";

// Level colors match the booking form: Easy green, Medium amber, Hard red.
const LEVEL_LOOK: Record<Difficulty, { bar: string; chip: string; blurb: string }> = {
  Easy: { bar: "from-emerald-400 to-teal-400", chip: "border-emerald-200 bg-emerald-50 text-emerald-800", blurb: "A gentler warm-up. Good for a first run or a new kind of interview." },
  Medium: { bar: "from-amber-400 to-orange-400", chip: "border-amber-200 bg-amber-50 text-amber-800", blurb: "Pitched like a typical interview round." },
  Hard: { bar: "from-rose-400 to-pink-500", chip: "border-rose-200 bg-rose-50 text-rose-800", blurb: "Tougher questions for senior roles and final rounds." },
};

/** Signal bars for a level, so the word isn't the only cue. */
function SignalBars({ level }: { level: Difficulty }) {
  const n = level === "Easy" ? 1 : level === "Medium" ? 2 : 3;
  return (
    <span className="flex items-end gap-0.5" aria-hidden>
      {[1, 2, 3].map((i) => (
        <span key={i} className={cn("w-1 rounded-sm bg-current", i > n && "opacity-25")} style={{ height: 4 + i * 3 }} />
      ))}
    </span>
  );
}

// How to build up to the day, shown beside the kinds of interview.
const LADDER: { level: Difficulty; when: string; text: string }[] = [
  { level: "Easy", when: "A few days before", text: "Warm up and find the answers that need work." },
  { level: "Medium", when: "In between", text: "Pitched like a typical round. Work on the answers your report flagged." },
  { level: "Hard", when: "The night before", text: "Tougher questions and more follow-ups, like a final round." },
];

// Where "Book a practice interview" goes; signed-out visitors sign in first and land on it.
const BOOK = "/mock-interviews/ai/new";

export const dynamic = "force-dynamic";

const PATH = "/ai-mock-interviews";
const DESCRIPTION =
  "Practice with an AI interviewer who knows your resume and the job you want. Make your mistakes here, read a scored report on what to fix, and walk into the real interview ready.";

export async function generateMetadata(): Promise<Metadata> {
  const [appName, ai] = await Promise.all([getAppName(), getPublicAiInterviews()]);
  if (!ai) return { title: "Page not found", robots: { index: false } };
  const title = `AI Mock Interviews: Practice Before the Real One | ${appName}`;
  return {
    title: { absolute: title },
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { type: "website", url: PATH, title, description: DESCRIPTION, siteName: appName },
    twitter: { card: "summary_large_image", title, description: DESCRIPTION },
  };
}

const list = (xs: string[], last = "and") => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} ${last} ${xs[xs.length - 1]}` : (xs[0] ?? ""));

const heading = "text-3xl font-semibold tracking-tight text-balance sm:text-4xl";
const primary = `inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-medium transition-all active:translate-y-px ${ACTION_BUTTON_BG}`;
const secondary = "glass inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium transition-colors hover:bg-white/80";

export default async function AiMockInterviewsPage() {
  const [ai, appName, signupAllowed, sessionId, plans, settings, freeStart] = await Promise.all([
    getPublicAiInterviews(),
    getAppName(),
    isRegistrationOpen(),
    getSessionUserId(),
    getPricingPlans(),
    getModuleSettings(),
    freeStartLabel().catch(() => ({ label: "free plan", trialDays: 0 })),
  ]);
  if (!ai) notFound();
  const loggedIn = !!sessionId;
  const { pricing } = settings;
  const onSale = await listPackagesOnSale().catch(() => []);
  // Mock interview packages (owner, December 15, 2026): the best three on sale, biggest
  // saving first and the lower price on a tie. Buy goes into the app.
  const topPackages = onSale
    .map((p) => {
      const prices = packagePrices(p.items, pricing, p.discountPercent);
      return { ...p, actual: prices.actual, price: prices.package, saving: savingPercent(prices) };
    })
    .sort((a, b) => b.saving - a.saving || a.price - b.price)
    .slice(0, 3);
  const free = plans.find((p) => p.isFree && p.aiInterviewsIncluded > 0);
  const paidWithInterviews = plans.filter((p) => !p.isFree && (p.aiInterviewsIncluded > 0 || p.aiInterviewsIncludedYearly > 0));
  const lengthText = `${list(ai.durations.map(String), "or")} minutes`;
  // Spoken interviews, and the voices on offer (Interview settings → Conversation mode).
  const voices = talkConfig(settings.talk)?.voices.map((v) => v.name) ?? null;
  const spoken = !!voices;

  const PrimaryCta = ({ className = primary }: { className?: string }) => (
    <Link href={loggedIn ? BOOK : `/login?next=${encodeURIComponent(BOOK)}`} className={className}>
      Book a practice interview <ArrowRight className="size-4" aria-hidden />
    </Link>
  );

  const WHY = [
    { icon: Mic, title: "Say it out loud", text: "Knowing an answer and saying it well under pressure are two different things. Here you find out which answers come out right, before anyone is judging." },
    { icon: MessagesSquare, title: "Get pushed, | like you will be", text: "A real interviewer doesn't stop at your first answer. Ours asks \"why\" and \"what happened next\" too, so the follow-up question never catches you off guard." },
    { icon: Flame, title: "Fail without it | costing you", text: "Freeze, ramble, forget your best example. No employer ever sees your practice. You only see what to do better." },
  ];

  const STEPS = [
    { Mock: SetupMock, title: "Tell us about the interview", text: "The role, the kind of round, how hard you want it and how long. Add your resume and the job description, or pick a job you're already tracking." },
    {
      Mock: InterviewMock,
      title: "Have the conversation",
      text: `One question at a time${spoken ? ", out loud" : ""}, with follow-ups when an answer is thin. Lost your connection? You carry on where you stopped.`,
    },
    { Mock: ReportMock, title: "Read your report", text: "About a minute after you finish, see what went well, what to fix, and a stronger version of the answers that fell short." },
  ];

  const FAQ_ITEMS = [
    { q: "Is the interviewer a real person?", a: "No, it's AI, so you can practice as often as you like without feeling judged. Expert interviews with real people are coming soon." },
    ...(spoken
      ? [{ q: "What do I need?", a: "A computer with a microphone gives you the real thing: you answer out loud. On a phone, you type your answers instead." }]
      : [{ q: "Do I type my answers?", a: "Yes, you type them, and on most computers you can speak them instead." }]),
    { q: "What if my internet drops halfway?", a: `You carry on from the same question with the time you had left. You can be away for up to ${ai.resumeWindowMinutes} minutes in total.` },
    { q: "Can I stop early?", a: "Yes. The answers you've already given are still in your report." },
    { q: "Who sees my practice?", a: "You do. Your interviews and reports stay in your account and are never shared with employers." },
  ];

  const url = siteUrl();
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Service",
        name: "AI mock interviews",
        description: DESCRIPTION,
        url: absoluteUrl(PATH),
        provider: { "@type": "Organization", name: appName, url },
        offers: ai.levels.map((l) => ({ "@type": "Offer", name: `${l.difficulty} interview, per minute`, price: (l.finalPerMinutePaise / 100).toFixed(2), priceCurrency: "INR", url: absoluteUrl(PATH) })),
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
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-12 pb-16 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:pt-20 lg:pb-24">
          <div>
            <h1 className="text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl lg:text-[2.75rem]"><Phrases text="Make your mistakes here, | not in the real interview" /></h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Practice with an AI interviewer who knows your resume and the job you want. It asks {spoken ? "out loud" : "one question at a time"}, follows up like a real interviewer, and shows you exactly what to fix before the day that counts.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <PrimaryCta />
              {spoken && (
                <a href="#listen" className={secondary}>
                  <Volume2 className="size-4 text-primary" aria-hidden /> Hear the interviewer
                </a>
              )}
            </div>
            <p className="mt-4 text-sm text-muted-foreground">
              From {rupees(ai.fromPerMinutePaise)} a minute · {lengthText}
            </p>
          </div>
          <SpokenInterviewMock />
        </section>

        {/* 2. Why practice first */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <h2 className={heading}><Phrases text="Interviews are a skill, | and skills need practice" /></h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {WHY.map(({ icon: Icon, title, text }) => (
              <article key={title} className="glass rounded-3xl p-6">
                <span className="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm shadow-primary/20">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 text-lg font-semibold text-balance">
                  <Phrases text={title} />
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* 3. Hear the interviewer (spoken interviews only) */}
        {spoken && (
          <section id="listen" className="mx-auto grid max-w-6xl scroll-mt-28 items-center gap-8 px-4 pb-16 sm:px-6 lg:grid-cols-2 lg:pb-24">
            <div>
              <h2 className={heading}><Phrases text="It sounds like | a real interview" /></h2>
              <p className="mt-4 max-w-lg text-base leading-relaxed text-muted-foreground">Pick the voice you find easiest to follow, and talk it through like you would on the day.</p>
              {voices.length > 0 && (
                <p className="mt-5 flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-muted-foreground">Interviewers:</span>
                  {voices.map((v) => (
                    <span key={v} className="rounded-full bg-white/70 px-3 py-1 font-medium ring-1 ring-white/80">
                      {v}
                    </span>
                  ))}
                </p>
              )}
            </div>
            <InterviewerClip src={INTERVIEWER_CLIP.src} name={INTERVIEWER_CLIP.name} words={INTERVIEWER_CLIP.words} />
          </section>
        )}

        {/* 4. How it works */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <h2 className={heading}><Phrases text="Built around the job | you're going for" /></h2>
          <ol className="relative mt-10 grid gap-5 lg:grid-cols-3">
            {STEPS.map(({ Mock, title, text }, i) => (
              <li key={title} className="glass flex flex-col rounded-3xl p-5">
                <Mock />
                <div className="mt-5 flex items-start gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-violet-600 text-sm font-semibold text-white">{i + 1}</span>
                  <div>
                    <h3 className="text-base font-semibold">{title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{text}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* 5. Your report */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 sm:px-6 lg:grid-cols-2 lg:pb-24">
          <div>
            <span className="glass-subtle inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-primary">
              <BarChart3 className="size-3.5" aria-hidden /> Your report
            </span>
            <h2 className={cn(heading, "mt-4")}><Phrases text="Know exactly what to fix | before the real one" /></h2>
            <p className="mt-4 text-base text-muted-foreground">Every interview ends with a report on your own answers:</p>
            <ul className="mt-4 space-y-3">
              {[
                "Your score out of 100, and how it compares with last time",
                `Five skills: ${list(METRICS.map((m) => m.label))}`,
                "The answers that fell short, next to a stronger version written from what you actually said",
                "A short plan for what to practice before your next round",
              ].map((p) => (
                <li key={p} className="flex items-start gap-2.5 text-sm">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Check className="size-3.5" aria-hidden />
                  </span>
                  {p}
                </li>
              ))}
            </ul>
            <p className="mt-5 text-sm text-muted-foreground">Your Performance page charts every interview, so you can watch yourself get better.</p>
            <p className="mt-2 text-xs text-muted-foreground">The report beside this is a made-up sample.</p>
          </div>
          <SampleReport />
        </section>

        {/* 6. Kinds of interview: a build-up ladder and the lengths on the left, the kinds on the right */}
        <section className="mx-auto grid max-w-6xl gap-10 px-4 pb-16 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:gap-12 lg:pb-24">
          <div>
            <h2 className={heading}><Phrases text="Practice the round | you're facing" /></h2>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-muted-foreground">Pick the kind of interview, then how hard and how long. Then build up to the day.</p>

            <ol className="glass relative mt-8 space-y-5 rounded-3xl p-5 sm:p-6">
              <span aria-hidden className="absolute top-12 bottom-12 left-[2.35rem] w-px bg-gradient-to-b from-emerald-300 via-amber-300 to-rose-300 sm:left-[2.6rem]" />
              {LADDER.map(({ level, when, text }) => (
                <li key={level} className="relative flex items-start gap-4">
                  <span className={cn("relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full border bg-white", LEVEL_LOOK[level].chip)}>
                    <SignalBars level={level} />
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-semibold">{level}</span>
                      <span className="text-xs font-medium text-muted-foreground">{when}</span>
                    </span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-muted-foreground">{text}</span>
                  </span>
                </li>
              ))}
            </ol>

            <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ai.durations.map((d) => (
                <div key={d} className="rounded-2xl bg-white/60 px-3 py-2.5 text-center ring-1 ring-white/80">
                  <span className="flex items-center justify-center gap-1.5 text-sm font-semibold">
                    <Clock className="size-3.5 text-primary" aria-hidden /> {d} min
                  </span>
                  <span className="block text-[11px] text-muted-foreground">up to {ai.questions[d]} questions</span>
                </div>
              ))}
            </div>
          </div>

          <ul className="grid grid-cols-2 content-start gap-3 sm:grid-cols-3 lg:grid-cols-2">
            {ai.categories.map((c) => {
              const Icon = categoryIcon(c, ai.categoryIcons);
              return (
                <li key={c} className="glass flex min-h-16 min-w-0 items-center gap-2 rounded-2xl p-2.5 transition-transform duration-200 hover:-translate-y-0.5 sm:gap-3 sm:p-3 motion-reduce:hover:translate-y-0">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary/15 to-violet-500/15 text-primary ring-1 ring-white/70 sm:size-10">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 text-[13px] leading-tight font-medium break-words sm:text-sm">{c}</span>
                </li>
              );
            })}
          </ul>
        </section>

        {/* 7. Prices */}
        <section id="pricing" className="scroll-mt-24">
          <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
            <h2 className={heading}><Phrases text="Pay only for | the practice you book" /></h2>
            <p className="mt-4 max-w-2xl text-base text-muted-foreground">Choose a level, then a length. The price you see is the price you pay.</p>
            <div className="mx-auto mt-10 grid max-w-md gap-5 lg:max-w-none lg:grid-cols-3">
              {ai.levels.map((l) => {
                const t = LEVEL_LOOK[l.difficulty];
                return (
                  <div
                    key={l.difficulty}
                    className={cn("glass relative flex flex-col overflow-hidden rounded-3xl p-5 sm:p-6", l.difficulty === "Medium" && "lg:-translate-y-2 lg:shadow-xl")}
                  >
                    <span aria-hidden className={cn("absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r", t.bar)} />
                    <div className="flex items-center justify-between gap-3">
                      <span className={cn("inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold", t.chip)}>
                        <SignalBars level={l.difficulty} /> {l.difficulty}
                      </span>
                      {l.discountPercent > 0 && (
                        <span className="rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-white">{l.discountPercent}% off</span>
                      )}
                    </div>
                    <p className="mt-3 text-sm text-muted-foreground">{t.blurb}</p>
                    <p className="mt-5 flex flex-wrap items-baseline gap-x-2">
                      <span className="text-4xl font-semibold tracking-tight">{rupees(l.finalPerMinutePaise)}</span>
                      <span className="text-sm text-muted-foreground">a minute</span>
                      {l.discountPercent > 0 && <s className="text-sm text-muted-foreground">{rupees(l.ratePerMinutePaise)}</s>}
                    </p>
                    <ul className="mt-5 divide-y divide-white/70 rounded-2xl bg-white/55 ring-1 ring-white/80">
                      {l.quotes.map((q) => (
                        <li key={q.durationMin} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                          <span className="flex items-center gap-2.5 text-sm">
                            <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                            <span>
                              <span className="font-medium">{q.durationMin} min</span>
                              <span className="block text-[11px] text-muted-foreground">up to {ai.questions[q.durationMin]} questions</span>
                            </span>
                          </span>
                          <span className="text-right">
                            <span className="block text-sm font-semibold tabular-nums">{rupees(q.pricePaise)}</span>
                            {q.fullPaise > q.pricePaise && <s className="block text-[11px] text-muted-foreground tabular-nums">{rupees(q.fullPaise)}</s>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>

            <div className="glass mt-10 grid gap-5 rounded-3xl p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
              {[
                { icon: ReceiptText, title: "No surprises at checkout", text: "The price you see is the full price." },
                { icon: CalendarClock, title: `${ai.bookingValidDays} days to use it`, text: "Start whenever you're ready within that time." },
                { icon: PencilLine, title: "Change it until you start", text: "Everything except the level and length." },
                ...(free
                  ? [
                      {
                        icon: Gift,
                        title: `${free.aiInterviewsIncluded === 1 ? "One interview" : `${free.aiInterviewsIncluded} interviews`} on ${free.name}`,
                        text: "Included once, at no charge, to try it.",
                      },
                    ]
                  : []),
                ...(paidWithInterviews.length
                  ? [{ icon: Crown, title: "Included in some plans", text: `${paidWithInterviews.map((p) => p.name).join(" and ")} ${paidWithInterviews.length === 1 ? "includes" : "include"} interviews every billing period.` }]
                  : []),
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

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <PrimaryCta />
              {paidWithInterviews.length > 0 && (
                <Link href="/pricing" className={secondary}>
                  Compare plans
                </Link>
              )}
            </div>
          </div>
        </section>

        {/* Mock interview packages: the top three on sale; buying happens inside the app (P6a). */}
        {topPackages.length > 0 && (
          <section id="packages" className="scroll-mt-24">
            <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
              <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-12">
                <div>
                  <span className="glass-subtle inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-primary">
                    <Package className="size-3.5" aria-hidden /> Mock interview packages
                  </span>
                  <h2 className={cn(heading, "mt-4")}><Phrases text="Practicing for several interviews? | Get a package" /></h2>
                  <p className="mt-4 text-base leading-relaxed text-muted-foreground">
                    One practice run rarely fixes everything. A package gives you a few interviews together, so you can practice, read your report, and go again.
                  </p>
                </div>
                <ul className="space-y-3">
                  {["Pay less than booking each interview on its own", "Use each one on any kind of interview", "Book them whenever you're ready, within the days shown"].map((t) => (
                    <li key={t} className="flex items-start gap-2.5 text-sm">
                      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Check className="size-3.5" aria-hidden />
                      </span>
                      {t}
                    </li>
                  ))}
                </ul>
              </div>
              <div
                className={cn(
                  "mt-10 grid gap-5",
                  topPackages.length === 1 && "max-w-md",
                  topPackages.length === 2 && "max-w-4xl sm:grid-cols-2",
                  topPackages.length === 3 && "sm:grid-cols-2 lg:grid-cols-3",
                )}
              >
                {topPackages.map((p) => (
                  <PackageCard
                    key={p.id}
                    glass
                    marketing
                    pkg={p}
                    action={
                      <Link
                        href={`/mock-interviews/packages?package=${p.id}`}
                        className={cn("inline-flex min-h-11 w-full items-center justify-center rounded-xl px-5 py-3 text-sm font-medium text-white", ACTION_BUTTON_BG)}
                      >
                        {loggedIn ? `Buy for ${rupees(p.price)}` : "Sign in to buy"}
                      </Link>
                    }
                  />
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 8. Practice the exact job */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <div className="glass grid items-center gap-6 rounded-3xl p-6 sm:p-10 md:grid-cols-[auto_1fr_auto]">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm shadow-primary/20">
              <Briefcase className="size-6" aria-hidden />
            </span>
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl"><Phrases text="Got the call? | Practice that interview" /></h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                If you&apos;re tracking the job in {appName}, practice straight from it. The interviewer asks about that role and that company&apos;s job description, so you rehearse the real thing.
              </p>
            </div>
            {loggedIn ? (
              <Link href="/leads" className={cn(secondary, "shrink-0")}>
                Open my jobs <ArrowRight className="size-4" aria-hidden />
              </Link>
            ) : signupAllowed ? (
              <Link href="/signup" className={cn(secondary, "shrink-0")}>
                {freeStart.trialDays > 0 ? "Start free trial" : "Get started free"} <ArrowRight className="size-4" aria-hidden />
              </Link>
            ) : null}
          </div>
        </section>

        {/* 9. Questions */}
        <section id="faq" className="mx-auto grid max-w-6xl scroll-mt-24 gap-8 px-4 pb-16 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:gap-12 lg:pb-24">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <h2 className={heading}>Before you book</h2>
          </div>
          <FaqCards items={FAQ_ITEMS} />
        </section>

        {/* 10. Last call */}
        <section aria-label="Book" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-[oklch(0.46_0.22_294)] to-[oklch(0.5_0.2_308)] px-6 py-10 text-primary-foreground shadow-xl sm:px-10 sm:py-12">
            <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-white/10 blur-2xl" />
            <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-10 size-72 rounded-full bg-white/10 blur-2xl" />
            <div className="relative grid items-center gap-8 lg:grid-cols-[1.3fr_1fr]">
              <div>
                <h2 className="max-w-xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl"><Phrases text="Walk in | having done it | once already" /></h2>
                <p className="mt-3 max-w-lg text-sm leading-relaxed text-primary-foreground/85 sm:text-base">
                  <Phrases text="Book a practice interview for the role you're going for, | and find your mistakes before they find you." />
                </p>
                <p className="mt-5 flex items-center gap-1.5 text-sm text-primary-foreground/85">
                  <ShieldCheck className="size-4" aria-hidden /> Never shared with employers
                </p>
              </div>
              <PrimaryCta className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-semibold text-primary shadow-sm transition-transform hover:scale-[1.02] motion-reduce:hover:scale-100" />
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
      <BackToTop />
    </div>
  );
}
