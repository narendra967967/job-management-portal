// One Career advice article. The text comes from admin (sanitized HTML); the
// page adds the byline, the box with one button, and two more to read. A draft
// is a 404.

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-chrome";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { BackToTop } from "@/components/marketing/back-to-top";
import { AdviceCards, TopicTag } from "@/components/marketing/advice-cards";
import { ACTION_BUTTON_BG } from "@/components/ui/button";
import { ADVICE_PATH, articleBox, pageTitle, readNext } from "@/lib/career-advice/model";
import { publishedArticle, publishedArticles } from "@/lib/career-advice/data";
import { publicAiInterviewsOpen } from "@/lib/mock-interviews/config";
import { publicAtsCheckOpen } from "@/lib/ats-reports/public";
import { getAppName } from "@/lib/branding";
import { absoluteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const [appName, a] = await Promise.all([getAppName(), publishedArticle(slug)]);
  if (!a) return { title: "Page not found", robots: { index: false } };
  const title = pageTitle(a, appName);
  const description = a.searchDescription || a.summary;
  const path = `${ADVICE_PATH}/${a.slug}`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    openGraph: { type: "article", url: path, title, description, siteName: appName, publishedTime: a.publishedAt ?? undefined, modifiedTime: a.updatedAt },
    twitter: { card: "summary_large_image", title, description },
  };
}

const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

export default async function CareerArticlePage({ params }: Params) {
  const { slug } = await params;
  const [a, all, appName, ai, ats] = await Promise.all([
    publishedArticle(slug),
    publishedArticles(),
    getAppName(),
    publicAiInterviewsOpen(),
    publicAtsCheckOpen().catch(() => false),
  ]);
  if (!a) notFound();
  const box = articleBox(a.target, { resumeChecker: ats, mockInterviews: ai });
  const next = readNext(a, all);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: a.title,
    description: a.searchDescription || a.summary,
    datePublished: a.publishedAt ?? undefined,
    dateModified: a.updatedAt,
    url: absoluteUrl(`${ADVICE_PATH}/${a.slug}`),
    author: { "@type": "Organization", name: `The ${appName} team`, url: absoluteUrl("/about") },
    publisher: { "@type": "Organization", name: appName },
  };

  return (
    <div className="relative isolate min-h-dvh">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <GlassBackdrop />
      <PublicHeader />
      <main className="mx-auto max-w-5xl px-4 pt-8 pb-16 sm:px-6 lg:pt-12 lg:pb-24">
        <Link href={ADVICE_PATH} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> All articles
        </Link>

        <article className="glass-strong mt-4 rounded-3xl p-6 sm:p-10">
          {/* Long reading, so the text column stays narrower than the panel. */}
          <div className="mx-auto max-w-3xl">
            <header>
              <TopicTag topic={a.topic} />
              <h1 className="mt-4 text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">{a.title}</h1>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">{a.summary}</p>
              <p className="mt-4 text-xs text-muted-foreground">
                By the {appName} team · Updated {dateText(a.updatedAt)}
              </p>
            </header>
            {/* Sanitized on save and again on read (lib/guide-html.ts). */}
            <div className="guide-content mt-8" dangerouslySetInnerHTML={{ __html: a.contentHtml }} />

            <aside className="mt-10 rounded-3xl bg-primary/5 p-6 ring-1 ring-primary/10 sm:p-8">
              <h2 className="text-xl font-semibold tracking-tight text-balance">{box.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{box.text}</p>
              <Link href={box.href} className={`mt-5 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium ${ACTION_BUTTON_BG}`}>
                {box.button} <ArrowRight className="size-4" aria-hidden />
              </Link>
            </aside>
          </div>
        </article>

        {next.length > 0 && (
          <section className="mt-12">
            <h2 className="text-2xl font-semibold tracking-tight">Read next</h2>
            <AdviceCards articles={next} heading="h3" className="mt-5 lg:grid-cols-2" />
          </section>
        )}
      </main>
      <PublicFooter />
      <BackToTop />
    </div>
  );
}
