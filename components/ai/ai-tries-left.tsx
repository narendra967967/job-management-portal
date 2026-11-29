"use client";

// "3 of 5 left today" beside an AI button (lib/ai-action-limits-model.ts).
// Shows nothing when there's no limit. Pass a new `version` after each use.

import { useEffect, useState } from "react";
import { getAiTriesLeftAction } from "@/actions/ai-limits";
import { actionLeftText, type AiAction } from "@/lib/ai-action-limits-model";
import { cn } from "@/lib/utils";

export function AiTriesLeft({
  action,
  leadId,
  version,
  className,
}: {
  action: AiAction;
  leadId?: string;
  version?: unknown;
  className?: string;
}) {
  const [tries, setTries] = useState<{ left: number; limit: number } | null>(null);
  useEffect(() => {
    let live = true;
    getAiTriesLeftAction({ action, leadId: leadId ?? null })
      .then((t) => live && setTries(t))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [action, leadId, version]);
  if (!tries) return null;
  return (
    <p className={cn("text-xs", tries.left === 0 ? "text-destructive" : "text-muted-foreground", className)}>
      {actionLeftText(action, tries.left, tries.limit)}
    </p>
  );
}
