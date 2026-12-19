"use client";

// Career advice articles (admin), drafts on top, then newest first as on the
// site. Stat boxes and the topic dropdown filter; keywords match the title,
// summary, link and text; ticking rows exports, publishes, unpublishes or
// deletes them together.

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, ExternalLink, EyeOff, Globe, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { Badge } from "@/components/admin/ui/badge";
import { Input } from "@/components/admin/ui/input";
import { ConfirmDialog } from "@/components/admin/ui/confirm-dialog";
import { toast } from "@/components/admin/ui/toast";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/admin/ui/dropdown-menu";
import {
  BulkBar,
  RowActions,
  RowCheckbox,
  SelectAllCheckbox,
  StatBox,
  TableBox,
  TablePagination,
  tableSelectCls,
  usePagination,
  useRowSelection,
} from "@/components/admin/ui/data-table";
import { ExcelImportDialog, saveFile } from "@/components/admin/ui/excel-import";
import { deleteArticlesAction, exportArticlesAction, importArticlesAction, previewArticlesImportAction, setArticlesStatusAction } from "@/actions/admin-career-advice";
import { ADVICE_PATH, ARTICLE_TOPICS, TARGET_LABELS, TOPIC_LABELS, type Article, type ArticleStatus, type ArticleTopic } from "@/lib/career-advice/model";
import { useMounted } from "@/lib/use-mounted";
import { cn, formatDateTime } from "@/lib/utils";

const EDIT = "/jmp-admin/career-advice";
const textOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const named = (list: Article[]) => (list.length === 1 ? `“${list[0].title}”` : `${list.length} articles`);

