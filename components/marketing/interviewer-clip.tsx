"use client";

// "Hear the interviewer" on the Home page: a short recording of our own AI
// interviewer (made with the voice and settings real interviews use), with
// the words printed beside it for anyone who can't or won't play sound.

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

export function InterviewerClip({ src, name, words }: { src: string; name: string; words: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    const tick = () => setProgress(a.duration ? a.currentTime / a.duration : 0);
    const stop = () => {
      setPlaying(false);
      setProgress(0);
    };
    a.addEventListener("timeupdate", tick);
    a.addEventListener("ended", stop);
    a.addEventListener("pause", () => setPlaying(false));
    a.addEventListener("play", () => setPlaying(true));
    return () => {
      a.removeEventListener("timeupdate", tick);
      a.removeEventListener("ended", stop);
    };
  }, []);

  function toggle() {
    const a = audio.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => setPlaying(false));
    else a.pause();
  }

  return (
    <div className="glass-strong rounded-3xl p-5 sm:p-6">
      <audio ref={audio} src={src} preload="none" />
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? `Pause ${name}` : `Play ${name} asking a question`}
          className="relative flex size-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-violet-600 text-white shadow-lg shadow-primary/25 transition-transform hover:scale-105 focus-visible:ring-4 focus-visible:ring-primary/30 focus-visible:outline-none motion-reduce:hover:scale-100"
        >
          {playing && <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-primary/30 motion-reduce:animate-none" />}
          {playing ? <Pause className="relative size-6" aria-hidden /> : <Play className="relative ml-1 size-6" aria-hidden />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{name}, one of our interviewers</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/70" aria-hidden>
            <div className={cn("h-full rounded-full bg-primary", !playing && progress === 0 && "w-0")} style={progress ? { width: `${progress * 100}%` } : undefined} />
          </div>
        </div>
      </div>
      <p className="mt-4 rounded-2xl bg-white/60 px-4 py-3 text-sm leading-relaxed text-muted-foreground">&ldquo;{words}&rdquo;</p>
    </div>
  );
}
