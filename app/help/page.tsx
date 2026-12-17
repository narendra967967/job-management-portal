// Public guides list (copy approved December 18, 2026: docs/website/guides-copy.md).
// Shows the How-to guides admin switched to "Show on the public site", in menu
// order, with a search box. The in-app /guides stays as it is.

import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, Mail, MessageCircle } from "lucide-react";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-chrome";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { BackToTop } from "@/components/marketing/back-to-top";
import { Phrases } from "@/components/marketing/phrases";
import { GuidesIndex } from "@/components/marketing/guides-index";
import { getAppName, getSupportEmail } from "@/lib/branding";
import { freeStartLabel, isRegistrationOpen } from "@/lib/plans";
import { getSessionUserId } from "@/lib/current-user";
import { HELP_PATH, publicGuides } from "@/lib/public-guides";
import { absoluteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const appName = await getAppName();
  const title = `How-to Guides: Step-by-Step Help | ${appName}`;
  const description = `Short, step-by-step guides for ${appName}: setting up job alerts, tracking jobs, checking your resume and practicing interviews.`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: HELP_PATH },
    openGraph: { type: "website", url: HELP_PATH, title, description, siteName: appName },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function HelpPage() {
  const [appName, supportEmail, guides, freeStart, signupAllowed, sessionId] = await Promise.all([
    getAppName(),
    getSupportEmail(),
    publicGuides(),
    freeStartLabel().catch(() => ({ label: "free plan", trialDays: 0 })),
    isRegistrationOpen(),
    getSessionUserId(),
  ]);
  const loggedIn = !!sessionId;
  const trial = freeStart.trialDays > 0;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "How-to guides",
    url: absoluteUrl(HELP_PATH),
    hasPart: guides.map((g) => ({ "@type": "Article", headline: g.title, url: absoluteUrl(`${HELP_PATH}/${g.slug}`) })),
  };

  return (
    <div className="relative isolate min-h-dvh">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <GlassBackdrop />
      <PublicHeader />

      <main>
        <section className="mx-auto max-w-6xl px-4 pt-12 pb-16 sm:px-6 lg:pt-20 lg:pb-20">
          <div className="mx-auto max-w-2xl text-center">
            <span className="glass-subtle inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-primary">Guides</span>
            <h1 className="mt-4 text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl">
              <Phrases text={`Step-by-step help | for every part of ${appName}`} />
            </h1>
            <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
              Short guides with the exact buttons to press. Read them before you sign up, or come back whenever you&apos;re stuck.
            </p>
          </div>
          <GuidesIndex guides={guides.map((g) => ({ slug: g.slug, title: g.title, summary: g.summary, icon: g.icon }))} supportEmail={supportEmail} />
        </section>

        {/* Can't find it + last call */}
        <section className="mx-auto grid max-w-6xl gap-5 px-4 pb-16 sm:px-6 lg:grid-cols-2 lg:pb-24">
          <div className="rounded-3xl bg-primary/5 p-6 ring-1 ring-primary/10 sm:p-8">
            <p className="flex items-center gap-2 text-lg font-semibold">
              <span className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white">
                <MessageCircle className="size-5" aria-hidden />
              </span>
              Can&apos;t find what you need?
            </p>
            {supportEmail ? (
              <>
                <p className="mt-3 text-sm text-muted-foreground">Write to us, and we&apos;ll help.</p>
                <a href={`mailto:${supportEmail}`} className="mt-4 flex min-h-11 items-center gap-2 rounded-xl bg-white/80 px-4 py-2.5 text-sm font-medium break-all transition-colors hover:bg-white">
                  <Mail className="size-4 shrink-0 text-primary" aria-hidden /> {supportEmail}
                </a>
              </>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">Reach us any time through Help &amp; support in the app.</p>
            )}
          </div>
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-[oklch(0.46_0.22_294)] to-[oklch(0.5_0.2_308)] p-6 text-primary-foreground shadow-xl sm:p-8">
            <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-white/10 blur-2xl" />
            <p className="relative text-2xl font-semibold tracking-tight">Ready to try it?</p>
            {!loggedIn && trial && <p className="relative mt-2 text-sm text-primary-foreground/85">Start free for {freeStart.trialDays} days. No card needed.</p>}
            <div className="relative mt-5 flex flex-wrap gap-3">
              <Link
                href={loggedIn ? "/leads" : signupAllowed ? "/signup" : "/login"}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-semibold text-primary shadow-sm transition-transform hover:scale-[1.02] motion-reduce:hover:scale-100"
              >
                {loggedIn ? `Open ${appName}` : signupAllowed ? (trial ? "Start free trial" : "Get started free") : "Log in"} <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link href="/pricing" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-white/15 px-6 text-sm font-semibold text-white ring-1 ring-white/30 transition-colors hover:bg-white/25">
                See pricing
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
      <BackToTop />
    </div>
  );
}
