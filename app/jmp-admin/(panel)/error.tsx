"use client";

import Link from "next/link";
import { LayoutDashboard, RotateCcw, TriangleAlert } from "lucide-react";
import { Button, buttonVariants } from "@/components/admin/ui/button";
import { ErrorReference, useLogError, type PageError } from "@/components/errors/error-bits";
import { cn } from "@/lib/utils";

// An admin page crashed. The admin frame stays. The reference is the digest
// Next.js logs on the server, so `docker logs` can be searched for it.

export default function AdminError({ error, reset }: { error: PageError; reset: () => void }) {
  useLogError(error);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-2 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600">
        <TriangleAlert className="size-7" aria-hidden />
      </span>
      <h1 className="mt-4 text-xl font-semibold tracking-tight">This page hit an error</h1>
      <ErrorReference digest={error.digest} />
      {error.digest && <p className="mt-1 text-xs text-muted-foreground">Search the server log for this reference.</p>}
      <div className="mt-6 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
        <Button className="min-h-11 gap-1.5 sm:min-h-9" onClick={reset}>
          <RotateCcw className="size-4" aria-hidden />
          Try again
        </Button>
        <Link href="/jmp-admin/dashboard" className={cn(buttonVariants({ variant: "outline" }), "min-h-11 gap-1.5 sm:min-h-9")}>
          <LayoutDashboard className="size-4" aria-hidden />
          Dashboard
        </Link>
      </div>
    </div>
  );
}
