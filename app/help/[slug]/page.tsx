// One public guide (/help/<slug>): a How-to guide admin switched to "Show on the
// public site", shown exactly as written (sanitized HTML, the same styles as the
// in-app guides). Anything not public is a 404.

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, LayoutGrid } from "lucide-react";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-chrome";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { BackToTop } from "@/components/marketing/back-to-top";
import { SOFT_BUTTON } from "@/components/marketing/button-styles";
import { ACTION_BUTTON_BG } from "@/components/ui/button";
import { getAppName } from "@/lib/branding";
import { share } from "@/lib/share";
import { freeStartLabel, isRegistrationOpen } from "@/lib/plans";
import { getSessionUserId } from "@/lib/current-user";
import { guideIcon } from "@/lib/guide-icons";
import { HELP_PATH, publicGuide, publicGuides } from "@/lib/public-guides";
import { absoluteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const [appName, g] = await Promise.all([getAppName(), publicGuide(slug)]);
  if (!g) return { title: "Page not found", robots: { index: false } };
  const title = `${g.title} | ${appName} Guides`;
  const path = `${HELP_PATH}/${g.slug}`;
  // Search results have room for more than the one line shown on the page.
  const description = g.summary.length < 100 ? `${g.summary} A step-by-step ${appName} guide.`.trim() : g.summary;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    ...share({ appName, path, title, description, article: { modifiedTime: g.updatedAt } }),
  };
}

const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

export default async function HelpGuidePage({ params }: Params) {
  const { slug } = await params;
  const [g, all, appName, freeStart, signupAllowed, sessionId] = await Promise.all([
    publicGuide(slug),
    publicGuides(),
    getAppName(),
    freeStartLabel().catch(() => ({ label: "free plan", trialDays: 0 })),
    isRegistrationOpen(),
    getSessionUserId(),
  ]);
  if (!g) notFound();
  const at = all.findIndex((x) => x.slug === g.slug);
  const next = at >= 0 && at < all.length - 1 ? all[at + 1] : null;
  const Icon = guideIcon(g.icon);
  const loggedIn = !!sessionId;
  const trial = freeStart.trialDays > 0;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: g.title,
    description: g.summary || undefined,
    dateModified: g.updatedAt,
    url: absoluteUrl(`${HELP_PATH}/${g.slug}`),
    publisher: { "@type": "Organization", name: appName },
  };

  return (
    <div className="relative isolate min-h-dvh">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <GlassBackdrop />
      <PublicHeader />

      <main className="mx-auto max-w-5xl px-4 pt-8 pb-16 sm:px-6 lg:pt-12 lg:pb-24">
        <Link href={HELP_PATH} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> All guides
        </Link>

        <article className="glass-strong mt-4 rounded-3xl p-6 sm:p-10">
          <header>
            <span className="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm shadow-primary/20">
              <Icon className="size-5" aria-hidden />
            </span>
            <h1 className="mt-4 text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">{g.title}</h1>
            {g.summary && <p className="mt-3 text-base leading-relaxed text-muted-foreground">{g.summary}</p>}
            <p className="mt-3 text-xs text-muted-foreground">Updated {dateText(g.updatedAt)}</p>
          </header>
          {/* Sanitized on save and again on read (lib/guide-html.ts). */}
          <div className="guide-content mt-8" dangerouslySetInnerHTML={{ __html: g.contentHtml }} />
        </article>

        <div className="mt-6 flex flex-wrap gap-3">
          {next && (
            <Link href={`${HELP_PATH}/${next.slug}`} className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium ${ACTION_BUTTON_BG}`}>
              Next guide: {next.title} <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
          <Link href={HELP_PATH} className={SOFT_BUTTON}>
            <LayoutGrid className="size-4" aria-hidden /> All guides
          </Link>
        </div>

        <aside className="mt-8 flex flex-col gap-4 rounded-3xl bg-primary/5 p-6 ring-1 ring-primary/10 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">
            <span className="font-semibold">{loggedIn ? "Ready when you are." : "Try it yourself."}</span>{" "}
            <span className="text-muted-foreground">{loggedIn ? `Open ${appName} and follow along.` : trial ? `Start free for ${freeStart.trialDays} days, no card needed.` : "Start free, no card needed."}</span>
          </p>
          <Link
            href={loggedIn ? `/guides?topic=${g.slug}` : signupAllowed ? "/signup" : "/login"}
            className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium ${ACTION_BUTTON_BG}`}
          >
            {loggedIn ? `Open in ${appName}` : signupAllowed ? (trial ? "Start free trial" : "Get started free") : "Log in"} <ArrowRight className="size-4" aria-hidden />
          </Link>
        </aside>
      </main>

      <PublicFooter />
      <BackToTop />
    </div>
  );
}
