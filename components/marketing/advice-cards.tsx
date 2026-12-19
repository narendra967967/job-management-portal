// Cards for Career advice articles: the list at /career-advice, Read next under
// an article, and the row on Home.

import Link from "next/link";
import { ArrowRight, FileText, MessageCircle, Send, Wallet, type LucideIcon } from "lucide-react";
import { SOFT_BUTTON } from "@/components/marketing/button-styles";
import { ADVICE_PATH, TOPIC_LABELS, type ArticleTopic } from "@/lib/career-advice/model";
import { cn } from "@/lib/utils";

const TOPIC_ICONS: Record<ArticleTopic, LucideIcon> = { resume: FileText, applying: Send, interviews: MessageCircle, offers: Wallet };

export interface AdviceCard {
  slug: string;
  title: string;
  summary: string;
  topic: ArticleTopic;
}

export function TopicTag({ topic }: { topic: ArticleTopic }) {
  const Icon = TOPIC_ICONS[topic];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
      <Icon className="size-3.5" aria-hidden /> {TOPIC_LABELS[topic]}
    </span>
  );
}

export function AdviceCards({ articles, heading: H = "h2", className }: { articles: AdviceCard[]; heading?: "h2" | "h3"; className?: string }) {
  return (
    <ul className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}>
      {articles.map((a) => (
        <li key={a.slug} className="glass flex flex-col items-start rounded-3xl p-6">
          <TopicTag topic={a.topic} />
          <H className="mt-4 text-lg leading-snug font-semibold text-balance">{a.title}</H>
          <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">{a.summary}</p>
          <Link href={`${ADVICE_PATH}/${a.slug}`} aria-label={`Read it: ${a.title}`} className={cn(SOFT_BUTTON, "mt-5")}>
            Read it <ArrowRight className="size-4" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
