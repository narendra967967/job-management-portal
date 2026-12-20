"use client";

// What a link to an archived interview opens (docs/interview-archive/spec.md
// V8): where it went and how to get it back. Restoring shows the page itself.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Loader2 } from "lucide-react";
import { restoreInterviewArchivesAction } from "@/actions/interview-archive";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { interviewsText, type ArchiveSummary } from "@/lib/interview-archive/model";
import { refreshWorkspace } from "@/lib/mock-store";
import { cn } from "@/lib/utils";

export function ArchivedReport({ archive: a }: { archive: ArchiveSummary }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const others = a.count - 1;

  async function restore() {
    setBusy(true);
    const r = await restoreInterviewArchivesAction([a.id]).catch(() => ({ ok: false as const, error: "Check your connection and try again." }));
    if (!r.ok) {
      setBusy(false);
      return toast.error("Not restored", r.error);
    }
    toast.success(`${interviewsText(r.interviews)} restored`);
    void refreshWorkspace().catch(() => {});
    router.refresh();
  }

  return (
    <section className="mx-auto mt-6 max-w-md rounded-2xl border bg-card p-6 text-center shadow-sm">
      <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Archive className="size-6" aria-hidden />
      </span>
      <h1 className="mt-4 text-lg font-semibold">This interview is archived</h1>
      {(a.name || others > 0) && (
        <p className="mt-1.5 text-sm break-words text-muted-foreground">
          {[a.name ? `It's in “${a.name}”.` : "", others > 0 ? `Restoring it brings back the ${interviewsText(others)} archived with it too.` : ""].filter(Boolean).join(" ")}
        </p>
      )}
      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Button disabled={busy} className="h-11 sm:h-9" onClick={() => void restore()}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ArchiveRestore className="size-4" aria-hidden />}
          Restore
        </Button>
        <Link href="/settings?tab=account" className={cn(buttonVariants({ variant: "outline" }), "h-11 sm:h-9")}>
          See my archives
        </Link>
      </div>
    </section>
  );
}
