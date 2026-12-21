"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, LifeBuoy, RotateCcw, TriangleAlert } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useContactSupport } from "@/components/support/contact-support";
import { ErrorReference, useLogError, type PageError } from "@/components/errors/error-bits";
import { useLimitedMode } from "@/lib/access-mode";
import { LEADS_HOME, MOCK_INTERVIEWS_HOME } from "@/lib/nav-area";
import { cn } from "@/lib/utils";

// A page inside the signed-in app crashed. The app's frame (menu, top bar)
// stays, so people can carry on elsewhere; Try again re-renders just this page.

export default function DashboardError({ error, reset }: { error: PageError; reset: () => void }) {
  useLogError(error);
  const path = usePathname() ?? "";
  const support = useContactSupport();
  const inInterviews = path.startsWith("/mock-interviews");
  // With the plan ended the leads are locked, so the way back is Upgrade Plan.
  const limited = useLimitedMode();
  const back = inInterviews ? { href: MOCK_INTERVIEWS_HOME, label: "AI mock interviews" } : limited ? { href: "/upgrade", label: "Upgrade Plan" } : { href: LEADS_HOME, label: "Back to leads" };

  function tellSupport() {
    support.open({
      category: "bug",
      subject: "A page showed an error",
      message: `<p>The page ${path || "/"} showed an error${error.digest ? ` (reference ${error.digest})` : ""}.</p><p>What I was doing: </p>`,
      source: path,
    });
  }

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-2 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600">
        <TriangleAlert className="size-7" aria-hidden />
      </span>
      <h1 className="mt-4 text-xl font-semibold tracking-tight">This page ran into a problem</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Your data is safe. Trying again usually fixes it. If it keeps happening, tell us and we&apos;ll look into it.
      </p>
      <ErrorReference digest={error.digest} />
      <div className="mt-6 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
        <Button variant="action" size="lg" onClick={reset} className="w-full sm:w-auto">
          <RotateCcw className="size-4" aria-hidden />
          Try again
        </Button>
        <Link href={back.href} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full sm:w-auto")}>
          <ArrowLeft className="size-4" aria-hidden />
          {back.label}
        </Link>
        <Button variant="ghost" size="lg" onClick={tellSupport} className="w-full sm:w-auto">
          <LifeBuoy className="size-4" aria-hidden />
          Tell support
        </Button>
      </div>
    </div>
  );
}