export function ArticlesAdminClient({ articles }: { articles: Article[] }) {
  const router = useRouter();
  const mounted = useMounted();
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [query, setQuery] = useState("");
  const [fStatus, setFStatus] = useState<"all" | ArticleStatus>("all");
  const [fTopic, setFTopic] = useState<"all" | ArticleTopic>("all");
  const [ask, setAsk] = useState<{ what: "publish" | "delete"; list: Article[] } | null>(null);

  const rows = useMemo(
    () =>
      articles.map((a) => {
        const text = textOf(a.contentHtml);
        return { a, words: text ? text.split(" ").length : 0, haystack: `${a.title} ${a.summary} ${a.slug} ${text}`.toLowerCase() };
      }),
    [articles],
  );
  const filtered = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter(({ a, haystack }) => (fStatus === "all" || a.status === fStatus) && (fTopic === "all" || a.topic === fTopic) && words.every((w) => haystack.includes(w)));
  }, [rows, query, fStatus, fTopic]);

  const selection = useRowSelection(filtered.map((r) => r.a.id));
  const paging = usePagination(filtered, `${query}|${fStatus}|${fTopic}`);
  const chosen = filtered.filter((r) => selection.isSelected(r.a.id)).map((r) => r.a);
  const live = articles.filter((a) => a.status === "published").length;

  async function run(fn: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(true);
    const res = await fn().catch(() => ({ ok: false, error: "Check your connection and try again." }));
    setBusy(false);
    if (!res.ok) return toast.error(res.error ?? "Something went wrong.");
    toast.success(done);
    selection.clear();
    router.refresh();
  }

  function setStatus(list: Article[], status: ArticleStatus) {
    const one = list.length === 1;
    const now = status === "published" ? "on the public site" : one ? "a draft" : "drafts";
    return run(() => setArticlesStatusAction(list.map((a) => a.id), status), `${named(list)} ${one ? "is" : "are"} now ${now}.`);
  }

  async function exportExcel(list?: Article[]) {
    setBusy(true);
    const r = await exportArticlesAction(list?.map((a) => a.id)).catch(() => ({ ok: false as const, error: "Check your connection and try again." }));
    setBusy(false);
    if (!r.ok) return toast.error("Not exported", r.error);
    saveFile(r.name, r.file);
    toast.success(`Exported ${named(list ?? articles)}`);
  }

  const it = ask?.list.length === 1 ? "it" : "them";

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <StatBox label="All articles" value={String(articles.length)} active={fStatus === "all"} onClick={() => setFStatus("all")} />
        <StatBox label="Published" value={String(live)} active={fStatus === "published"} onClick={() => setFStatus(fStatus === "published" ? "all" : "published")} />
        <StatBox label="Drafts" value={String(articles.length - live)} active={fStatus === "draft"} onClick={() => setFStatus(fStatus === "draft" ? "all" : "draft")} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title, link, text…" aria-label="Search articles" className="h-11 pl-8 sm:h-9" />
        </div>
        <select className={cn(tableSelectCls, "h-11 sm:h-9")} value={fTopic} onChange={(e) => setFTopic(e.target.value as "all" | ArticleTopic)} aria-label="Filter topic">
          <option value="all">All topics</option>
          {ARTICLE_TOPICS.map((t) => (
            <option key={t} value={t}>
              {TOPIC_LABELS[t]}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Button variant="outline" className="h-11 sm:h-9" disabled={busy || !articles.length} onClick={() => void exportExcel()}>
            <Download className="size-4" aria-hidden /> Export
          </Button>
          <Button variant="outline" className="h-11 sm:h-9" disabled={busy} onClick={() => setImporting(true)}>
            <Upload className="size-4" aria-hidden /> Import
          </Button>
          <Link href={`${EDIT}/new`} className={cn(buttonVariants(), "h-11 px-3 sm:h-9")}>
            <Plus className="size-4" aria-hidden /> Add article
          </Link>
        </div>
      </div>

      <BulkBar selection={selection}>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void exportExcel(chosen)}>
          <Download className="size-4" /> Export
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || !chosen.some((a) => a.status === "draft")}
          onClick={() => setAsk({ what: "publish", list: chosen.filter((a) => a.status === "draft") })}
        >
          <Globe className="size-4" /> Publish
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || !chosen.some((a) => a.status === "published")}
          onClick={() => void setStatus(chosen.filter((a) => a.status === "published"), "draft")}
        >
          <EyeOff className="size-4" /> Unpublish
        </Button>
        <Button variant="destructive" size="sm" disabled={busy} onClick={() => setAsk({ what: "delete", list: chosen })}>
          <Trash2 className="size-4" /> Delete
        </Button>
      </BulkBar>

      <TableBox minWidth={960}>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="w-10 px-3 py-2.5">
              <SelectAllCheckbox selection={selection} />
            </th>
            <th scope="col" className="px-3 py-2.5 font-medium">Article</th>
            <th scope="col" className="w-28 px-3 py-2.5 font-medium">Topic</th>
            <th scope="col" className="w-36 px-3 py-2.5 font-medium">Button leads to</th>
            <th scope="col" className="w-28 px-3 py-2.5 font-medium">Status</th>
            <th scope="col" className="w-20 px-3 py-2.5 text-right font-medium">Words</th>
            <th scope="col" className="w-44 px-3 py-2.5 font-medium">Updated</th>
            <th scope="col" className="w-20 px-3 py-2.5 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {paging.paged.map(({ a, words }) => {
            const isLive = a.status === "published";
            return (
              <tr key={a.id} className={cn("hover:bg-muted/40", selection.isSelected(a.id) && "bg-primary/5")}>
                <td className="px-3 py-3">
                  <RowCheckbox selection={selection} id={a.id} label={a.title} />
                </td>
                <td className="min-w-[280px] px-3 py-2.5">
                  <Link href={`${EDIT}/${a.id}`} className="line-clamp-2 font-medium hover:text-primary">
                    {a.title}
                  </Link>
                  <p className="line-clamp-1 text-xs break-all text-muted-foreground">
                    {ADVICE_PATH}/{a.slug}
                  </p>
                </td>
                <td className="px-3 py-2.5 text-sm">{TOPIC_LABELS[a.topic]}</td>
                <td className="px-3 py-2.5 text-sm">{TARGET_LABELS[a.target]}</td>
                <td className="px-3 py-2.5">
                  <Badge variant={isLive ? "success" : "neutral"}>{isLive ? "Published" : "Draft"}</Badge>
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{words}</td>
                <td className="px-3 py-2.5 text-xs text-muted-foreground">{mounted ? formatDateTime(a.updatedAt) : ""}</td>
                <td className="px-3 py-2 text-right">
                  <RowActions label={a.title}>
                    <DropdownMenuItem onClick={() => router.push(`${EDIT}/${a.id}`)}>
                      <Pencil /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => (isLive ? void setStatus([a], "draft") : setAsk({ what: "publish", list: [a] }))}>
                      {isLive ? <EyeOff /> : <Globe />} {isLive ? "Unpublish" : "Publish"}
                    </DropdownMenuItem>
                    {isLive && (
                      <DropdownMenuItem onClick={() => window.open(`${ADVICE_PATH}/${a.slug}`, "_blank", "noopener,noreferrer")}>
                        <ExternalLink /> View on site
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem destructive onClick={() => setAsk({ what: "delete", list: [a] })}>
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </RowActions>
                </td>
              </tr>
            );
          })}
          {filtered.length === 0 && (
            <tr>
              <td colSpan={8} className="px-4 py-10 text-center text-sm text-muted-foreground">
                {articles.length ? "No articles match these filters." : "No articles yet."}
              </td>
            </tr>
          )}
        </tbody>
      </TableBox>

      <TablePagination paging={paging} />

      <ExcelImportDialog open={importing} onClose={() => setImporting(false)} unit="article" onPreview={previewArticlesImportAction} onImport={importArticlesAction} />

      <ConfirmDialog
        open={!!ask}
        onOpenChange={(o) => !o && setAsk(null)}
        title={ask ? `${ask.what === "publish" ? "Publish" : "Delete"} ${named(ask.list)}?` : ""}
        description={
          ask?.what === "publish"
            ? `Anyone can read ${it} at ${ADVICE_PATH}, and search engines can list ${it}.`
            : `This can't be undone, and links to ${it} stop working. To take ${it} off the site for now, unpublish instead.`
        }
        confirmLabel={ask?.what === "publish" ? "Publish" : "Delete"}
        destructive={ask?.what === "delete"}
        onConfirm={async () => {
          const a = ask;
          setAsk(null);
          if (!a) return;
          if (a.what === "publish") await setStatus(a.list, "published");
          else await run(() => deleteArticlesAction(a.list.map((x) => x.id)), `Deleted ${named(a.list)}.`);
        }}
      />
    </div>
  );
}
