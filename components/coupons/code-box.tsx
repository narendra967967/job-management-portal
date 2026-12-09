"use client";

// "Have a code?" at checkout (docs/coupons/spec.md C16–C20): the plan checkout,
// the AI interview booking form and the package buy dialog. The parent owns the
// applied code and works out the price from the check result.
//
// Build step 1: codes are checked against the sample codes in the browser.
// In production the box stays hidden until the server checks codes.

import { useEffect, useState } from "react";
import { CheckCircle2, CircleAlert, Ticket, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { COUPON_LIMITS, normalizeCode, type CouponCheck, type CouponContext } from "@/lib/coupons/model";
import { SAMPLE_COUPONS_ON, sampleCheck } from "@/lib/coupons/sample";
import { cn } from "@/lib/utils";

/** A code from a link (?code=…), kept for the visit so checkout can fill it in (C17). */
const LINK_KEY = "jobtiva:coupon-code";

export const COUPONS_AT_CHECKOUT = SAMPLE_COUPONS_ON;

/** Remember a ?code= from the address bar for this visit. Mounted once in the dashboard layout. */
export function CouponLinkCatcher() {
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("code");
    if (code && /^[A-Za-z0-9-]{3,30}$/.test(code.trim())) sessionStorage.setItem(LINK_KEY, normalizeCode(code));
  }, []);
  return null;
}

export type CouponCtx = Omit<CouponContext, "user" | "usesSoFar"> | null;

/** The applied code and what it does here. `ctx` null = nothing to price right now. */
export function useCouponCode(ctx: CouponCtx) {
  const [code, setCode] = useState<string | null>(null);
  const result: CouponCheck | null = code && ctx ? sampleCheck(code, ctx) : null;
  const ok = result?.ok ? result : null;
  return {
    code,
    result,
    ok,
    apply: (c: string) => setCode(normalizeCode(c)),
    remove: () => {
      setCode(null);
      sessionStorage.removeItem(LINK_KEY);
    },
  };
}

export function CodeBox({
  coupon,
  offLabel,
  note,
  className,
}: {
  coupon: ReturnType<typeof useCouponCode>;
  /** The discount, formatted for this checkout ("−₹120"). */
  offLabel?: string;
  /** Shown instead of the result when the code isn't needed here (C19). */
  note?: string | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const { code, result, apply, remove } = coupon;

  // A code from a link fills itself in once (C17).
  useEffect(() => {
    const saved = sessionStorage.getItem(LINK_KEY);
    if (saved && !code) {
      setTyped(saved);
      apply(saved);
      setOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!COUPONS_AT_CHECKOUT) return null;

  if (code && result?.ok && !note)
    return (
      <div className={cn("flex items-center gap-2 rounded-xl border border-emerald-600/30 bg-emerald-50 px-3 py-2 text-sm", className)} role="status">
        <CheckCircle2 className="size-4 shrink-0 text-emerald-700" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="font-mono font-semibold">{code}</span>
          <span className="block text-xs text-emerald-800">{result.label}</span>
        </span>
        {offLabel && <span className="font-semibold text-emerald-800 tabular-nums">{offLabel}</span>}
        <button type="button" onClick={remove} className="-mr-1 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground sm:size-8" aria-label={`Remove code ${code}`}>
          <X className="size-4" />
        </button>
      </div>
    );

  if (!open && !code)
    return (
      <button type="button" onClick={() => setOpen(true)} className={cn("inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline sm:min-h-8", className)}>
        <Ticket className="size-4" aria-hidden /> Have a code?
      </button>
    );

  return (
    <div className={cn("space-y-1.5", className)}>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed.trim()) apply(typed);
        }}
      >
        <Input
          value={typed}
          onChange={(e) => setTyped(e.target.value.toUpperCase())}
          maxLength={COUPON_LIMITS.codeMax}
          placeholder="Code"
          aria-label="Discount code"
          autoComplete="off"
          autoFocus={!code}
          autoCapitalize="characters"
          spellCheck={false}
          className="h-11 font-mono sm:h-9"
        />
        <Button type="submit" variant="outline" className="h-11 shrink-0 sm:h-9" disabled={!typed.trim()}>
          Apply
        </Button>
      </form>
      {note && code ? (
        <p className="text-xs text-muted-foreground">{note}</p>
      ) : (
        result &&
        !result.ok && (
          <p role="alert" className="flex items-start gap-1.5 text-xs text-destructive">
            <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
            {result.message}
          </p>
        )
      )}
    </div>
  );
}
