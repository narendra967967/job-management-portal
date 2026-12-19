import "server-only";

// What a public page shows when its link is shared (WhatsApp, LinkedIn, X…):
// its title, description and a picture with its headline. A page that sets its
// own openGraph loses everything the layout set, picture included, so every
// public page goes through share(). The picture is app/share-image.

import type { Metadata } from "next";
import { ADVICE_PATH } from "@/lib/career-advice/model";
import { publishedArticle } from "@/lib/career-advice/data";
import { publicAtsCheckOpen } from "@/lib/ats-reports/public";
import { LEGAL_PAGES } from "@/lib/legal-dates";
import { publicAiInterviewsOpen } from "@/lib/mock-interviews/config";
import { HELP_PATH, publicGuide } from "@/lib/public-guides";

export const SHARE_IMAGE = { width: 1200, height: 630 };

export function share({
  appName,
  path,
  title,
  description,
  article,
}: {
  appName: string;
  path: string;
  title: string;
  description?: string;
  /** For guides and articles. */
  article?: { publishedTime?: string; modifiedTime?: string };
}): Pick<Metadata, "openGraph" | "twitter"> {
  const image = { url: `/share-image${path === "/" ? "/home" : path}`, ...SHARE_IMAGE, alt: title };
  return {
    openGraph: { ...(article ? { type: "article" as const, ...article } : { type: "website" as const }), url: path, title, description, siteName: appName, locale: "en_IN", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

/** The headline on each page's picture: the page's own, so keep them in step. */
const HEADLINES: Record<string, string> = {
  "/": "Stop losing track of your job search",
  "/job-tracker": "Know where every application stands",
  "/resume-ats-checker": "Will your resume get past the software?",
  "/ai-mock-interviews": "Make your mistakes here, not in the real interview",
  "/expert-interviews": "Practice with someone who's done the job",
  "/pricing": "Start free. Pay when it's working for you.",
  "/about": "A calmer way to look for work",
  [HELP_PATH]: "Step-by-step help",
  [ADVICE_PATH]: "Straight answers for your job search",
  "/signup": "Start your free trial",
  "/login": "Log in",
  "/site-map": "Site map",
  ...Object.fromEntries(Object.entries(LEGAL_PAGES).map(([path, p]) => [path, p.title])),
};

/**
 * The headline for a page's picture, or null when there's no such page, it isn't
 * open, or the guide or article isn't public. Always looked up here, never taken
 * from the address, so nobody can make a picture that says what they like.
 */
export async function shareHeadline(path: string): Promise<string | null> {
  const [, section, slug, more] = path.split("/");
  if (more) return null;
  if (slug && `/${section}` === ADVICE_PATH) return (await publishedArticle(slug))?.title ?? null;
  if (slug && `/${section}` === HELP_PATH) return (await publicGuide(slug))?.title ?? null;
  if (path === "/ai-mock-interviews" && !(await publicAiInterviewsOpen())) return null;
  if (path === "/resume-ats-checker" && !(await publicAtsCheckOpen())) return null;
  return Object.hasOwn(HEADLINES, path) ? HEADLINES[path] : null;
}
