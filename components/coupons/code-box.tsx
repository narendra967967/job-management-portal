"use client";

// "Have a code?" at checkout (docs/coupons/spec.md C16–C20): the plan checkout,
// the AI interview booking form and the package buy dialog. The parent owns the
// applied code; the server checks it and works out what it takes off
// (checkCouponAction), and checkout charges exactly that.

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { CheckCircle2, CircleAlert, Loader2, Ticket, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { checkCouponAction } from "@/actions/coupons";
import { COUPON_LIMITS, normalizeCode, type BillingPeriod, type CouponCheck, type CouponTarget } from "@/lib/coupons/model";
import { LINK_CODE_COOKIE } from "@/lib/coupons/link-code";
import type { Difficulty } from "@/lib/mock-interviews/model";
import { cn } from "@/lib/utils";

/* ---------------- the code from a link (C17, C6, C9) ---------------- */

function readLinkCode(): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${LINK_CODE_COOKIE}=([A-Z0-9-]{3,30})(?:;|$)`));
  return m ? m[1] : null;
}

function clearLinkCode() {
  document.cookie = `${LINK_CODE_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
}

/**
 * Remember a ?code= from the address bar for the days set in Settings (C9), or
 * forget any saved one when links are turned off (C6). Mounted once in the root
 * layout, so a link to any page works.
 */
export function CouponLinkCatcher({ enabled, days }: { enabled: boolean; days: number }) {
  useEffect(() => {
    // The old per-tab copy (before the cookie); harmless to drop.
    try {
      sessionStorage.removeItem("jobtiva:coupon-code");
    } catch {}
    if (!enabled) return clearLinkCode();
    const code = new URLSearchParams(window.location.search).get("code");
    if (code && /^[A-Za-z0-9-]{3,30}$/.test(code.trim())) {
      const secure = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `${LINK_CODE_COOKIE}=${normalizeCode(code)}; Max-Age=${days * 86_400}; Path=/; SameSite=Lax${secure}`;
    }
  }, [enabled, days]);
  return null;
}

/* ---------------- where codes work (Settings' master switches) ---------------- */

const CodeTargets = createContext<CouponTarget[] | null>(null);

/** The dashboard layout says where any code can work; elsewhere the box shows as before. */
export function CodeTargetsProvider({ targets, children }: { targets: CouponTarget[]; children: React.ReactNode }) {
  return <CodeTargets.Provider value={targets}>{children}</CodeTargets.Provider>;
}

/** What's being bought (ids only; the server prices it). null = nothing to price right now. */
export type CouponReq =
  | { target: "plans"; planId: string; period: BillingPeriod }
  | { target: "ai_interviews"; difficulty: Difficulty; durationMin: number }
  | { target: "packages"; packageId: string }
  | null;

/** The applied code and what it does here, checked on the server. */
export function useCouponCode(req: CouponReq) {
  const [code, setCode] = useState<string | null>(null);
  const [result, setResult] = useState<CouponCheck | null>(null);
  const [checking, setChecking] = useState(false);
  // Only a code the person just typed counts towards the guessing limit.
  const explicit = useRef(false);
  const key = req ? JSON.stringify(req) : "";

  useEffect(() => {
    if (!code || !req) {
      setResult(null);
      return;
    }
    let live = true;
    setChecking(true);
    checkCouponAction({ ...req, code, explicit: explicit.current })
      .then((r) => live && setResult(r))
      .catch(() => live && setResult({ ok: false, reason: "not_found", message: "We couldn't check that code. Try again." }))
      .finally(() => live && setChecking(false));
    explicit.current = false;
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, key]);

  const ok = code && result?.ok ? result : null;
  return {
    target: req?.target ?? null,
    code,
    result: code ? result : null,
    ok,
    checking,
    apply: (c: string, typed = true) => {
      explicit.current = typed;
      setResult(null);
      setCode(normalizeCode(c));
    },
    remove: () => {
      setCode(null);
      setResult(null);
      clearLinkCode();
    },
    /** Checkout refused the code after all (e.g. its last use was just taken). */
    fail: (message: string) => setResult({ ok: false, reason: "used_up", message }),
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
  const { code, result, apply, remove, checking } = coupon;
  const targets = useContext(CodeTargets);
  // Settings can turn codes off here; then there's no box at all.
  const shown = !targets || (coupon.target ? targets.includes(coupon.target) : targets.length > 0);

  // A code from a link fills itself in once (C17); it isn't counted as a guess.
  useEffect(() => {
    if (!shown) return;
    const saved = readLinkCode();
    if (saved && !code) {
      setTyped(saved);
      apply(saved, false);
      setOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!shown) return null;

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
          onChange={(e) => setTyped(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
          maxLength={COUPON_LIMITS.codeMax}
          placeholder="Code"
          aria-label="Discount code"
          autoComplete="off"
          autoFocus={!code}
          autoCapitalize="characters"
          spellCheck={false}
          className="h-11 font-mono sm:h-9"
        />
        <Button type="submit" variant="outline" className="h-11 shrink-0 sm:h-9" disabled={!typed.trim() || checking}>
          {checking ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-label="Checking" /> : "Apply"}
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
