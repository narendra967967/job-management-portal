import "server-only";

// How-to guides as an Excel file, to carry them from one environment to another
// (admin → How-to guides → Export / Import). One row per guide. A guide is known
// by its URL id: the same id updates that guide, a new id adds one, and guides
// the file doesn't have are left alone.

import { existsSync } from "node:fs";
import path from "node:path";
import { sanitizeGuideHtml } from "@/lib/guide-html";
import type { ExcelImportPreview, ExcelImportRow } from "@/lib/excel-import-model";
import { GUIDE_ICON_KEYS, type GuideTopic } from "@/lib/guides-model";
import { guideTopicSchema, type GuideTopicInput } from "@/lib/guides-schema";
import { readXlsx, writeXlsx, XlsxError } from "@/lib/xlsx";

const SHEET = "Guides";
const HEADS = ["URL id", "Title", "Summary", "Icon", "Status", "In progress", "Content"] as const;
/** Optional, so files exported before it existed still import (the guide keeps its setting). */
const PUBLIC_HEAD = "Public";
/** Under Excel's 32,767 a cell. Longer guides go on in "Content 2", "Content 3" and so on. */
const PART = 32_000;
const GUIDES_MAX = 200;

/** Text cut into pieces that each fit in one Excel cell. Career advice uses it too. */
export function cellParts(text: string): string[] {
  const out: string[] = [];
  const html = text.replace(/\r\n?/g, "\n");
  for (let at = 0; at < html.length || !out.length; ) {
    let end = Math.min(html.length, at + PART);
    // Never between the two halves of one character, such as an emoji.
    if (end < html.length && /[\uD800-\uDBFF]/.test(html[end - 1])) end--;
    out.push(html.slice(at, end));
    at = end || html.length;
  }
  return out;
}

/** In menu order, so the rows' order is the order users see. */
export function guidesToXlsx(guides: GuideTopic[]): Buffer {
  const parts = guides.map((g) => cellParts(g.contentHtml));
  const most = Math.max(1, ...parts.map((p) => p.length));
  return writeXlsx(
    SHEET,
    [
      [...HEADS.slice(0, 6), PUBLIC_HEAD, "Content", ...Array.from({ length: most - 1 }, (_, i) => `Content ${i + 2}`)],
      ...guides.map((g, i) => [g.slug, g.title, g.summary, g.icon, g.status === "active" ? "Active" : "Inactive", g.inProgress ? "Yes" : "No", g.isPublic ? "Yes" : "No", ...parts[i], ...Array<string>(most - parts[i].length).fill("")]),
    ],
    [24, 34, 50, 14, 10, 12, 10, ...Array<number>(most).fill(80)],
  );
}

type Parsed = { row: number; input: GuideTopicInput | null; slug: string; title: string; problem: string };

function parse(file: Buffer): Parsed[] {
  const [head, ...rows] = readXlsx(file, SHEET);
  if (!head) throw new XlsxError("That file is empty.");
  const at = (name: string) => head.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
  const missing = HEADS.filter((h) => at(h) < 0);
  if (missing.length) throw new XlsxError(`This isn't a guides export: ${missing.length === 1 ? "the column" : "the columns"} ${missing.map((m) => `"${m}"`).join(", ")} ${missing.length === 1 ? "is" : "are"} missing.`);
  if (!rows.length) throw new XlsxError("There are no guides in that file.");
  if (rows.length > GUIDES_MAX) throw new XlsxError(`That's more than ${GUIDES_MAX} guides.`);
  const content = [at("Content"), ...Array.from({ length: 40 }, (_, i) => at(`Content ${i + 2}`)).filter((i) => i >= 0)];
  const seen = new Set<string>();
  return rows.map((r, i) => {
    const get = (name: string) => (r[at(name)] ?? "").trim();
    const slug = get("URL id").toLowerCase();
    const status = get("Status").toLowerCase();
    const progress = get("In progress").toLowerCase();
    const pub = at(PUBLIC_HEAD) >= 0 ? get(PUBLIC_HEAD).toLowerCase() : null;
    let problem = "";
    if (!["active", "inactive"].includes(status)) problem = `Status must be Active or Inactive, not "${get("Status")}".`;
    else if (!["yes", "no", "true", "false", ""].includes(progress)) problem = `In progress must be Yes or No, not "${get("In progress")}".`;
    else if (pub !== null && !["yes", "no", "true", "false", ""].includes(pub)) problem = `Public must be Yes or No, not "${get(PUBLIC_HEAD)}".`;
    else if (!(GUIDE_ICON_KEYS as readonly string[]).includes(get("Icon").toLowerCase())) problem = `"${get("Icon")}" isn't an icon the app has.`;
    else if (seen.has(slug)) problem = "This URL id is in the file twice.";
    seen.add(slug);
    const p = guideTopicSchema.safeParse({
      slug,
      title: get("Title"),
      summary: get("Summary"),
      icon: get("Icon").toLowerCase(),
      status,
      inProgress: progress === "yes" || progress === "true",
      ...(pub === null ? {} : { isPublic: pub === "yes" || pub === "true" }),
      contentHtml: content.map((c) => r[c] ?? "").join(""),
    });
    if (!problem && !p.success) problem = p.error.issues[0]?.message ?? "This row can't be read.";
    if (!problem && p.success && !p.data.contentHtml.trim()) problem = "The content is empty.";
    return { row: i + 2, slug, title: get("Title"), problem, input: p.success && !problem ? { ...p.data, contentHtml: sanitizeGuideHtml(p.data.contentHtml) } : null };
  });
}

