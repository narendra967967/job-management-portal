"use client";

// A token count in short form (274.7K, 2.2M), with the exact number on hover
// and on tap (touch screens can't hover). Under 1,000 the number is already
// exact, so it's shown plain. Use this everywhere admin shows tokens.

import { InfoTip } from "@/components/ui/info-tip";
import { formatTokens } from "@/lib/central-ai-model";
import { cn } from "@/lib/utils";

export function TokenCount({ value, className }: { value: number; className?: string }) {
  if (value < 1000) return <span className={cn("tabular-nums", className)}>{formatTokens(value)}</span>;
  const exact = `${value.toLocaleString("en-IN")} tokens`;
  return (
    <InfoTip
      // Inherit the surrounding text's size and colour; the dotted line says there's more.
      className={cn(
        "text-inherit tabular-nums underline decoration-muted-foreground/60 decoration-dotted underline-offset-4 after:-inset-x-1 after:-inset-y-3 hover:text-inherit data-popup-open:text-inherit",
        className,
      )}
      trigger={
        <>
          <span aria-hidden>{formatTokens(value)}</span>
          {/* Number only: the words around it usually say "tokens" already. */}
          <span className="sr-only">{value.toLocaleString("en-IN")}</span>
        </>
      }
    >
      <span className="tabular-nums">{exact}</span>
    </InfoTip>
  );
}
