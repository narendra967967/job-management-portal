// Career advice: articles about the job search itself on the public site
// (/career-advice), separate from the How-to guides, which explain our screens
// (docs/website/career-advice-plan.md, approved December 19, 2026). Pure: shared
// by the admin editor, the public pages and the server.

export const ADVICE_PATH = "/career-advice";

/** Home shows its row of articles once there are this many (owner, December 19, 2026). */
export const HOME_ROW_FROM = 6;

export const ARTICLE_TOPICS = ["resume", "applying", "interviews", "offers"] as const;
export type ArticleTopic = (typeof ARTICLE_TOPICS)[number];
export const TOPIC_LABELS: Record<ArticleTopic, string> = {
  resume: "Resume",
  applying: "Applying",
  interviews: "Interviews",
  offers: "Offers",
};

/** The page the box at the end of an article leads to. */
export const ARTICLE_TARGETS = ["resume-checker", "job-tracker", "mock-interviews"] as const;
export type ArticleTarget = (typeof ARTICLE_TARGETS)[number];
export const TARGET_LABELS: Record<ArticleTarget, string> = {
  "resume-checker": "Resume checker",
  "job-tracker": "Job tracker",
  "mock-interviews": "Mock interviews",
};

export interface ArticleBox {
  href: string;
  title: string;
  text: string;
  button: string;
}

const BOXES: Record<ArticleTarget, ArticleBox> = {
  "resume-checker": {
    href: "/resume-ats-checker",
    title: "See what your resume is missing",
    text: "Compare it with a job you want. You'll get a score, the keywords you're missing and what to fix first.",
    button: "Check my resume",
  },
  "job-tracker": {
    href: "/job-tracker",
    title: "Let something else remember the dates",
    text: "Keep every application in one list, mark your message as sent, and get a reminder when it's time to follow up.",
    button: "See the job tracker",
  },
  "mock-interviews": {
    href: "/ai-mock-interviews",
    title: "Practice it before the real one",
    text: "Answer the questions out loud in a mock interview, then see which answers to work on.",
    button: "See mock interviews",
  },
};

/** The box for an article. A page that isn't open yet gives way to the job tracker. */
export function articleBox(target: ArticleTarget, open: { resumeChecker: boolean; mockInterviews: boolean }): ArticleBox {
  const closed = (target === "resume-checker" && !open.resumeChecker) || (target === "mock-interviews" && !open.mockInterviews);
  return BOXES[closed ? "job-tracker" : target];
}

export type ArticleStatus = "draft" | "published";

export interface Article {
  id: string;
  /** URL id: /career-advice/<slug>. */
  slug: string;
  title: string;
  summary: string;
  topic: ArticleTopic;
  target: ArticleTarget;
  status: ArticleStatus;
  /** For search results. Empty: the title and summary are used. */
  searchTitle: string;
  searchDescription: string;
  /** Sanitized HTML from the admin's editor. */
  contentHtml: string;
  /** ISO, when it first went live. Newest first on the site. */
  publishedAt: string | null;
  /** ISO, when its text last changed. */
  updatedAt: string;
}

/** Home's row: the newest article from each topic, then the newest of the rest (owner, December 19, 2026). */
export function homeArticles<T extends Pick<Article, "slug" | "topic">>(newestFirst: T[], count = 3): T[] {
  const firsts = newestFirst.filter((a, i) => newestFirst.findIndex((b) => b.topic === a.topic) === i);
  return [...firsts, ...newestFirst.filter((a) => !firsts.includes(a))].slice(0, count);
}

/** Two more to read: the same topic first, then the newest. */
export function readNext<T extends Pick<Article, "slug" | "topic">>(article: Pick<Article, "slug" | "topic">, newestFirst: T[], count = 2): T[] {
  const others = newestFirst.filter((a) => a.slug !== article.slug);
  return [...others.filter((a) => a.topic === article.topic), ...others.filter((a) => a.topic !== article.topic)].slice(0, count);
}

/** The browser and search title: with the brand when it fits what search results show. */
export function pageTitle(a: Pick<Article, "title" | "searchTitle">, appName: string): string {
  const title = a.searchTitle || a.title;
  const full = `${title} | ${appName}`;
  return full.length <= 65 ? full : title;
}