/** Pictures a guide shows from this site that this server doesn't have. */
export function missingImages(html: string): string[] {
  const found = [...html.matchAll(/(?:src|poster)="(\/[^"]+)"/g)].map((m) => m[1].split(/[?#]/)[0]);
  const root = path.join(process.cwd(), "public");
  return [...new Set(found)].filter((p) => {
    if (p.startsWith("/api/")) return false;
    let file: string;
    try {
      file = path.join(root, decodeURIComponent(p));
    } catch {
      return true;
    }
    return !file.startsWith(root + path.sep) || !existsSync(file);
  });
}

const FIELDS: [keyof GuideTopicInput, string][] = [
  ["title", "title"],
  ["summary", "summary"],
  ["icon", "icon"],
  ["contentHtml", "content"],
  ["inProgress", "in progress badge"],
  ["isPublic", "public site setting"],
];

/** What importing this file would do here, without doing it. */
export function planImport(file: Buffer, existing: GuideTopic[]): { preview: ExcelImportPreview; changes: { input: GuideTopicInput; id: string | null }[]; order: string[] } {
  const parsed = parse(file);
  const bySlug = new Map(existing.map((g) => [g.slug, g]));
  const same = (a: unknown, b: unknown) => (typeof a === "string" && typeof b === "string" ? a.replace(/\r\n?/g, "\n").trim() === b.replace(/\r\n?/g, "\n").trim() : a === b);
  const changes: { input: GuideTopicInput; id: string | null }[] = [];

  const rows = parsed.map((p): ExcelImportRow => {
    const base = { row: p.row, id: p.slug, title: p.title || p.slug || "(no title)" };
    if (!p.input) return { ...base, kind: "problem", notes: [p.problem] };
    const now = bySlug.get(p.slug);
    const notes: string[] = [];
    const lost = missingImages(p.input.contentHtml);
    const warning = lost.length ? `This server doesn't have ${lost.length === 1 ? "its picture" : `${lost.length} of its pictures`}: ${lost.slice(0, 3).join(", ")}${lost.length > 3 ? "…" : ""}. Deploy the latest version first.` : undefined;
    if (!now) {
      changes.push({ input: p.input, id: null });
      return { ...base, kind: "new", notes: [p.input.status === "active" ? "Users will see it right away" : "Added as inactive"], warning };
    }
    // A field the file doesn't have (an older export without Public) isn't a change.
    const changed = FIELDS.filter(([k]) => p.input![k] !== undefined && !same(p.input![k], now[k])).map(([, label]) => label);
    if (changed.length) notes.push(`New ${changed.join(", ")}`);
    if (p.input.status !== now.status) notes.push(p.input.status === "active" ? "Becomes active: users will see it" : "Becomes inactive: hidden from users");
    if (!notes.length) return { ...base, kind: "same", notes: [], warning };
    changes.push({ input: p.input, id: now.id });
    return { ...base, kind: "changed", notes, warning };
  });

  // A file with every guide sets the whole menu's order. A file with only some
  // leaves the order alone and adds new ones at the end.
  const slugs = parsed.map((p) => p.slug);
  const current = existing.map((g) => g.slug);
  const whole = current.every((s) => slugs.includes(s));
  const order = whole ? slugs : [...current, ...slugs.filter((s) => !current.includes(s))];
  const kept = order.filter((s) => current.includes(s));
  return {
    preview: {
      rows,
      notInFile: existing.filter((g) => !slugs.includes(g.slug)).map((g) => g.title),
      orderChanges: kept.some((s, i) => s !== current[i]),
      ready: rows.every((r) => r.kind !== "problem"),
    },
    changes,
    order,
  };
}
