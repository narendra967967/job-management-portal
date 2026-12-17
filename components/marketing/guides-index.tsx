"use client";

// The public guides list (/help): a search box that filters the cards by title
// and summary as you type, and one card per public guide.

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { guideIcon } from "@/lib/guide-icons";
import { SOFT_BUTTON } from "@/components/marketing/button-styles";

export interface GuideCard {
  slug: string;
  title: string;
  summary: string;
  icon: string;
}

export function GuidesIndex({ guides, supportEmail }: { guides: GuideCard[]; supportEmail: string | null }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return guides.filter((g) => words.every((w) => `${g.title} ${g.summary}`.toLowerCase().includes(w)));
  }, [guides, q]);

  return (
    <>
      <div className="relative mx-auto mt-8 max-w-xl">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the guides" aria-label="Search the guides" className="h-12 rounded-2xl bg-white/80 pl-10 text-base" />
      </div>

      {shown.length ? (
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((g) => {
            const Icon = guideIcon(g.icon);
            return (
              <li key={g.slug} className="glass flex flex-col rounded-3xl p-6">
                <span className="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white shadow-sm shadow-primary/20">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h2 className="mt-4 text-lg font-semibold text-balance">{g.title}</h2>
                {g.summary && <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">{g.summary}</p>}
                <Link href={`/help/${g.slug}`} className={`${SOFT_BUTTON} mt-5 self-start`}>
                  Read the guide <ArrowRight className="size-4" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="glass mx-auto mt-10 max-w-md rounded-2xl p-6 text-center text-sm text-muted-foreground">
          No guide matches that. Try another word{supportEmail ? ", or write to us." : "."}
        </p>
      )}
    </>
  );
}
