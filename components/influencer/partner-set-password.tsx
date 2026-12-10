"use client";

// A partner sets their password from the invite email (docs/referrals/spec.md F22).

import { useState } from "react";
import Link from "next/link";
import { Check, Eye, EyeOff, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { rulesFor, type PasswordPolicy } from "@/components/auth/reset-password-form";
import { partnerSetPasswordAction } from "@/actions/partner-auth";
import { cn } from "@/lib/utils";

export function PartnerSetPassword({ token, tokenError, policy }: { token: string; tokenError?: string; policy: PasswordPolicy }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const rules = rulesFor(policy);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!rules.every((r) => r.test(password))) return setError("The password doesn't meet all the rules below.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setError("");
    setBusy(true);
    const res = await partnerSetPasswordAction(token, password);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setDone(true);
  }

  const signIn = (
    <Link href="/influencer" className="flex h-11 w-full items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-foreground">
      Go to partner sign-in
    </Link>
  );

  if (!token || tokenError) return <div className="space-y-4"><p className="text-sm text-muted-foreground">This link is invalid or has expired. Ask us to send you a new one.</p>{signIn}</div>;
  if (done) return <div className="space-y-4"><p className="text-sm text-muted-foreground">Your password is set. Sign in with it now.</p>{signIn}</div>;
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor="p-new">New password</Label>
        <div className="relative">
          <Input id="p-new" type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className="h-11 pr-11" />
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute top-1/2 right-0 flex size-11 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground">
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        <ul className="mt-1.5 space-y-1">
          {rules.map((r) => {
            const ok = r.test(password);
            return (
              <li key={r.label} className={cn("flex items-center gap-1.5 text-[11px]", ok ? "text-emerald-700" : "text-muted-foreground")}>
                {ok ? <Check className="size-3 shrink-0" aria-hidden /> : <X className="size-3 shrink-0 opacity-60" aria-hidden />}
                {r.label}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-confirm">Type it again</Label>
        <Input id="p-confirm" type={show ? "text" : "password"} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" className="h-11" />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy} className="h-11 w-full">
        {busy && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
        Set password
      </Button>
    </form>
  );
}
