"use client";

// What a link to an archived interview's report opens (docs/interview-archive/
// spec.md V8): where it went and how to get it back. Step 1: sample data.

import { useState } from "react";
import Link from "next/link";
import { Archive, ArchiveRestore } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { interviewsText } from "@/lib/interview-archive/model";
import { cn } from "@/lib/utils";

export function ArchivedReport({ archiveName, count }: { archiveName: string; count: number }) {
  const [done, setDone] = useState(false);
  const others = count - 1;
  return (
    <section className="mx-auto mt-6 max-w-md rounded-2xl border bg-card p-6 text-center shadow-sm">
      <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Archive className="size-6" aria-hidden />
      </span>
      <h1 className="mt-4 text-lg font-semibold">This interview is archived</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        {archiveName ? `It's in “${archiveName}”.` : ""}
        {others > 0 ? ` Restoring it brings back the ${interviewsText(others)} archived with it too.` : ""}
      </p>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Button
          disabled={done}
          className="h-11 sm:h-9"
          onClick={() => {
            setDone(true);
            toast.success(`${interviewsText(count)} restored`);
          }}
        >
          <ArchiveRestore className="size-4" aria-hidden />
          Restore
        </Button>
        <Link href="/settings?tab=account" className={cn(buttonVariants({ variant: "outline" }), "h-11 sm:h-9")}>
          See my archives
        </Link>
      </div>
    </section>
  );
}
