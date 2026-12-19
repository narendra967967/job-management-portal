// A plain list of every public page, for people (and search engines). Pages that
// are closed (resume checker, AI mock interviews) drop out on their own, and every
// public guide is listed under Guides. Approved December 18, 2026
// (docs/website/legal-pages-copy.md). sitemap.xml is the machine version.

import Link from "next/link";
import type { Metadata } from "next";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-chrome";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { BackToTop } from "@/components/marketing/back-to-top";
import { getAppName } from "@/lib/branding";
import { share } from "@/lib/share";
import { isRegistrationOpen } from "@/lib/plans";
import { publicAiInterviewsOpen } from "@/lib/mock-interviews/config";
import { publicAtsCheckOpen } from "@/lib/ats-reports/public";
import { publicGuides } from "@/lib/public-guides";
import { ADVICE_PATH } from "@/lib/career-advice/model";
import { publishedArticles } from "@/lib/career-advice/data";
import { LEGAL_PAGES } from "@/lib/legal-dates";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const appName = await getAppName();
  const title = "Site map";
  const description = `Every public page on ${appName}: the job tracker, resume checker, practice interviews, pricing, guides, about and our policies.`;
  return { title, description, alternates: { canonical: "/site-map" }, ...share({ appName, path: "/site-map", title: `${title} | ${appName}`, description }) };
}

type Item = { href: string; label: string; children?: Item[] };

export default async function SiteMapPage() {
  const [appName, signup, ai, ats, guides, articles] = await Promise.all([getAppName(), isRegistrationOpen().catch(() => false), publicAiInterviewsOpen(), publicAtsCheckOpen().catch(() => false), publicGuides(), publishedArticles()]);

  const groups: { title: string; items: Item[] }[] = [
    {
      title: appName,
      items: [
        { href: "/", label: "Home" },
        { href: "/job-tracker", label: "Job tracker" },
        ...(ats ? [{ href: "/resume-ats-checker", label: "Resume ATS checker" }] : []),
        ...(ai ? [{ href: "/ai-mock-interviews", label: "AI mock interviews" }] : []),
        { href: "/expert-interviews", label: "Expert interviews" },
        { href: "/pricing", label: "Pricing" },
      ],
    },
    {
      title: "Help",
      items: [
        { href: "/help", label: "Guides", children: guides.map((g) => ({ href: `/help/${g.slug}`, label: g.title })) },
        { href: "/about", label: "About" },
        { href: "/about#contact", label: "Contact" },
      ],
    },
    ...(articles.length
      ? [{ title: "Career advice", items: [{ href: ADVICE_PATH, label: "All articles" }, ...articles.map((a) => ({ href: `${ADVICE_PATH}/${a.slug}`, label: a.title }))] }]
      : []),
    {
      title: "Account",
      items: [...(signup ? [{ href: "/signup", label: "Start free trial" }] : []), { href: "/login", label: "Log in" }],
    },
    {
      title: "Policies",
      items: (Object.keys(LEGAL_PAGES) as (keyof typeof LEGAL_PAGES)[]).map((href) => ({ href, label: LEGAL_PAGES[href].title })),
    },
  ];

  const link = "inline-flex min-h-11 items-center text-sm font-medium text-foreground transition-colors hover:text-primary";

  return (
    <div className="relative isolate min-h-dvh">
      <GlassBackdrop />
      <PublicHeader />
      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:py-16">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Site map</h1>
        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          {groups.map((g) => (
            <section key={g.title} className="glass rounded-3xl p-6">
              <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g.title}</h2>
              <ul className="mt-2">
                {g.items.map((i) => (
                  <li key={i.href}>
                    <Link href={i.href} className={link}>
                      {i.label}
                    </Link>
                    {i.children && i.children.length > 0 && (
                      <ul className="mb-1 ml-3 border-l border-white/80 pl-3">
                        {i.children.map((c) => (
                          <li key={c.href}>
                            <Link href={c.href} className="inline-flex min-h-11 items-center text-sm text-muted-foreground transition-colors hover:text-primary">
                              {c.label}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
      <PublicFooter />
      <BackToTop />
    </div>
  );
}
