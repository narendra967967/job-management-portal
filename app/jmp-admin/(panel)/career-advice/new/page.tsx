// New Career advice article (admin).

import { requireAdmin } from "@/lib/current-user";
import { ArticleEditor } from "@/components/admin/career-advice/article-editor";

export const dynamic = "force-dynamic";

export default async function NewArticlePage() {
  await requireAdmin();
  return <ArticleEditor />;
}
