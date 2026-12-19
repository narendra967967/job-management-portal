"use client";

// Career advice article editor (admin): details, how it looks in search results,
// and the text in the same Visual / Code editor the How-to guides use. The server
// validates and sanitizes before storing.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, Save } from "lucide-react";
import { Card } from "@/components/admin/ui/card";
import { Input } from "@/components/admin/ui/input";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { tableSelectCls } from "@/components/admin/ui/data-table";
import { Field, Toggle } from "@/components/admin/guides/guide-editor";
import { HtmlEditor } from "@/components/admin/guides/html-editor";
import { createArticleAction, updateArticleAction } from "@/actions/admin-career-advice";
import { ADVICE_PATH, ARTICLE_TARGETS, ARTICLE_TOPICS, TARGET_LABELS, TOPIC_LABELS, type Article, type ArticleTarget, type ArticleTopic } from "@/lib/career-advice/model";
import { slugify } from "@/lib/guides-model";
import { cn } from "@/lib/utils";

const LIST = "/jmp-admin/career-advice";

type FormValues = Omit<Article, "id" | "publishedAt" | "updatedAt">;

const valuesOf = (a?: Article): FormValues => ({
  slug: a?.slug ?? "",
  title: a?.title ?? "",
  summary: a?.summary ?? "",
  topic: a?.topic ?? "resume",
  target: a?.target ?? "resume-checker",
  status: a?.status ?? "draft",
  searchTitle: a?.searchTitle ?? "",
  searchDescription: a?.searchDescription ?? "",
  contentHtml: a?.contentHtml ?? "",
});

export function ArticleEditor({ article, justCreated = false }: { article?: Article; justCreated?: boolean }) {
  const router = useRouter();
  const isNew = !article;
  const initial = useMemo(() => valuesOf(article), [article]);
  const initialKey = JSON.stringify(initial);
  const [v, setV] = useState<FormValues>(initial);
  // The URL id follows the title until it's changed by hand.
  const [slugTouched, setSlugTouched] = useState(!!article);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(justCreated);

  // After a save the cleaned-up article comes back; take it so nothing looks unsaved.
  useEffect(() => {
    setV(JSON.parse(initialKey) as FormValues);
  }, [initialKey]);

  const dirty = JSON.stringify(v) !== initialKey;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = (patch: Partial<FormValues>) => {
    setV((prev) => ({ ...prev, ...patch }));
    setSaved(false);
    setError("");
  };

  async function save() {
    setError("");
    if (!v.title.trim()) return setError("Title is required.");
    if (!v.slug.trim()) return setError("URL id is required.");
    setSaving(true);
    const res = await (isNew ? createArticleAction(v) : updateArticleAction(article.id, v)).catch(() => ({ ok: false as const, error: "Not saved. Check your connection and try again." }));
    setSaving(false);
    if (!res.ok) return setError(res.error);
    setSaved(true);
    if (isNew && "id" in res) router.replace(`${LIST}/${res.id}?created=1`);
    else router.refresh();
  }

  const live = v.status === "published";
  const status = error || (saved ? (live ? "Saved. It's on the public site." : "Saved as a draft.") : dirty ? "Unsaved changes" : isNew ? "New article" : "No changes");

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href={LIST} title="Back to all articles" aria-label="Back to all articles" className={cn(buttonVariants({ variant: "ghost" }), "px-2")}>
          <ArrowLeft className="size-4" aria-hidden />
          Back
        </Link>
        {article?.status === "published" && (
          <a href={`${ADVICE_PATH}/${article.slug}`} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: "outline" }), "px-3")}>
            <ExternalLink className="size-4" aria-hidden />
            View on site
          </a>
        )}
      </div>

      <Card className="space-y-4 p-4 md:p-5">
        <h2 className="text-sm font-semibold">Details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title" className="sm:col-span-2">
            <Input
              value={v.title}
              maxLength={120}
              onChange={(e) => set(slugTouched ? { title: e.target.value } : { title: e.target.value, slug: slugify(e.target.value) })}
              placeholder="How to explain a career gap"
            />
          </Field>
          <Field label="Summary" hint="The line under the title, and on the article's card." className="sm:col-span-2">
            <Input value={v.summary} maxLength={240} onChange={(e) => set({ summary: e.target.value })} placeholder="What to say, what to leave out, and two answers you can adapt." />
          </Field>
          <Field
            label="URL id"
            hint={`${ADVICE_PATH}/${v.slug || "…"}${article && v.slug !== article.slug ? " · The old link will stop working." : ""}`}
            className="sm:col-span-2"
          >
            <Input
              value={v.slug}
              maxLength={60}
              onChange={(e) => {
                setSlugTouched(true);
                set({ slug: slugify(e.target.value) });
              }}
              placeholder="career-gap"
            />
          </Field>
          <Field label="Topic">
            <select className={cn(tableSelectCls, "h-11 w-full sm:h-9")} value={v.topic} onChange={(e) => set({ topic: e.target.value as ArticleTopic })}>
              {ARTICLE_TOPICS.map((t) => (
                <option key={t} value={t}>
                  {TOPIC_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Button leads to" hint="In the box at the end. If that page isn't open, it leads to the Job tracker.">
            <select className={cn(tableSelectCls, "h-11 w-full sm:h-9")} value={v.target} onChange={(e) => set({ target: e.target.value as ArticleTarget })}>
              {ARTICLE_TARGETS.map((t) => (
                <option key={t} value={t}>
                  {TARGET_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
          <Toggle checked={live} onChange={(on) => set({ status: on ? "published" : "draft" })} label="Published" hint="Anyone can read it once you save. Off keeps it as a draft." />
        </div>
      </Card>

      <Card className="space-y-4 p-4 md:p-5">
        <h2 className="text-sm font-semibold">In search results</h2>
        <Field label="Search title" hint={`${v.searchTitle.length} of about 60 characters. Empty uses the title.`}>
          <Input value={v.searchTitle} maxLength={70} onChange={(e) => set({ searchTitle: e.target.value })} placeholder={v.title} />
        </Field>
        <Field label="Search description" hint={`${v.searchDescription.length} of about 155 characters. Empty uses the summary.`}>
          <Input value={v.searchDescription} maxLength={170} onChange={(e) => set({ searchDescription: e.target.value })} placeholder={v.summary} />
        </Field>
      </Card>

      <section className="space-y-2">
        <h2 className="px-1 text-sm font-semibold">Article</h2>
        <HtmlEditor value={v.contentHtml} onChange={(contentHtml) => set({ contentHtml })} />
        <p className="px-1 text-[11px] text-muted-foreground">The title, the box with the button and Read next are added by the page, so leave them out here.</p>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 backdrop-blur md:left-60">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-end gap-2 px-4 py-3">
          <p role="status" className={cn("mr-auto text-xs", error ? "text-destructive" : saved ? "text-status-applied-foreground" : "text-muted-foreground")}>
            {status}
          </p>
          <Link href={LIST} className={cn(buttonVariants({ variant: "outline" }), "px-3")}>
            Cancel
          </Link>
          <Button onClick={save} disabled={saving || (!dirty && !isNew)}>
            <Save className="size-4" aria-hidden />
            {saving ? "Saving…" : isNew ? "Create article" : "Save changes"}
          </Button>
        </div>
      </div>
    </div>
  );
}
