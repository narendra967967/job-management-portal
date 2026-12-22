"use client";

// Partner sign-in at /influencer (docs/referrals/spec.md F22): its own session,
// separate from the job-seeker and admin sign-ins (lib/auth-partner.ts). With a
// password, or a 6-digit code emailed to them (pentest round 2, R2-I7: a partner
// whose password sign-in is paused can still get in).

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CODE_LENGTH, CodeInput, useResendTimer } from "@/components/auth/code-input";
import { partnerSendCode, partnerSignInCode, partnerSignInEmail } from "@/lib/auth-partner-client";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function codeError(err: { code?: string; status?: number }): string {
  if (err.status === 403) return "Partner sign-in is closed for now.";
  switch (err.code) {
    case "INVALID_OTP":
      return "That code isn't right. Check the newest email from us and try again.";
    case "OTP_EXPIRED":
      return "That code has expired. Send a new one below.";
    case "TOO_MANY_ATTEMPTS":
      return "Too many wrong tries with that code. Send a new one below.";
  }
  return err.status === 429 ? "Too many tries. Wait a minute, then try again." : "We couldn't sign you in just now. Try again in a moment.";
}

export function PartnerSignIn() {
  const router = useRouter();
  const [method, setMethod] = useState<"password" | "code">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Code: the address it went to (null = none sent yet), and what's typed.
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const resend = useResendTimer(30);
  const codeRef = useRef<HTMLInputElement>(null);

  const done = () => {
    router.replace("/influencer/dashboard");
    router.refresh();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!EMAIL.test(email.trim())) return setError("Enter the email we invited you with.");
    if (!password) return setError("Enter your password.");
    setError("");
    setBusy(true);
    const { error: err } = await partnerSignInEmail(email.trim().toLowerCase(), password);
    if (err) {
      setBusy(false);
      return setError(err.code === "PASSWORD_SIGN_IN_PAUSED" ? (err.message ?? "Password sign-in is paused for 15 minutes.") : err.status === 429 ? "Too many tries. Wait a minute, then try again." : err.status === 403 ? "Partner sign-in is closed for now." : "That email and password don't match.");
    }
    done();
  };

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const to = (sentTo ?? email).trim().toLowerCase();
    if (!EMAIL.test(to)) return setError("Enter the email we invited you with.");
    setError("");
    setBusy(true);
    const { error: err } = await partnerSendCode(to);
    setBusy(false);
    if (err) return setError(codeError(err));
    setSentTo(to);
    setCode("");
    resend.restart();
    setTimeout(() => codeRef.current?.focus(), 50);
  };

  const verify = async (value = code) => {
    if (!sentTo || value.length !== CODE_LENGTH || busy) return;
    setError("");
    setBusy(true);
    const { error: err } = await partnerSignInCode(sentTo, value);
    if (err) {
      setBusy(false);
      setCode("");
      setError(codeError(err));
      codeRef.current?.focus();
      return;
    }
    done();
  };

  const switchTo = (m: "password" | "code") => {
    setMethod(m);
    setError("");
    setSentTo(null);
    setCode("");
  };

  const problem = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  );

  if (method === "code") {
    return sentTo ? (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void verify();
        }}
        className="space-y-4"
        noValidate
      >
        <p className="text-sm">
          We&apos;ve emailed a 6-digit code to <span className="font-medium break-all">{sentTo}</span>. It works for 5 minutes.
        </p>
        <CodeInput ref={codeRef} value={code} onChange={setCode} onComplete={(c) => void verify(c)} disabled={busy} invalid={!!error} />
        {problem}
        <Button type="submit" className="h-11 w-full" disabled={busy || code.length !== CODE_LENGTH}>
          {busy && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
          Sign in
        </Button>
        <div className="flex flex-wrap justify-between gap-2">
          <Button type="button" variant="ghost" className="h-11 px-2 text-sm" disabled={busy || resend.left > 0} onClick={() => void send()}>
            {resend.left > 0 ? `Send a new code in ${resend.left}s` : "Send a new code"}
          </Button>
          <Button type="button" variant="ghost" className="h-11 px-2 text-sm" onClick={() => switchTo("password")}>
            Use my password
          </Button>
        </div>
      </form>
    ) : (
      <form onSubmit={(e) => void send(e)} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="p-code-email">Email</Label>
          <Input id="p-code-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" />
        </div>
        {problem}
        <Button type="submit" className="h-11 w-full" disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
          Email me a code
        </Button>
        <Button type="button" variant="ghost" className="h-11 w-full text-sm" onClick={() => switchTo("password")}>
          Use my password
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor="p-email">Email</Label>
        <Input id="p-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-password">Password</Label>
        <Input id="p-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" />
      </div>
      {problem}
      <Button type="submit" className="h-11 w-full" disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
        Sign in
      </Button>
      <Button type="button" variant="ghost" className="h-11 w-full text-sm" onClick={() => switchTo("code")}>
        Email me a code instead
      </Button>
      <p className="text-center text-xs text-muted-foreground">Never set a password? Ask us to send you a new sign-in email.</p>
    </form>
  );
}
