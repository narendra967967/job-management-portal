"use client";

// Shared by the error pages (app/error.tsx, app/global-error.tsx and the
// dashboard and admin ones). A server error carries a digest: Next.js writes
// the full error to the server log under that same code, so a user can quote
// it to support and we can find the line in `docker logs`. Errors in the
// browser have no digest and show no reference.

import { useEffect } from "react";

export type PageError = Error & { digest?: string };

/** Log the error in the browser console once (server errors are already in the server log). */
export function useLogError(error: PageError) {
  useEffect(() => {
    console.error(error);
  }, [error]);
}

export function ErrorReference({ digest, className }: { digest?: string; className?: string }) {
  if (!digest) return null;
  return (
    <p className={className ?? "mt-3 text-xs text-muted-foreground"}>
      Reference: <span className="font-mono select-all">{digest}</span>
    </p>
  );
}
