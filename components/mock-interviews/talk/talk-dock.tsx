"use client";

// The box under a spoken interview's conversation. Their words land in it as
// they speak, and it's always there to type in instead.

import { useId } from "react";
import { Mic, MicOff, SendHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PacePicker } from "@/components/mock-interviews/talk/pace-picker";
import type { PaceId } from "@/lib/mock-interviews/voices";
import type { TalkView } from "@/components/mock-interviews/talk/talk-stage";
import { cn } from "@/lib/utils";

export function TalkDock({
  view,
  text,
  onText,
  onEdit,
  maxLength,
  autoSend,
  onAutoSend,
  pace,
  onPace,
  onMic,
  onSend,
}: {
  view: TalkView;
  text: string;
  onText: (v: string) => void;
  /** They tapped the box, before changing it. */
  onEdit: () => void;
  maxLength: number;
  autoSend: boolean;
  onAutoSend: (on: boolean) => void;
  pace: PaceId;
  onPace: (id: string) => void;
  /** Turn the mic on or off. */
  onMic: () => void;
  onSend: () => void;
}) {
  const id = useId();
  const n = text.trim().split(/\s+/).filter(Boolean).length;
  const hearing = view.kind === "listening" || view.kind === "sending";
  const busy = view.kind === "thinking";
  return (
    <section aria-label="Your answer" className={cn("sticky bottom-0 z-10 -mx-1 rounded-2xl border bg-white/90 p-2 shadow-md backdrop-blur transition-colors focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/15", hearing && "border-teal-300 ring-2 ring-teal-200/70")}>
      <Textarea
        value={text}
        maxLength={maxLength}
        disabled={busy}
        onChange={(e) => onText(e.target.value)}
        onPointerDown={() => onEdit()}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(min-width: 768px)").matches) {
            e.preventDefault();
            onSend();
          }
        }}
        rows={2}
        aria-label="Your answer. Speak, or type here"
        placeholder={hearing ? "Speak, and your words appear here. Or type." : busy ? "" : "Type your answer here"}
        className="max-h-40 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 disabled:bg-transparent"
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1">
        <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-muted-foreground sm:min-h-9">
          <input id={id} type="checkbox" checked={autoSend} onChange={(e) => onAutoSend(e.target.checked)} className="size-4 cursor-pointer accent-primary" />
          Send when I pause
        </label>
        <PacePicker pace={pace} onPace={onPace} className="border-transparent bg-transparent px-1 text-xs text-muted-foreground sm:h-9" />
        {n > 0 && (
          <span className="text-xs text-muted-foreground tabular-nums">
            {n} {n === 1 ? "word" : "words"}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onMic}
            disabled={busy || view.kind === "speaking" || view.kind === "tap"}
            aria-pressed={hearing}
            aria-label={hearing ? "Turn the microphone off" : "Turn the microphone on"}
            title={hearing ? "Turn the microphone off" : "Turn the microphone on"}
            className={cn(
              "inline-flex size-11 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50 sm:size-9",
              hearing ? "border-teal-600 bg-teal-600 text-white" : "border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100",
            )}
          >
            {hearing ? <Mic className="size-4" aria-hidden /> : <MicOff className="size-4" aria-hidden />}
          </button>
          <Button variant="action" className="h-11 sm:h-9" disabled={n === 0 || busy} onClick={onSend}>
            <SendHorizontal className="size-4" aria-hidden /> {view.kind === "sending" ? "Send now" : "Send"}
          </Button>
        </div>
      </div>
    </section>
  );
}
