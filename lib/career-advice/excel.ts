import "server-only";

// Career advice articles as an Excel file, to carry them from one site to
// another (admin → Career advice → Export / Import), the way How-to guides
// travel. An article is known by its URL id: the same id updates it, a new id
// adds one, and articles the file doesn't have are left alone.

import { sanitizeGuideHtml } from "@/lib/guide-html";
import { cellParts, missingImages } from "@/lib/guides-excel";
import type { ExcelImportPreview, ExcelImportRow } from "@/lib/excel-import-model";
import { ARTICLE_TARGETS, ARTICLE_TOPICS, TARGET_LABELS, TOPIC_LABELS, type Article } from "@/lib/career-advice/model";
import { articleSchema, type ArticleInput } from "@/lib/career-advice/schema";
import { readXlsx, writeXlsx, XlsxError } from "@/lib/xlsx";

const SHEET = "Articles";
const HEADS = ["URL id", "Title", "Summary", "Topic", "Button leads to", "Status", "Search title", "Search description", "First published", "Content"] as const;
const WIDTHS = [28, 44, 50, 14, 18, 12, 40, 50, 24];
const ARTICLES_MAX = 300;

export function articlesToXlsx(articles: Article[]): Buffer {
  const parts = articles.map((a) => cellParts(a.contentHtml));
  const most = Math.max(1, ...parts.map((p) => p.length));
  return writeXlsx(
    SHEET,
    [
      [...HEADS, ...Array.from({ length: most - 1 }, (_, i) => `Content ${i + 2}`)],
      ...articles.map((a, i) => [
        a.slug,
        a.title,
        a.summary,
        TOPIC_LABELS[a.topic],
        TARGET_LABELS[a.target],
        a.status === "published" ? "Published" : "Draft",
        a.searchTitle,
        a.searchDescription,
        a.publishedAt ?? "",
        ...parts[i],
        ...Array<string>(most - parts[i].length).fill(""),
      ]),
    ],
    [...WIDTHS, ...Array<number>(most).fill(80)],
  );
}

type Change = { input: ArticleInput; id: string | null; publishedAt: Date | null };
type Parsed = { row: number; slug: string; title: string; problem: string; input: ArticleInput | null; publishedAt: Date | null };

const byLabel = <K extends string>(keys: readonly K[], labels: Record<K, string>, said: string) => keys.find((k) => labels[k].toLowerCase() === said.trim().toLowerCase());

function parse(file: Buffer): Parsed[] {
  const [head, ...rows] = readXlsx(file, SHEET);
  if (!head) throw new XlsxError("That file is empty.");
  const at = (name: string) => head.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
  const missing = HEADS.filter((h) => at(h) < 0);
  if (missing.length) throw new XlsxError(`This isn't a career advice export: ${missing.length === 1 ? "the column" : "the columns"} ${missing.map((m) => `"${m}"`).join(", ")} ${missing.length === 1 ? "is" : "are"} missing.`);
  if (!rows.length) throw new XlsxError("There are no articles in that file.");
  if (rows.length > ARTICLES_MAX) throw new XlsxError(`That's more than ${ARTICLES_MAX} articles.`);
  const content = [at("Content"), ...Array.from({ length: 40 }, (_, i) => at(`Content ${i + 2}`)).filter((i) => i >= 0)];
  const seen = new Set<string>();
  return rows.map((r, i) => {
    const get = (name: (typeof HEADS)[number]) => (r[at(name)] ?? "").trim();
    const slug = get("URL id").toLowerCase();
    const topic = byLabel(ARTICLE_TOPICS, TOPIC_LABELS, get("Topic"));
    const target = byLabel(ARTICLE_TARGETS, TARGET_LABELS, get("Button leads to"));
    const status = get("Status").toLowerCase();
    const first = get("First published");
    const publishedAt = first ? new Date(first) : null;
    let problem = "";
    if (seen.has(slug)) problem = "This URL id is in the file twice.";
    else if (!topic) problem = `Topic must be ${Object.values(TOPIC_LABELS).join(", ")}, not "${get("Topic")}".`;
    else if (!target) problem = `Button leads to must be ${Object.values(TARGET_LABELS).join(", ")}, not "${get("Button leads to")}".`;
    else if (!["draft", "published"].includes(status)) problem = `Status must be Draft or Published, not "${get("Status")}".`;
    else if (publishedAt && Number.isNaN(publishedAt.getTime())) problem = `First published isn't a date: "${first}".`;
    seen.add(slug);
    const p = articleSchema.safeParse({
      slug,
      title: get("Title"),
      summary: get("Summary"),
      topic,
      target,
      status,
      searchTitle: get("Search title"),
      searchDescription: get("Search description"),
      contentHtml: sanitizeGuideHtml(content.map((c) => r[c] ?? "").join("")),
    });
    if (!problem && !p.success) problem = p.error.issues[0]?.message ?? "This row can't be read.";
    return { row: i + 2, slug, title: get("Title"), problem, input: p.success && !problem ? p.data : null, publishedAt };
  });
}

const FIELDS: [keyof ArticleInput, string][] = [
  ["title", "title"],
  ["summary", "summary"],
  ["topic", "topic"],
  ["target", "button"],
  ["searchTitle", "search title"],
  ["searchDescription", "search description"],
  ["contentHtml", "content"],
];

/** What importing this file would do here, without doing it. */
export function planArticlesImport(file: Buffer, existing: Article[]): { preview: ExcelImportPreview; changes: Change[] } {
  const parsed = parse(file);
  const bySlug = new Map(existing.map((a) => [a.slug, a]));
  const flat = (s: string) => s.replace(/\r\n?/g, "\n").trim();
  const changes: Change[] = [];
  const rows = parsed.map((p): ExcelImportRow => {
    const base = { row: p.row, id: p.slug, title: p.title || p.slug || "(no title)" };
    if (!p.input) return { ...base, kind: "problem", notes: [p.problem] };
    const input = p.input;
    const now = bySlug.get(p.slug);
    const lost = missingImages(input.contentHtml);
    const warning = lost.length ? `This server doesn't have ${lost.length === 1 ? "its picture" : `${lost.length} of its pictures`}: ${lost.slice(0, 3).join(", ")}${lost.length > 3 ? "…" : ""}. Deploy the latest version first.` : undefined;
    if (!now) {
      changes.push({ input, id: null, publishedAt: p.publishedAt });
      return { ...base, kind: "new", notes: [input.status === "published" ? "Goes on the public site right away" : "Added as a draft"], warning };
    }
    const changed = FIELDS.filter(([k]) => flat(input[k]) !== flat(now[k])).map(([, label]) => label);
    const notes = changed.length ? [`New ${changed.join(", ")}`] : [];
    if (input.status !== now.status) notes.push(input.status === "published" ? "Goes on the public site" : "Comes off the public site");
    if (!notes.length) return { ...base, kind: "same", notes: [], warning };
    changes.push({ input, id: now.id, publishedAt: p.publishedAt });
    return { ...base, kind: "changed", notes, warning };
  });
  const slugs = new Set(parsed.map((p) => p.slug));
  return {
    preview: { rows, notInFile: existing.filter((a) => !slugs.has(a.slug)).map((a) => a.title), orderChanges: false, ready: rows.every((r) => r.kind !== "problem") },
    changes,
  };
}
