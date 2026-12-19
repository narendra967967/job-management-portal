"use client";

// The list at /career-advice, with a button per topic that has articles.

import { useState } from "react";
import { AdviceCards, type AdviceCard } from "@/components/marketing/advice-cards";
import { ARTICLE_TOPICS, TOPIC_LABELS, type ArticleTopic } from "@/lib/career-advice/model";
import { cn } from "@/lib/utils";

export function AdviceIndex({ articles }: { articles: AdviceCard[] }) {
  const [topic, setTopic] = useState<"all" | ArticleTopic>("all");
  const topics = ARTICLE_TOPICS.filter((t) => articles.some((a) => a.topic === t));
  return (
    <>
      {topics.length > 1 && (
        <div role="group" aria-label="Topic" className="mt-8 flex flex-wrap justify-center gap-2">
          {(["all", ...topics] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={topic === t}
              onClick={() => setTopic(t)}
              className={cn("min-h-11 rounded-full px-4 text-sm font-medium transition-colors", topic === t ? "bg-primary text-white shadow-sm" : "glass text-muted-foreground hover:text-foreground")}
            >
              {t === "all" ? "All" : TOPIC_LABELS[t]}
            </button>
          ))}
        </div>
      )}
      <AdviceCards articles={topic === "all" ? articles : articles.filter((a) => a.topic === topic)} className="mt-10" />
    </>
  );
}
