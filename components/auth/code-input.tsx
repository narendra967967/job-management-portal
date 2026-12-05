"use client";

// The 6-digit sign-in code box, shared by the user sign-in (Sign in with OTP)
// and the admin sign-in. One plain input, not six boxes: paste works, phones
// offer the code from the email or SMS keyboard (autocomplete one-time-code),
// and screen readers read it as one field. Spaces and dashes in a pasted code
// are dropped. Calls onComplete once all 6 digits are in.

import { forwardRef, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export const CODE_LENGTH = 6;

export const CodeInput = forwardRef<
  HTMLInputElement,
  {
    value: string;
    onChange: (code: string) => void;
    onComplete?: (code: string) => void;
    disabled?: boolean;
    invalid?: boolean;
    id?: string;
    className?: string;
  }
>(function CodeInput({ value, onChange, onComplete, disabled, invalid, id, className }, ref) {
  return (
    <input
      ref={ref}
      id={id}
      value={value}
      onChange={(e) => {
        const code = e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH);
        onChange(code);
        if (code.length === CODE_LENGTH && code !== value) onComplete?.(code);
      }}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]*"
      maxLength={CODE_LENGTH + 4}
      placeholder="••••••"
      aria-label="6-digit code"
      className={cn(
        "h-14 w-full rounded-xl border border-input bg-white/70 px-3 text-center font-mono text-2xl tracking-[0.5em] tabular-nums outline-none placeholder:tracking-[0.5em] placeholder:text-muted-foreground/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 aria-invalid:border-destructive",
        className,
      )}
    />
  );
});

/** Seconds until "Send a new code" is allowed again; restart() starts it over. */
export function useResendTimer(seconds = 30): { left: number; restart: () => void } {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until <= now) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [until, now]);
  return {
    left: Math.max(0, Math.ceil((until - now) / 1000)),
    restart: () => {
      const t = Date.now();
      setNow(t);
      setUntil(t + seconds * 1000);
    },
  };
}
