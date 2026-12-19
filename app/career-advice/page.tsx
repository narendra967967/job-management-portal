// Career advice: articles about the job search itself (docs/website/
// career-advice-plan.md). Written in admin Masters → Career advice. With nothing
// published there's no page, and every link to it disappears.

import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-chrome";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { BackToTop } from "@/components/marketing/back-to-top";
import { Phrases } from "@/components/marketing/phrases";
import { AdviceIndex } from "@/components/marketing/advice-index";
import { ADVICE_PATH } from "@/lib/career-advice/model";
import { publishedArticles } from "@/lib/career-advice/data";
import { getAppName } from "@/lib/branding";
import { absoluteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

const DESCRIPTION = "Short, practical articles on resumes, job applications and interviews, with examples and messages you can copy.";

export async function generateMetadata(): Promise<Metadata> {
  const [appName, articles] = await Promise.all([getAppName(), publishedArticles()]);
  if (!articles.length) return { title: "Page not found", robots: { index: false } };
  const title = `Career Advice: Resumes, Applications, Interviews | ${appName}`;
  return {
    title: { absolute: title },
    description: DESCRIPTION,
    alternates: { canonical: ADVICE_PATH },
    openGraph: { type: "website", url: ADVICE_PATH, title, description: DESCRIPTION, siteName: appName },
    twitter: { card: "summary_large_image", title, description: DESCRIPTION },
  };
}

export default async function CareerAdvicePage() {
  const articles = await publishedArticles();
  if (!articles.length) notFound();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Career advice",
    url: absoluteUrl(ADVICE_PATH),
    hasPart: articles.map((a) => ({ "@type": "Article", headline: a.title, url: absoluteUrl(`${ADVICE_PATH}/${a.slug}`) })),
  };

  return (
    <div className="relative isolate min-h-dvh">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <GlassBackdrop />
      <PublicHeader />
      <main className="mx-auto max-w-6xl px-4 pt-12 pb-16 sm:px-6 lg:pt-20 lg:pb-24">
        <div className="mx-auto max-w-2xl text-center">
          <span className="glass-subtle inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-primary">Career advice</span>
          <h1 className="mt-4 text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl">
            <Phrases text="Straight answers | for your job search" />
          </h1>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
            Short articles on resumes, applications and interviews, with examples you can copy. No account needed.
          </p>
        </div>
        <AdviceIndex articles={articles.map((a) => ({ slug: a.slug, title: a.title, summary: a.summary, topic: a.topic }))} />
      </main>
      <PublicFooter />
      <BackToTop />
    </div>
  );
}
