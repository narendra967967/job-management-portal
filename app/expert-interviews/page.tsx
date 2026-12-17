// Public page for Expert interviews (copy approved December 17, 2026:
// docs/website/expert-interviews-copy.md). While admin has them on Coming soon
// it's a waitlist page; once they're Open, the form gives way to a button into
// the app (the full landing page comes with Release 2). Nothing here promises a
// date, and nothing about interviewer pay or rules still with the CA and lawyer.

import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, BellRing, CalendarClock, Mail, MessageCircle, MessageSquareText, Search, UserRound, Video } from "lucide-react";
import { cn } from "@/lib/utils";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-chrome";
import { FaqCards } from "@/components/marketing/faq-cards";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { BackToTop } from "@/components/marketing/back-to-top";
import { Phrases } from "@/components/marketing/phrases";
import { SOFT_BUTTON } from "@/components/marketing/button-styles";
import { ExpertWaitlistForm, LeaveWaitlistCard } from "@/components/marketing/expert-waitlist-form";
import { ACTION_BUTTON_BG } from "@/components/ui/button";
import { getAppName, getSupportEmail } from "@/lib/branding";
import { getSessionUser } from "@/lib/current-user";
import { captchaSiteKey } from "@/lib/captcha";
import { getModuleSettings } from "@/lib/mock-interviews/config";
import { getPublicAiInterviews } from "@/lib/mock-interviews/public";
import { rupees } from "@/lib/mock-interviews/model";
import { EXPERT_PAGE_PATH, isOnWaitlist } from "@/lib/expert-waitlist";
import { absoluteUrl, siteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

const DESCRIPTION =
  "Practice with an experienced professional from your field and get their honest feedback. Expert interviews are coming soon to Jobtiva: join the waitlist.";

export async function generateMetadata(): Promise<Metadata> {
  const appName = await getAppName();
  const title = `Expert Mock Interviews: Practice With a Professional | ${appName}`;
  return {
    title: { absolute: title },
    description: DESCRIPTION,
    alternates: { canonical: EXPERT_PAGE_PATH },
    openGraph: { type: "website", url: EXPERT_PAGE_PATH, title, description: DESCRIPTION, siteName: appName },
    twitter: { card: "summary_large_image", title, description: DESCRIPTION },
  };
}

const heading = "text-[1.75rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl";
const primary = `inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-medium transition-all active:translate-y-px ${ACTION_BUTTON_BG}`;

const STEPS = [
  { icon: Search, title: "Pick your interviewer", text: "Browse people by role, industry and experience, with their reviews." },
  { icon: CalendarClock, title: "Book a time that suits you", text: "See the price and length before you book." },
  { icon: Video, title: "Have the interview", text: "Face to face on a video call, like the real round." },
  { icon: MessageSquareText, title: "Get your feedback", text: "A written review on the same five skills as your AI interviews, with their own notes on what to fix." },
];

const FAQ_ITEMS = [
  { q: "When will Expert interviews open?", a: "We don't have a date yet. Join the waitlist and we'll email you the day they open." },
  { q: "Who will the interviewers be?", a: "Professionals who have worked in the roles you're preparing for. Everyone who applies to interview is checked by us before they can take a booking." },
  { q: "How much will it cost?", a: "Each expert sets their own price, and you'll see it, with the length, before you book." },
  { q: "What will the interviewer see about me?", a: "Your resume, for that interview only. They never see your email address or phone number." },
  { q: "I'm on the waitlist. What happens to my email?", a: "We use it only to tell you about Expert interviews, and you can unsubscribe in one click." },
];

export default async function ExpertInterviewsPage({ searchParams }: { searchParams: Promise<{ leave?: string }> }) {
  const [{ leave }, appName, me, siteKey, settings, ai, supportEmail] = await Promise.all([
    searchParams,
    getAppName(),
    getSessionUser(),
    captchaSiteKey(),
    getModuleSettings(),
    getPublicAiInterviews(),
    getSupportEmail(),
  ]);
  const open = settings.humanState === "open";
  const onList = me ? await isOnWaitlist(me.email) : false;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", name: "Expert interviews", description: DESCRIPTION, url: absoluteUrl(EXPERT_PAGE_PATH), isPartOf: { "@type": "WebSite", name: appName, url: siteUrl() } },
      { "@type": "FAQPage", mainEntity: FAQ_ITEMS.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
    ],
  };

  const JoinButton = ({ interviewer = false, className = SOFT_BUTTON }: { interviewer?: boolean; className?: string }) =>
    open ? null : (
      <a href={interviewer ? "#join-as-interviewer" : "#waitlist"} className={className}>
        <BellRing className="size-4" aria-hidden /> Join the waitlist
      </a>
    );

  return (
    <div className="relative isolate min-h-dvh">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <GlassBackdrop />
      <PublicHeader />

      <main>
        {/* 1. Hero with the waitlist */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pt-12 pb-16 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:gap-14 lg:pt-20 lg:pb-24">
          <div>
            <span className="glass-subtle inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-primary">
              <UserRound className="size-3.5" aria-hidden /> {open ? "Now open" : "Coming soon"}
            </span>
            <h1 className="mt-4 text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl lg:text-[2.9rem]">
              <Phrases text="Practice with someone | who's done the job" />
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              A real practice interview with an experienced professional from your field, and their honest feedback afterwards.
              {open ? "" : " We're building it now."}
            </p>
            {open && (
              <Link href="/mock-interviews/expert" className={cn(primary, "mt-8")}>
                Find an interviewer <ArrowRight className="size-4" aria-hidden />
              </Link>
            )}
          </div>
          {!open &&
            (leave ? <LeaveWaitlistCard token={leave} /> : <ExpertWaitlistForm signedInEmail={me?.email ?? null} alreadyOnList={onList} captchaSiteKey={siteKey} />)}
        </section>

        {/* 2. What it will be like */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <h2 className={heading}>
            <Phrases text="One real interview, | one honest review" />
          </h2>
          <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="glass relative rounded-3xl p-6">
                <span className="absolute top-5 right-5 text-xs font-semibold text-muted-foreground tabular-nums">0{i + 1}</span>
                <span className="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm shadow-primary/20">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 text-base font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* 3. AI and expert, side by side */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <h2 className={heading}>
            <Phrases text="Practice often with AI. | Test yourself with an expert." />
          </h2>
          <div className="glass mt-8 overflow-hidden rounded-3xl">
            <table className="w-full table-fixed text-left text-sm">
              <caption className="sr-only">AI mock interviews and Expert interviews compared</caption>
              <thead>
                <tr className="border-b border-white/70">
                  <th scope="col" className="w-[28%] px-3 py-3 sm:px-5" />
                  <th scope="col" className="px-3 py-3 font-semibold sm:px-5">AI mock interviews</th>
                  <th scope="col" className="px-3 py-3 font-semibold text-primary sm:px-5">Expert interviews</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/60">
                {[
                  ["Who asks", "An AI interviewer", "A professional from your field"],
                  ["When", "Any time, right away", "A time you book with them"],
                  ["Best for", "Lots of practice, fixing your answers", "A real-world view before the big one"],
                  ["Feedback", "A report a minute after you finish", "A written review from the expert"],
                  ["Price", ai ? `From ${rupees(ai.fromPerMinutePaise)} a minute` : "Paid per minute", "Set by each expert, shown before you book"],
                ].map(([label, a, e]) => (
                  <tr key={label}>
                    <th scope="row" className="px-3 py-3 text-xs font-medium text-muted-foreground sm:px-5 sm:text-sm">{label}</th>
                    <td className="px-3 py-3 text-xs sm:px-5 sm:text-sm">{a}</td>
                    <td className="px-3 py-3 text-xs font-medium sm:px-5 sm:text-sm">{e}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {ai && (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <p className="text-sm text-muted-foreground">Don&apos;t want to wait? Start with the AI interviewer today.</p>
              <Link href="/ai-mock-interviews" className={SOFT_BUTTON}>
                See AI mock interviews <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          )}
        </section>

        {/* 4. Be an interviewer */}
        {!open && (
          <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary/12 via-white/70 to-violet-500/10 p-6 ring-1 ring-primary/15 sm:p-10">
              <div aria-hidden className="pointer-events-none absolute -top-20 -right-16 size-56 rounded-full bg-primary/10 blur-2xl" />
              <div className="relative grid items-center gap-6 lg:grid-cols-[1fr_auto]">
                <div>
                  <h2 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
                    <Phrases text="Hired or interviewed people | in your field?" />
                  </h2>
                  <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                    Help job seekers get ready for the real thing, on your own schedule. Every interviewer is checked by us before they can take bookings. Join the waitlist and tick
                    &ldquo;I&apos;d also like to be an interviewer&rdquo;, and we&apos;ll tell you first when applications open.
                  </p>
                </div>
                <JoinButton interviewer />
              </div>
            </div>
          </section>
        )}

        {/* 5. Questions */}
        <section id="faq" className="mx-auto grid max-w-6xl scroll-mt-24 gap-8 px-4 pb-16 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:gap-12 lg:pb-24">
          <div className="space-y-6 lg:sticky lg:top-28 lg:self-start">
            <h2 className={heading}>Questions</h2>
            <div className="rounded-3xl bg-primary/5 p-5 ring-1 ring-primary/10 sm:p-6">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white">
                  <MessageCircle className="size-4" aria-hidden />
                </span>
                Question not here?
              </p>
              {supportEmail ? (
                <a href={`mailto:${supportEmail}`} className="mt-3 flex min-h-11 items-center gap-2 rounded-xl bg-white/80 px-4 py-2.5 text-sm font-medium break-all transition-colors hover:bg-white">
                  <Mail className="size-4 shrink-0 text-primary" aria-hidden /> {supportEmail}
                </a>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">Reach us any time through Help &amp; support in the app.</p>
              )}
            </div>
          </div>
          <FaqCards items={FAQ_ITEMS} />
        </section>

        {/* 6. Last call */}
        {!open && (
          <section aria-label="Join the waitlist" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-[oklch(0.46_0.22_294)] to-[oklch(0.5_0.2_308)] px-5 py-10 text-primary-foreground shadow-xl sm:px-10 sm:py-12">
              <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-white/10 blur-2xl" />
              <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-10 size-72 rounded-full bg-white/10 blur-2xl" />
              <div className="relative grid items-center gap-8 lg:grid-cols-[1.3fr_1fr]">
                <div>
                  <h2 className="max-w-xl text-[1.6rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl">Be the first to know</h2>
                  <p className="mt-3 max-w-lg text-sm leading-relaxed text-primary-foreground/85 sm:text-base">
                    {`Join the waitlist${ai ? ", and start practicing with the AI interviewer while you wait." : "."}`}
                  </p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
                  <JoinButton className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-semibold text-primary shadow-sm transition-transform hover:scale-[1.02] motion-reduce:hover:scale-100" />
                  {ai && (
                    <Link
                      href="/ai-mock-interviews"
                      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white/15 px-6 text-sm font-semibold text-white ring-1 ring-white/30 transition-colors hover:bg-white/25"
                    >
                      See AI mock interviews <ArrowRight className="size-4" aria-hidden />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <PublicFooter />
      <BackToTop />
    </div>
  );
}
