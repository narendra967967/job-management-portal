"use client";

// One image: drop it here, click to choose, or paste a screenshot. Shows a
// preview with its size and a remove button. The server checks it again.

import { useEffect, useRef, useState } from "react";
import { ImageUp, X } from "lucide-react";
import { cn } from "@/lib/utils";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const sizeOf = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function ImageDrop({ id, file, onFile, maxBytes, maxLabel, label }: { id: string; file: File | null; onFile: (f: File | null) => void; maxBytes: number; maxLabel: string; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState("");
  const [preview, setPreview] = useState("");

  const take = (f: File | undefined) => {
    if (!f) return;
    if (!TYPES.includes(f.type)) return setProblem("Use a JPG, PNG or WebP image.");
    if (f.size > maxBytes) return setProblem(`That image is ${sizeOf(f.size)}. Use one of ${maxLabel} or less.`);
    setProblem("");
    onFile(f);
  };
  // The paste listener is added once, so it always calls the latest one.
  const latest = useRef(take);
  useEffect(() => {
    latest.current = take;
  });

  useEffect(() => {
    if (!file) return setPreview("");
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (!f) return;
      e.preventDefault();
      latest.current(f);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files[0]);
      }}
    >
      <input
        ref={input}
        id={id}
        type="file"
        accept={TYPES.join(",")}
        className="hidden"
        tabIndex={-1}
        onChange={(e) => {
          take(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {file ? (
        <div className={cn("flex items-center gap-3 rounded-lg border p-2", over && "border-primary bg-primary/5")}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a local preview */}
          {preview && <img src={preview} alt="" className="size-14 shrink-0 rounded-md border bg-muted object-cover" />}
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate">{file.name}</p>
            <p className="text-xs text-muted-foreground">{sizeOf(file.size)}</p>
          </div>
          <button type="button" onClick={() => onFile(null)} aria-label="Remove the image" title="Remove the image" className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground sm:size-9">
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ) : (
        <button
          type="button"
          aria-label={label}
          aria-describedby={`${id}-help`}
          onClick={() => input.current?.click()}
          className={cn(
            "flex w-full flex-col items-center gap-1 rounded-lg border border-dashed border-input px-3 py-4 text-center text-sm transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
            over && "border-primary bg-primary/5",
          )}
        >
          <ImageUp className="size-5 text-muted-foreground" aria-hidden />
          <span>
            Drop an image here, paste it, or <span className="font-medium text-primary">choose a file</span>
          </span>
          <span id={`${id}-help`} className="text-[11px] text-muted-foreground">
            JPG, PNG or WebP, up to {maxLabel}
          </span>
        </button>
      )}
      {problem && (
        <p role="alert" className="mt-1.5 text-[11px] text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
