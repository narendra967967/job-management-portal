"use client";

// Questions on the Home page: each one its own card, numbered, one open at a
// time, with a plus that turns into a minus. The other public pages still use
// faq.tsx until they're rebuilt.

import { useState } from "react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export function FaqCards({ items }: { items: { q: string; a: string }[] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <ul className="space-y-3">
      {items.map((it, i) => {
        const on = open === i;
        return (
          <li key={it.q} className={cn("rounded-2xl transition-all duration-200", on ? "bg-white/85 shadow-md ring-1 ring-primary/15" : "glass hover:bg-white/70")}>
            <button
              type="button"
              onClick={() => setOpen(on ? null : i)}
              aria-expanded={on}
              className="flex min-h-14 w-full items-center gap-4 px-4 py-3.5 text-left sm:px-5"
            >
              <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold tabular-nums transition-colors", on ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary")}>
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="flex-1 text-sm font-semibold sm:text-base">{it.q}</span>
              <Plus className={cn("size-5 shrink-0 text-primary transition-transform duration-200 motion-reduce:transition-none", on && "rotate-45")} aria-hidden />
            </button>
            <div className={cn("grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none", on ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
              <div className="overflow-hidden">
                <p className="pr-5 pb-5 pl-16 text-sm leading-relaxed text-muted-foreground sm:pl-[4.25rem]">{it.a}</p>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
