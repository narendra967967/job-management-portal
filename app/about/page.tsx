// Public About page (copy approved December 17, 2026: docs/website/about-copy.md).
// The owner chose to skip a personal story, so "Why Jobtiva exists" says only
// what the product is for. Principles are things that are true in the product
// today; the business name and address come from admin Billing. No invented
// team size, history or user numbers.

import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, Bot, FileSearch, GraduationCap, Hand, LayoutGrid, Mail, MailCheck, ReceiptText, ShieldCheck, Sparkles, UserRound, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-chrome";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { BackToTop } from "@/components/marketing/back-to-top";
import { Phrases } from "@/components/marketing/phrases";
import { SOFT_BUTTON } from "@/components/marketing/button-styles";
import { BusinessAddress } from "@/components/marketing/business-address";
import { getAppName, getSupportEmail } from "@/lib/branding";
import { getPublicBusiness } from "@/lib/billing-data";
import { freeStartLabel, isRegistrationOpen } from "@/lib/plans";
import { getSessionUserId } from "@/lib/current-user";
import { publicAiInterviewsOpen } from "@/lib/mock-interviews/config";
import { publicAtsCheckOpen } from "@/lib/ats-reports/public";
import { absoluteUrl, siteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

const PATH = "/about";

export async function generateMetadata(): Promise<Metadata> {
  const appName = await getAppName();
  const title = `About ${appName}: A Calmer Way to Look for Work`;
  const description = `${appName} helps people keep their job search in one place and practice for interviews before the real ones. Who we are, what we believe and how to reach us.`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: PATH },
    openGraph: { type: "website", url: PATH, title, description, siteName: appName },
    twitter: { card: "summary_large_image", title, description },
  };
}

const heading = "text-[1.75rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl";

