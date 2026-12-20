"use client";

// The controls the popup editor's Design tab is made of.

import { useEffect, useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/admin/ui/input";
import { cn } from "@/lib/utils";

/** A section of settings that folds away. */
export function Section({ title, open, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="group border-b last:border-0">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-sm font-medium hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
      </summary>
      <div className="space-y-4 px-4 pt-1 pb-5">{children}</div>
    </details>
  );
}

const labelCls = "text-xs text-muted-foreground";

/** A few choices, all visible. */
export function Choice<T extends string>({ label, value, options, onChange, columns }: { label: string; value: T; options: Partial<Record<T, string>>; onChange: (v: T) => void; columns?: number }) {
  const id = useId();
  const list = Object.entries(options) as [T, string][];
  return (
    <div role="radiogroup" aria-labelledby={id} className="space-y-1.5">
      <span id={id} className={labelCls}>
        {label}
      </span>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${columns ?? Math.min(list.length, 4)}, minmax(0, 1fr))` }}>
        {list.map(([k, text]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={value === k}
            onClick={() => onChange(k)}
            className={cn(
              "min-h-11 rounded-lg border px-2 py-1.5 text-xs leading-tight font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:min-h-9",
              value === k ? "border-primary bg-primary/10 text-primary" : "bg-background hover:border-primary/40",
            )}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Slider({ label, value, range, suffix = "px", step = 1, onChange }: { label: string; value: number; range: readonly [number, number]; suffix?: string; step?: number; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className={labelCls}>
          {label}
        </label>
        <output htmlFor={id} className="text-xs tabular-nums">
          {value}
          {suffix}
        </output>
      </div>
      <input id={id} type="range" min={range[0]} max={range[1]} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-11 w-full cursor-pointer accent-primary sm:h-6" />
    </div>
  );
}

const HEX = /^#[0-9a-f]{6}$/;
/** "#FFF", "fff" and "#ffffff" all mean the same; anything else isn't a color yet. */
function toHex(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/^#?/, "#");
  if (HEX.test(t)) return t;
  return /^#[0-9a-f]{3}$/.test(t) ? `#${[...t.slice(1)].map((c) => c + c).join("")}` : null;
}

export function Color({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  const [typed, setTyped] = useState(value);
  useEffect(() => setTyped(value), [value]);
  const bad = toHex(typed) === null;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      <div className="flex gap-1.5">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={`${label}, pick a color`} className="h-11 w-11 shrink-0 cursor-pointer rounded-lg border bg-background p-1 sm:h-9 sm:w-10" />
        <Input
          id={id}
          value={typed}
          maxLength={7}
          spellCheck={false}
          aria-invalid={bad}
          onChange={(e) => {
            setTyped(e.target.value);
            const hex = toHex(e.target.value);
            // Only whole codes while typing, so "#abc" isn't taken on the way to "#abcdef".
            if (hex && e.target.value.replace("#", "").length === 6) onChange(hex);
          }}
          onBlur={() => {
            const hex = toHex(typed);
            if (hex) onChange(hex);
            setTyped(hex ?? value);
          }}
          className="h-11 min-w-0 font-mono text-xs sm:h-9"
        />
      </div>
    </div>
  );
}

export const Pair = ({ children }: { children: React.ReactNode }) => <div className="grid grid-cols-2 gap-3">{children}</div>;

/** A whole number, put back inside its limits when you leave the box. */
export function Num({ label, value, range, suffix, onChange, className }: { label: string; value: number; range: readonly [number, number]; suffix?: string; onChange: (v: number) => void; className?: string }) {
  const id = useId();
  const [typed, setTyped] = useState(String(value));
  useEffect(() => setTyped(String(value)), [value]);
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          inputMode="numeric"
          value={typed}
          onChange={(e) => {
            const text = e.target.value.replace(/\D/g, "").slice(0, 4);
            setTyped(text);
            const n = Number(text);
            if (text && n >= range[0] && n <= range[1]) onChange(n);
          }}
          onBlur={() => {
            const n = typed ? Math.min(Math.max(Number(typed), range[0]), range[1]) : value;
            setTyped(String(n));
            onChange(n);
          }}
          className="h-11 w-24 tabular-nums sm:h-9"
        />
        {suffix && <span className="text-sm text-muted-foreground">{suffix}</span>}
      </div>
    </div>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm sm:min-h-8">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 shrink-0 cursor-pointer rounded border-input accent-primary" />
      <span className="min-w-0">{children}</span>
    </label>
  );
}
