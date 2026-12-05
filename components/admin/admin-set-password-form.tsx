"use client";

// A new admin sets their password from the welcome email's link. Same dark
// look as the admin sign-in; the rules list follows the password policy in
// admin Settings → Security.

import { useState } from "react";
import Link from "next/link";
import { Check, Eye, EyeOff, Loader2, X } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";
import { useRecaptcha } from "@/components/auth/use-recaptcha";
import { rulesFor, type PasswordPolicy } from "@/components/auth/reset-password-form";
import { adminSetPasswordAction } from "@/actions/admin-set-password";
import { cn } from "@/lib/utils";

const inputCls = "h-11 border-white/10 bg-slate-950/50 pr-11 text-white placeholder:text-slate-500";

export function AdminSetPasswordForm({
  token,
  tokenError,
  policy,
  captchaSiteKey = null,
}: {
  token: string;
  tokenError?: string;
  policy: PasswordPolicy;
  captchaSiteKey?: string | null;
}) {
  const getCaptcha = useRecaptcha(captchaSiteKey);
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
    const res = await adminSetPasswordAction(token, password, await getCaptcha("admin_reset_password"));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setDone(true);
  }

  const card = "space-y-4 rounded-3xl border border-white/10 bg-white/[0.06] p-6 shadow-2xl shadow-black/40 ring-1 ring-inset ring-white/5 backdrop-blur-xl sm:p-7";
  const signIn = (
    <Link href="/jmp-admin/login" className="flex h-11 w-full items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-foreground">
      Go to admin sign-in
    </Link>
  );

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-4">
      <div className="relative w-full max-w-sm">
        <div className="mb-6 text-center">
          <h1 className="text-xl font-semibold text-white">Set your admin password</h1>
        </div>

        {!token || tokenError ? (
          <div className={card}>
            <p className="text-sm text-slate-300">This link is invalid or has expired. Ask the admin who added you to send a new one from admin Users.</p>
            {signIn}
          </div>
        ) : done ? (
          <div className={card}>
            <p className="text-sm text-slate-300">Your password is set. Sign in with it now; we&apos;ll also email you a code to finish signing in.</p>
            {signIn}
          </div>
        ) : (
          <form onSubmit={submit} className={card}>
            <div className="space-y-1.5">
              <Label htmlFor="admin-new-password" className="text-slate-200">New password</Label>
              <div className="relative">
                <Input id="admin-new-password" type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className={inputCls} />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? "Hide password" : "Show password"}
                  className="absolute top-1/2 right-0 flex size-11 -translate-y-1/2 items-center justify-center text-slate-400 hover:text-slate-200"
                >
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <ul className="mt-1.5 space-y-1">
                {rules.map((r) => {
                  const ok = r.test(password);
                  return (
                    <li key={r.label} className={cn("flex items-center gap-1.5 text-[11px]", ok ? "text-emerald-300" : "text-slate-400")}>
                      {ok ? <Check className="size-3 shrink-0" aria-hidden /> : <X className="size-3 shrink-0 opacity-60" aria-hidden />}
                      {r.label}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-confirm-password" className="text-slate-200">Type it again</Label>
              <Input id="admin-confirm-password" type={show ? "text" : "password"} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" className={inputCls} />
            </div>
            {error && <p className="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-200">{error}</p>}
            <Button type="submit" disabled={busy} className="h-11 w-full justify-center gap-2">
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {busy ? "Saving…" : "Set password"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