export default async function AboutPage() {
  const [appName, supportEmail, business, freeStart, signupAllowed, sessionId, interviews, ats] = await Promise.all([
    getAppName(),
    getSupportEmail(),
    getPublicBusiness(),
    freeStartLabel().catch(() => ({ label: "free plan", trialDays: 0 })),
    isRegistrationOpen(),
    getSessionUserId(),
    publicAiInterviewsOpen(),
    publicAtsCheckOpen(),
  ]);
  const loggedIn = !!sessionId;
  const trial = freeStart.trialDays > 0;

  const BELIEFS: { icon: LucideIcon; title: string; text: string }[] = [
    { icon: Hand, title: "You apply, not us", text: `${appName} never applies to jobs or messages anyone for you. You're always the one who hits send.` },
    { icon: MailCheck, title: "Your inbox stays yours", text: "We never open your email. We only see the job alerts you choose to send us." },
    { icon: ShieldCheck, title: "Your data isn't for sale", text: "It's never sold or used for ads." },
    { icon: GraduationCap, title: "Mistakes belong in practice", text: "A practice interview is where to get it wrong, so the real one goes better." },
    { icon: Sparkles, title: "Straight about what we can't do", text: "No checker can promise an interview, and we say so. We'd rather tell you what helps than sell you a guarantee." },
    { icon: ReceiptText, title: "Fair to start, fair to stay", text: "Start free with no card. Plans never renew by themselves." },
  ];

  const MODULES: { icon: LucideIcon; title: string; text: string; href: string; label: string; soon?: boolean }[] = [
    { icon: LayoutGrid, title: "Job tracker", text: "Every job from your alerts, from New to Offer.", href: "/job-tracker", label: "See the job tracker" },
    ...(ats ? [{ icon: FileSearch, title: "Resume ATS checker", text: "See what to fix before you send it.", href: "/resume-ats-checker", label: "Check my resume" }] : []),
    ...(interviews ? [{ icon: Bot, title: "AI mock interviews", text: "Practice the round you're facing, out loud.", href: "/ai-mock-interviews", label: "See AI mock interviews" }] : []),
    { icon: UserRound, title: "Expert interviews", text: "Practice with a professional from your field.", href: "/expert-interviews", label: "Join the waitlist", soon: true },
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: `About ${appName}`,
    url: absoluteUrl(PATH),
    mainEntity: {
      "@type": "Organization",
      name: business?.name ?? appName,
      url: siteUrl(),
      ...(supportEmail ? { email: supportEmail } : {}),
      ...(business ? { address: { "@type": "PostalAddress", streetAddress: business.addressLines.join(", ") } } : {}),
    },
  };

  const startHref = loggedIn ? "/leads" : signupAllowed ? "/signup" : "/login";
  const startLabel = loggedIn ? "Go to my jobs" : signupAllowed ? (trial ? "Start free trial" : "Get started free") : "Log in";

  return (
    <div className="relative isolate min-h-dvh">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <GlassBackdrop />
      <PublicHeader />

      <main>
        {/* 1. Hero */}
        <section className="mx-auto max-w-4xl px-4 pt-12 pb-14 text-center sm:px-6 lg:pt-20 lg:pb-20">
          <span className="glass-subtle inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-primary">About {appName}</span>
          <h1 className="mt-4 text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl">
            <Phrases text="A calmer way | to look for work" />
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            {appName} helps people keep their job search in one place and practice for interviews before the real ones. It&apos;s for anyone looking for a job, whether it&apos;s
            their first or their fifth.
          </p>
        </section>

        {/* 2. Why it exists */}
        <section className="mx-auto max-w-4xl px-4 pb-16 sm:px-6 lg:pb-24">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary/12 via-white/70 to-violet-500/10 p-6 ring-1 ring-primary/15 sm:p-10">
            <div aria-hidden className="pointer-events-none absolute -top-20 -right-16 size-56 rounded-full bg-primary/10 blur-2xl" />
            <h2 className={cn(heading, "relative")}>Why {appName} exists</h2>
            <p className="relative mt-4 text-base leading-relaxed sm:text-lg">
              Most people learn to interview by sitting real interviews, and every mistake costs them a chance at a job. {appName} lets you make those mistakes in practice instead,
              see what went wrong, and fix it before the interview that counts.
            </p>
            <p className="relative mt-4 text-base leading-relaxed sm:text-lg">
              We also believe a good job search is a short list of jobs you really want, followed up properly. Not a hundred applications you&apos;ve lost track of.
            </p>
          </div>
        </section>

        {/* 3. What we believe */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <h2 className={heading}>
            <Phrases text="What we hold | ourselves to" />
          </h2>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BELIEFS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="glass rounded-3xl p-6">
                <span className="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm shadow-primary/20">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* 4. What it does */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <h2 className={heading}>Everything in one place</h2>
          <ul className="glass mt-8 divide-y divide-white/70 rounded-3xl">
            {MODULES.map(({ icon: Icon, title, text, href, label, soon }) => (
              <li key={title} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 text-base font-semibold">
                    {title}
                    {soon && <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground ring-1 ring-white">Coming soon</span>}
                  </span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{text}</span>
                </span>
                <Link href={href} className={cn(SOFT_BUTTON, "shrink-0 self-start sm:self-center")}>
                  {label} <ArrowRight className="size-4" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* 5. Who's behind it */}
        <section id="contact" className="mx-auto grid max-w-6xl scroll-mt-24 items-center gap-8 px-4 pb-16 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:gap-12 lg:pb-24">
          <div>
            <h2 className={heading}>
              <Phrases text="A real business | you can reach" />
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">
              {business
                ? business.name.trim().toLowerCase() === appName.trim().toLowerCase()
                  ? `${appName} is based in ${business.addressLines[business.addressLines.length - 1]}. `
                  : `${appName} is run by ${business.name}, from ${business.addressLines[business.addressLines.length - 1]}. `
                : ""}
              Questions, feedback or a problem with your account? Write to us, and we&apos;ll get back to you.
            </p>
          </div>
          <div className="glass space-y-4 rounded-3xl p-5 sm:p-6">
            {supportEmail && (
              <a href={`mailto:${supportEmail}`} className="flex min-h-11 items-center gap-2 rounded-xl bg-white/80 px-4 py-2.5 text-sm font-medium break-all transition-colors hover:bg-white">
                <Mail className="size-4 shrink-0 text-primary" aria-hidden /> {supportEmail}
              </a>
            )}
            {business && <BusinessAddress business={business} className="rounded-xl bg-white/50 px-4 py-3" />}
          </div>
        </section>

        {/* 6. Last call */}
        <section aria-label="Get started" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:pb-24">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-[oklch(0.46_0.22_294)] to-[oklch(0.5_0.2_308)] px-5 py-10 text-primary-foreground shadow-xl sm:px-10 sm:py-12">
            <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-white/10 blur-2xl" />
            <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-10 size-72 rounded-full bg-white/10 blur-2xl" />
            <div className="relative grid items-center gap-8 lg:grid-cols-[1.3fr_1fr]">
              <div>
                <h2 className="max-w-xl text-[1.6rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl">See if it helps your search</h2>
                {!loggedIn && trial && (
                  <p className="mt-3 max-w-lg text-sm leading-relaxed text-primary-foreground/85 sm:text-base">Start free for {freeStart.trialDays} days. No card needed.</p>
                )}
              </div>
              <div className="flex flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
                <Link
                  href={startHref}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-semibold text-primary shadow-sm transition-transform hover:scale-[1.02] motion-reduce:hover:scale-100"
                >
                  {startLabel} <ArrowRight className="size-4" aria-hidden />
                </Link>
                <Link href="/pricing" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white/15 px-6 text-sm font-semibold text-white ring-1 ring-white/30 transition-colors hover:bg-white/25">
                  See pricing
                </Link>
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
