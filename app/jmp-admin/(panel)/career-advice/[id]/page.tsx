// Edit a Career advice article (admin).

import { notFound } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/current-user";
import { loadArticle } from "@/lib/career-advice/data";
import { ArticleEditor } from "@/components/admin/career-advice/article-editor";

export const dynamic = "force-dynamic";

export default async function EditArticlePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const article = await loadArticle(id);
  if (!article) notFound();
  const { created } = await searchParams;
  return <ArticleEditor key={article.id} article={article} justCreated={created === "1"} />;
}
