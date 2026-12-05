"use client";

import Link from "next/link";
import { ArrowLeft, RotateCcw, TriangleAlert } from "lucide-react";
import { Logo } from "@/components/app-shell/logo";
import { GlassBackdrop } from "@/components/marketing/glass-backdrop";
import { ACTION_BUTTON_BG } from "@/components/ui/button";
import { ErrorReference, useLogError, type PageError } from "@/components/errors/error-bits";
import { cn } from "@/lib/utils";

// Any page without a nearer error page: the public site, sign-in, and the
// signed-in app's own frame. Standalone glass page like the 404; no session or
// database lookups, so it still shows when those are what failed. The app
// name isn't shown because reading it needs the database.

export default function RootError({ error, reset }: { error: PageError; reset: () => void }) {
  useLogError(error);
  const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium transition-colors";
  return (
    <main className="relative isolate flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      <GlassBackdrop variant="screen" />
      <div className="w-full max-w-md">
        <Link href="/" aria-label="Home" className="mx-auto mb-6 flex w-fit rounded-2xl">
          <span className="glass-strong flex size-14 items-center justify-center rounded-2xl">
            <Logo showName={false} className="scale-110" />
          </span>
        </Link>
        <div className="glass-strong rounded-3xl p-6 text-center sm:p-10">
          <TriangleAlert className="mx-auto size-10 text-amber-600" aria-hidden />
          <h1 className="mt-3 text-2xl font-semibold tracking-tight">Something went wrong</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
            This page couldn&apos;t load just now. Your data is safe. Try again in a moment.
          </p>
          <ErrorReference digest={error.digest} />
          <div className="mt-7 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button type="button" onClick={reset} className={cn(btn, ACTION_BUTTON_BG)}>
              <RotateCcw className="size-4" aria-hidden />
              Try again
            </button>
            <Link href="/" className={cn(btn, "glass hover:bg-white/80")}>
              <ArrowLeft className="size-4" aria-hidden />
              Back to home
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
