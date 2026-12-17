"use client";

// Sign-in: with a password, or with a one-time code (OTP) emailed to the user
// (security roadmap S8, owner December 5, 2026). The email box is shared, so
// switching keeps what was typed; the last way used is remembered on this
// device. A code never creates an account. An address with no customer account
// is told so on the email step (owner, December 5, 2026), with a link to sign
// up when that's open; password sign-in keeps its single "Invalid email or
// password" message.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { KeyRound, LogIn, Mail, Pencil, RotateCw } from "lucide-react";
import { authClient, sendSignInCode, signInEmail, signInWithCode } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { useRecaptcha } from "@/components/auth/use-recaptcha";
import { CODE_LENGTH, CodeInput, useResendTimer } from "@/components/auth/code-input";
import { cn } from "@/lib/utils";
import { SOFT_BUTTON } from "@/components/marketing/button-styles";

type Method = "password" | "otp";
const METHOD_KEY = "jobtiva:sign-in-method";
const CODE_MINUTES = 5;

function savedMethod(): Method {
  try {
    return localStorage.getItem(METHOD_KEY) === "otp" ? "otp" : "password";
  } catch {
    return "password";
  }
}

/** Better Auth's answer, in words a person can act on. */
function codeError(err: { code?: string; status?: number; message?: string }): string {
  if (err.status === 429) return "That's a lot of tries in a short time. Wait a minute, then try again.";
  switch (err.code) {
    case "INVALID_OTP":
      return "That code isn't right. Check the newest email from us and try again.";
    case "OTP_EXPIRED":
      return "That code has expired. Send a new one below.";
    case "TOO_MANY_ATTEMPTS":
      return "Too many wrong tries with that code. Send a new one below.";
    default:
      return err.message || "Something went wrong. Try again.";
  }
}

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
  const [method, setMethod] = useState<Method>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  // The last code request found no account for the address typed.
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);
  // OTP: the address a code went to (null = no code sent yet), and the code typed.
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const resend = useResendTimer(30);
  const codeRef = useRef<HTMLInputElement>(null);

  // The remembered way, read after mount so the server and browser render the same.
  useEffect(() => {
    setMethod(savedMethod());
  }, []);

  function choose(m: Method) {
    setMethod(m);
    setError("");
    try {
      localStorage.setItem(METHOD_KEY, m);
    } catch {
      // Private mode: just don't remember it.
    }
  }

  function finish(role?: string) {
    // Admin accounts belong to the admin panel. The server refuses them too;
    // this keeps the message the same as a wrong password.
    if (role === "admin") {
      void authClient.signOut();
      setError(method === "otp" ? codeError({ code: "INVALID_OTP" }) : "Incorrect email or password.");
      setBusy(false);
      return;
    }
    window.location.href = next ?? "/leads";
  }

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) return setError("Enter your email and password.");
    setError("");
    setBusy(true);
    const res = await signInEmail(email.trim(), password, remember, await getCaptcha("login"));
    if (res?.error) {
      // Only reached with the right password, and a fresh link has gone out.
      setError(
        res.error.code === "EMAIL_NOT_VERIFIED"
          ? `Your email isn't confirmed yet. We've emailed a confirmation link to ${email.trim()}. It can take a minute, so check spam too. Or log in with OTP instead, which confirms it too.`
          : (res.error.message ?? "Incorrect email or password."),
      );
      setBusy(false);
      return;
    }
    finish((res.data?.user as { role?: string } | undefined)?.role);
  }

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    const to = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(to)) return setError("Enter the email address you signed up with.");
    setError("");
    setNotFound(false);
    setBusy(true);
    const res = await sendSignInCode(to, await getCaptcha("login_code"));
    setBusy(false);
    if (res?.error) {
      if (res.error.code === "USER_NOT_FOUND") {
        setNotFound(true);
        return setError(`There's no account with ${to}. Check it for typos${signupAllowed ? ", or" : "."}`);
      }
      if (res.error.code === "CAPTCHA_FAILED") return setError(res.error.message ?? "Our security check didn't go through. Try again.");
      return setError(res.error.status === 429 ? codeError(res.error) : "We couldn't send a code just now. Try again in a moment.");
    }
    setSentTo(to);
    setCode("");
    resend.restart();
    setTimeout(() => codeRef.current?.focus(), 50);
  }

  async function verify(value = code) {
    if (!sentTo || value.length !== CODE_LENGTH || busy) return;
    setError("");
    setBusy(true);
    const res = await signInWithCode(sentTo, value);
    if (res?.error) {
      setError(codeError(res.error));
      setBusy(false);
      setCode("");
      codeRef.current?.focus();
      return;
    }
    finish((res.data?.user as { role?: string } | undefined)?.role);
  }

  function changeEmail() {
    setSentTo(null);
    setCode("");
    setError("");
  }

  return (
    <div className="space-y-4">
      <div>
        <span className="text-xs font-medium text-muted-foreground" id="sign-in-with">
          Log in with
        </span>
        <div role="radiogroup" aria-labelledby="sign-in-with" className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl border bg-white/50 p-1">
          {(
            [
              ["password", "Password", KeyRound],
              ["otp", "OTP on email", Mail],
            ] as const
          ).map(([m, label, Icon]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={method === m}
              onClick={() => choose(m)}
              disabled={busy}
              className={cn(
                "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition-colors",
                method === m ? "bg-white text-foreground shadow-sm ring-1 ring-black/5" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>
      </div>

      {method === "password" ? (
        <form onSubmit={submitPassword} className="space-y-4">
          <EmailField value={email} onChange={setEmail} />
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="sign-in-password" className="text-xs font-medium text-muted-foreground">Password</label>
              <Link href="/forgot-password" className="-my-3 inline-flex min-h-11 items-center text-xs font-medium text-primary hover:underline">
                Forgot password?
              </Link>
            </div>
            <PasswordInput id="sign-in-password" className="h-11 bg-white/70" value={password} onChange={setPassword} autoComplete="current-password" />
          </div>
          <label className="flex min-h-11 items-center gap-2.5 text-xs text-muted-foreground select-none">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-4 rounded border-input accent-primary" />
            Keep me signed in
          </label>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <Button variant="action" type="submit" disabled={busy} className="h-11 w-full">
            <LogIn className="size-4" aria-hidden />
            {busy ? "Logging in…" : "Log in"}
          </Button>
        </form>
      ) : sentTo === null ? (
        <form onSubmit={sendCode} className="space-y-4">
          <EmailField
            value={email}
            onChange={(v) => {
              setEmail(v);
              if (notFound) {
                setNotFound(false);
                setError("");
              }
            }}
          />
          <p className="text-xs leading-relaxed text-muted-foreground">
            We&apos;ll email you a 6-digit code. No password needed.
          </p>
          {error && (
            <p className="text-xs text-destructive">
              {error}
              {notFound && signupAllowed && (
                <>
                  {" "}
                  <Link href="/signup" className="-my-3 inline-flex min-h-11 items-center font-medium text-primary hover:underline">
                    create an account.
                  </Link>
                </>
              )}
            </p>
          )}
          <Button variant="action" type="submit" disabled={busy} className="h-11 w-full">
            <Mail className="size-4" aria-hidden />
            {busy ? "Sending…" : "Send OTP"}
          </Button>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
          className="space-y-4"
        >
          <div className="rounded-xl border bg-white/50 px-3 py-2.5 text-sm">
            <p className="text-muted-foreground">
              Enter the code we sent to <span className="font-medium break-all text-foreground">{sentTo}</span>. It works for {CODE_MINUTES} minutes.
            </p>
            <button
              type="button"
              onClick={changeEmail}
              disabled={busy}
              className="-my-2 mt-0 inline-flex min-h-11 items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              <Pencil className="size-3" aria-hidden />
              Use a different email
            </button>
          </div>
          <CodeInput ref={codeRef} value={code} onChange={setCode} onComplete={(c) => void verify(c)} disabled={busy} invalid={!!error} />
          {error && <p className="text-xs text-destructive">{error}</p>}
          <Button variant="action" type="submit" disabled={busy || code.length !== CODE_LENGTH} className="h-11 w-full">
            <LogIn className="size-4" aria-hidden />
            {busy ? "Logging in…" : "Log in"}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Didn&apos;t get it? Check spam, or{" "}
            {resend.left > 0 ? (
              <span className="tabular-nums">send a new one in {resend.left}s</span>
            ) : (
              <button
                type="button"
                onClick={() => void sendCode()}
                disabled={busy}
                className="-my-3 inline-flex min-h-11 items-center gap-1 font-medium text-primary hover:underline"
              >
                <RotateCw className="size-3" aria-hidden />
                send a new code
              </button>
            )}
          </p>
        </form>
      )}

      {signupAllowed && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-t border-white/70 pt-4 text-xs text-muted-foreground">
          New here?
          <Link href="/signup" className={SOFT_BUTTON}>
            Create an account
          </Link>
        </div>
      )}
    </div>
  );
}

function EmailField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-muted-foreground">Email</span>
      <Input
        type="email"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="you@example.com"
        autoComplete="username"
        className="h-11 bg-white/70"
      />
    </label>
  );
}
