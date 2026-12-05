"use client";

import "./globals.css";
import { ErrorReference, useLogError, type PageError } from "@/components/errors/error-bits";

// The last resort: the root layout itself failed, so this replaces the whole
// page, <html> included. Kept plain on purpose: nothing here can fail.

export default function GlobalError({ error, reset }: { error: PageError; reset: () => void }) {
  useLogError(error);
  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center justify-center bg-background px-4 font-sans text-foreground antialiased">
        <main className="w-full max-w-md rounded-3xl border bg-card p-6 text-center shadow-sm sm:p-10">
          <h1 className="text-2xl font-semibold tracking-tight">Something went wrong</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
            The site couldn&apos;t load just now. Your data is safe. Please try again in a moment.
          </p>
          <ErrorReference digest={error.digest} />
          <div className="mt-7 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={reset}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground"
            >
              Try again
            </button>
            {/* A full page load, not a client navigation: the app's own code may be what failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="inline-flex min-h-11 items-center justify-center rounded-xl border px-5 text-sm font-medium">
              Back to home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
