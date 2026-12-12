"use client";

// How fast the interviewer speaks. On the prep page next to the voice, and in
// the room under the answer, where it applies from the next question.

import { PACES, type PaceId } from "@/lib/mock-interviews/voices";
import { cn } from "@/lib/utils";

export function PacePicker({ pace, onPace, className }: { pace: PaceId; onPace: (id: string) => void; className?: string }) {
  return (
    <select
      aria-label="How fast the interviewer speaks"
      title="How fast the interviewer speaks"
      value={pace}
      onChange={(e) => onPace(e.target.value)}
      className={cn("h-11 min-w-0 rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-9", className)}
    >
      {PACES.map((p) => (
        <option key={p.id} value={p.id}>
          Pace: {p.label}
        </option>
      ))}
    </select>
  );
}
