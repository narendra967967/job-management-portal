import "server-only";

// Zod schema for saving a Career advice article from the admin panel or Excel.
// The HTML is size-capped here and sanitized separately (lib/guide-html.ts).

import { z } from "zod";
import { GUIDE_HTML_MAX } from "@/lib/guides-schema";
import { ARTICLE_TARGETS, ARTICLE_TOPICS } from "@/lib/career-advice/model";

export const articleSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(2, "URL id is required.")
      .max(60)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "URL id: lowercase letters, numbers and single hyphens."),
    title: z.string().trim().min(1, "Title is required.").max(120, "Title is too long."),
    summary: z.string().trim().max(240, "Summary is too long."),
    topic: z.enum(ARTICLE_TOPICS, { message: "Pick a topic." }),
    target: z.enum(ARTICLE_TARGETS, { message: "Pick where the button leads." }),
    status: z.enum(["draft", "published"]),
    searchTitle: z.string().trim().max(70, "Search title is too long."),
    searchDescription: z.string().trim().max(170, "Search description is too long."),
    contentHtml: z.string().max(GUIDE_HTML_MAX, "The content is too large."),
  })
  .superRefine((v, ctx) => {
    const problem = v.status === "published" ? notReady(v) : null;
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  });

export type ArticleInput = z.infer<typeof articleSchema>;

/** Why an article can't go live yet, or null when it can. */
export function notReady(a: { summary: string; contentHtml: string }): string | null {
  if (!a.contentHtml.replace(/<[^>]+>/g, "").trim()) return "Write the article before publishing it.";
  if (!a.summary.trim()) return "Add a summary before publishing. It's the line under the title.";
  return null;
}
