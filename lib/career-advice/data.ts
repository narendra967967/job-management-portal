import "server-only";

// Reads for Career advice: every article for admin, published ones (newest
// first) for the public site. A draft never leaves the server.

import { cache } from "react";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { careerArticles } from "@/db/schema";
import { sanitizeGuideHtml } from "@/lib/guide-html";
import type { Article } from "@/lib/career-advice/model";

type Row = typeof careerArticles.$inferSelect;

function toArticle(r: Row): Article {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    summary: r.summary,
    topic: r.topic,
    target: r.target,
    status: r.status,
    searchTitle: r.searchTitle,
    searchDescription: r.searchDescription,
    // Sanitized again on the way out, as the guides are.
    contentHtml: sanitizeGuideHtml(r.contentHtml),
    publishedAt: r.publishedAt?.toISOString() ?? null,
    updatedAt: r.updatedAt.toISOString(),
  };
}

/** Every article (admin): drafts first, then the newest. */
export async function loadAllArticles(): Promise<Article[]> {
  const rows = await db.select().from(careerArticles).orderBy(desc(careerArticles.publishedAt), desc(careerArticles.createdAt));
  return rows.map(toArticle);
}

export async function loadArticle(id: string): Promise<Article | null> {
  const [row] = await db.select().from(careerArticles).where(eq(careerArticles.id, id));
  return row ? toArticle(row) : null;
}

/** For lists and links on the public site: no article text. */
export type ArticleCard = Pick<Article, "slug" | "title" | "summary" | "topic" | "updatedAt">;

/** Published articles, newest first. Empty when the database can't be reached. */
export const publishedArticles = cache(async (): Promise<ArticleCard[]> => {
  try {
    const rows = await db
      .select({ slug: careerArticles.slug, title: careerArticles.title, summary: careerArticles.summary, topic: careerArticles.topic, updatedAt: careerArticles.updatedAt })
      .from(careerArticles)
      .where(eq(careerArticles.status, "published"))
      .orderBy(desc(careerArticles.publishedAt), desc(careerArticles.createdAt));
    return rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() }));
  } catch {
    return [];
  }
});

/** One published article, or null. */
export const publishedArticle = cache(async (slug: string): Promise<Article | null> => {
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return null;
  const [row] = await db
    .select()
    .from(careerArticles)
    .where(and(eq(careerArticles.slug, slug), eq(careerArticles.status, "published")));
  return row ? toArticle(row) : null;
});
