"use client";

import { LifeBuoy } from "lucide-react";
import { useContactSupport } from "@/components/support/contact-support";
import { cn } from "@/lib/utils";

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * "Get help" for an AI interview that stopped by a problem: opens Contact
 * support already set to AI mock interviews, with the interview named in the
 * subject and its reference in the message, so support can find it.
 */
export function InterviewHelpButton({
  interview,
  className,
  children,
}: {
  interview: { id: string; role: string };
  className?: string;
  children?: React.ReactNode;
}) {
  const { open } = useContactSupport();
  return (
    <button
      type="button"
      className={className}
      onClick={() =>
        open({
          category: "interviews",
          subject: `Problem with my AI interview: ${interview.role}`.slice(0, 120),
          message: `<p>Interview: ${escapeHtml(interview.role)} (reference ${interview.id.slice(0, 8)})</p><p>What happened: </p>`,
          source: `ai-interview:${interview.id}`,
        })
      }
    >
      {children ?? (
        <>
          <LifeBuoy className={cn("size-4")} aria-hidden />
          Get help
        </>
      )}
    </button>
  );
}
