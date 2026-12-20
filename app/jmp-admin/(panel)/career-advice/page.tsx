// Career advice (Masters): the articles at /career-advice. Server component:
// admin-gated, loads every article, drafts included. Changes go through
// actions/admin-career-advice.ts.

import { Suspense } from "react";
import { requireAdmin } from "@/lib/current-user";
import { loadAllArticles } from "@/lib/career-advice/data";
import { ArticlesAdminClient } from "@/components/admin/career-advice/articles-admin-client";

export const dynamic = "force-dynamic";

export default async function AdminCareerAdvicePage() {
  await requireAdmin();
  const articles = await loadAllArticles();
  return (
    <Suspense>
      <ArticlesAdminClient articles={articles} />
    </Suspense>
  );
}
