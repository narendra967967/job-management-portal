"use client";

import { useState } from "react";
import Link from "next/link";
import { LogIn } from "lucide-react";
import { authClient, signInEmail } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { useRecaptcha } from "@/components/auth/use-recaptcha";

export function LoginForm({
  signupAllowed = false,
  captchaSiteKey = null,
  next = null,
}: {
  signupAllowed?: boolean;
  /** Where to go after signing in (already checked with safeNextPath), else Leads. */
  next?: string | null;
  /** reCAPTCHA v3 site key when the check is on (lib/captcha.ts). */
  captchaSiteKey?: string | null;
}) {
  const getCaptcha = useRecaptcha(captchaSiteKey);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setError("");
    setBusy(true);
    const res = await signInEmail(email.trim(), password, remember, await getCaptcha("login"));
    if (res?.error) {
      // Only reached with the right password, and a fresh link has gone out.
      setError(
        res.error.code === "EMAIL_NOT_VERIFIED"
          ? `Your email isn't confirmed yet. We've emailed a confirmation link to ${email.trim()}. It can take a minute, so check spam too.`
          : (res.error.message ?? "Incorrect email or password."),
      );
      setBusy(false);
      return;
    }
    // Admin accounts belong to the admin panel, not the user dashboard. Use the
    // generic message (don't reveal that the account exists / is an admin).
    const role = (res.data?.user as { role?: string } | undefined)?.role;
    if (role === "admin") {
      await authClient.signOut();
      setError("Incorrect email or password.");
      setBusy(false);
      return;
    }
    window.location.href = next ?? "/leads";
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">Email</span>
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="username"
          className="h-11 bg-white/70"
        />
      </label>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">
            Password
          </span>
          <Link
            href="/forgot-password"
            className="-my-3 inline-flex min-h-11 items-center text-xs font-medium text-primary hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <PasswordInput className="h-11 bg-white/70"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
        />
      </div>

      <label className="flex min-h-11 items-center gap-2.5 text-xs text-muted-foreground select-none">
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
          className="size-4 rounded border-input accent-primary"
        />
        Keep me signed in
      </label>

      {error && <p className="text-xs text-destructive">{error}</p>}

      <Button variant="action" type="submit" disabled={busy} className="h-11 w-full">
        <LogIn className="size-4" aria-hidden />
        {busy ? "Signing in…" : "Sign in"}
      </Button>

      {signupAllowed && (
        <p className="text-center text-xs text-muted-foreground">
          New here?{" "}
          <Link href="/signup" className="inline-flex min-h-11 items-center font-medium text-primary hover:underline">
            Create an account
          </Link>
        </p>
      )}
    </form>
  );
}
