import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site-url";
import { isRegistrationOpen } from "@/lib/plans";
import { publicAiInterviewsOpen } from "@/lib/mock-interviews/config";
import { publicAtsCheckOpen } from "@/lib/ats-reports/public";
import { publicGuides } from "@/lib/public-guides";
import { ADVICE_PATH } from "@/lib/career-advice/model";
import { publishedArticles } from "@/lib/career-advice/data";
import { LEGAL_PAGES } from "@/lib/legal-dates";

export const dynamic = "force-dynamic";

// Public, indexable pages only. Sign-up is listed while registration is open,
// AI mock interviews while admin has them switched to Open.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [signup, aiInterviews, ats, guides, articles] = await Promise.all([isRegistrationOpen().catch(() => false), publicAiInterviewsOpen(), publicAtsCheckOpen().catch(() => false), publicGuides(), publishedArticles()]);
  const now = new Date();
  return [
    { url: absoluteUrl("/"), lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: absoluteUrl("/job-tracker"), lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    ...(ats ? [{ url: absoluteUrl("/resume-ats-checker"), lastModified: now, changeFrequency: "weekly" as const, priority: 0.9 }] : []),
    { url: absoluteUrl("/about"), lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: absoluteUrl("/help"), lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    ...guides.map((g) => ({ url: absoluteUrl(`/help/${g.slug}`), lastModified: new Date(g.updatedAt), changeFrequency: "monthly" as const, priority: 0.5 })),
    // Career advice, once an article is published.
    ...(articles.length ? [{ url: absoluteUrl(ADVICE_PATH), lastModified: new Date(Math.max(...articles.map((a) => Date.parse(a.updatedAt)))), changeFrequency: "weekly" as const, priority: 0.7 }] : []),
    ...articles.map((a) => ({ url: absoluteUrl(`${ADVICE_PATH}/${a.slug}`), lastModified: new Date(a.updatedAt), changeFrequency: "monthly" as const, priority: 0.6 })),
    { url: absoluteUrl("/expert-interviews"), lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: absoluteUrl("/pricing"), lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    ...(aiInterviews ? [{ url: absoluteUrl("/ai-mock-interviews"), lastModified: now, changeFrequency: "weekly" as const, priority: 0.8 }] : []),
    ...(signup ? [{ url: absoluteUrl("/signup"), lastModified: now, changeFrequency: "monthly" as const, priority: 0.8 }] : []),
    { url: absoluteUrl("/login"), lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: absoluteUrl("/site-map"), lastModified: now, changeFrequency: "monthly", priority: 0.3 },
    // Policies carry the date their text last changed (lib/legal-dates.ts).
    ...(Object.keys(LEGAL_PAGES) as (keyof typeof LEGAL_PAGES)[]).map((path) => ({
      url: absoluteUrl(path),
      lastModified: new Date(LEGAL_PAGES[path].updated),
      changeFrequency: "monthly" as const,
      priority: 0.3,
    })),
  ];
}
