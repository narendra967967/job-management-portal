"use client";

// Admin login form — standalone (no admin shell). Authenticates via Better Auth
// (email + password) and requires an admin-role account; the (panel) layout
// re-checks the session + role on every authed page. Rendered by
// app/jmp-admin/login/page.tsx, which passes the reCAPTCHA site key.
//
// After the password, every admin enters a 6-digit code emailed to them
// (security roadmap S8). No "remember this device": the code is asked every time.

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, Loader2, RotateCw } from "lucide-react";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";
import {
  adminAuthClient,
  adminSendCode,
  adminSignInEmail,
  adminVerifyCode,
} from "@/lib/auth-admin-client";
import { useRecaptcha } from "@/components/auth/use-recaptcha";
import {
  CODE_LENGTH,
  CodeInput,
  useResendTimer,
} from "@/components/auth/code-input";

/** Better Auth's two-factor answers, in plain words. */
function codeError(err: {
  code?: string;
  status?: number;
  message?: string;
}): string {
  if (err.status === 429)
    return "Too many tries in a short time. Wait a minute, then try again.";
  switch (err.code) {
    case "INVALID_CODE":
      return "That code isn't right. Check the newest email and try again.";
    case "OTP_HAS_EXPIRED":
      return "That code has expired. Send a new one.";
    case "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE":
      return "Too many wrong tries. Send a new code.";
    case "INVALID_TWO_FACTOR_COOKIE":
      return "This sign-in timed out. Go back and enter your password again.";
    default:
      return err.message || "Something went wrong. Try again.";
  }
}

export function AdminLoginForm({
  captchaSiteKey = null,
}: {
  captchaSiteKey?: string | null;
}) {
  const router = useRouter();
  const getCaptcha = useRecaptcha(captchaSiteKey);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The code step, after a correct password.
  const [step, setStep] = useState<"password" | "code">("password");
  const [code, setCode] = useState("");
  const resend = useResendTimer(30);
  const codeRef = useRef<HTMLInputElement>(null);

  async function enter(user: unknown) {
    // Admin panel is admin-only — reject non-admins (and sign them back out).
    if ((user as { role?: string } | undefined)?.role !== "admin") {
      // Generic message — don't reveal that the credentials are valid.
      await adminAuthClient.signOut();
      setStep("password");
      setError("Invalid email or password.");
      setBusy(false);
      return;
    }
    router.push("/jmp-admin/dashboard");
  }

  async function sendCode(): Promise<boolean> {
    const res = await adminSendCode();
    if (res.error) {
      setError(
        res.error.code === "INVALID_TWO_FACTOR_COOKIE"
          ? codeError(res.error)
          : "We couldn't email your code. Try again in a moment.",
      );
      return false;
    }
    resend.restart();
    return true;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await adminSignInEmail(
      email.trim(),
      password,
      await getCaptcha("admin_login"),
    );
    if (res.error) {
      setError(res.error.message ?? "Invalid email or password.");
      setBusy(false);
      return;
    }
    // The password was right: now the emailed code.
    if (
      (res.data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect
    ) {
      setPassword("");
      setCode("");
      setStep("code");
      await sendCode();
      setBusy(false);
      setTimeout(() => codeRef.current?.focus(), 50);
      return;
    }
    await enter(res.data?.user);
  }

  async function verify(value = code) {
    if (value.length !== CODE_LENGTH || busy) return;
    setBusy(true);
    setError("");
    const res = await adminVerifyCode(value);
    if (res.error) {
      setError(codeError(res.error));
      setCode("");
      setBusy(false);
      codeRef.current?.focus();
      return;
    }
    await enter(res.data?.user);
  }

  async function resendCode() {
    setBusy(true);
    setError("");
    await sendCode();
    setBusy(false);
    codeRef.current?.focus();
  }

  function back() {
    setStep("password");
    setCode("");
    setError("");
  }

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-4">
      {/* Brand light pools on the dark panel — colour for the glass card to frost. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: [
            "radial-gradient(34rem 26rem at 50% 0%, oklch(0.55 0.2 277 / 0.45), transparent 70%)",
            "radial-gradient(28rem 22rem at 100% 100%, oklch(0.5 0.18 308 / 0.35), transparent 70%)",
            "radial-gradient(26rem 20rem at 0% 80%, oklch(0.55 0.1 200 / 0.22), transparent 70%)",
          ].join(", "),
        }}
      />
      <div className="relative w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          {/* The mark is a gradient-on-transparent logo — seat it on a light tile
              (and contain, not crop) so it reads on the dark control panel. */}
          <span className="flex size-14 items-center justify-center rounded-2xl bg-white shadow-lg shadow-black/40 ring-1 ring-white/20">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/api/branding/logo"
              alt="Jobtiva"
              width={40}
              height={40}
              className="size-10 object-contain"
            />
          </span>
          <div>
            <h1 className="text-xl font-semibold text-white">Jobtiva Admin</h1>
            <p className="text-sm text-slate-400">
              {step === "code"
                ? "Check your email"
                : "Sign in to the control panel"}
            </p>
          </div>
        </div>

        {step === "code" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void verify();
            }}
            className="space-y-4 rounded-3xl border border-white/10 bg-white/[0.06] p-6 shadow-2xl shadow-black/40 ring-1 ring-inset ring-white/5 backdrop-blur-xl sm:p-7"
          >
            <p className="text-sm text-slate-300">
              Enter the 6-digit code we emailed to{" "}
              <span className="font-medium break-all text-white">
                {email.trim()}
              </span>
              . It works for 5 minutes.
            </p>
            <CodeInput
              ref={codeRef}
              value={code}
              onChange={setCode}
              onComplete={(c) => void verify(c)}
              disabled={busy}
              invalid={!!error}
              className="border-white/10 bg-slate-950/50 text-white placeholder:text-slate-600"
            />
            {error && (
              <p className="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-200">
                {error}
              </p>
            )}
            <Button
              type="submit"
              disabled={busy || code.length !== CODE_LENGTH}
              className="h-11 w-full justify-center gap-2"
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {busy ? "Checking…" : "Verify and sign in"}
            </Button>
            <div className="flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={back}
                disabled={busy}
                className="inline-flex min-h-11 items-center gap-1 text-slate-400 hover:text-slate-200"
              >
                <ArrowLeft className="size-3.5" aria-hidden />
                Back
              </button>
              {resend.left > 0 ? (
                <span className="text-slate-500 tabular-nums">
                  New code in {resend.left}s
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void resendCode()}
                  disabled={busy}
                  className="inline-flex min-h-11 items-center gap-1 font-medium text-slate-300 hover:text-white"
                >
                  <RotateCw className="size-3.5" aria-hidden />
                  Send a new code
                </button>
              )}
            </div>
          </form>
        ) : (
          <form
            onSubmit={submit}
            className="space-y-4 rounded-3xl border border-white/10 bg-white/[0.06] p-6 shadow-2xl shadow-black/40 ring-1 ring-inset ring-white/5 backdrop-blur-xl sm:p-7"
          >
            <div className="space-y-1.5">
              <Label htmlFor="admin-email" className="text-slate-200">Email</Label>
              <Input
                id="admin-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@jmp"
                className="h-11 border-white/10 bg-slate-950/50 text-white placeholder:text-slate-500"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="admin-password" className="text-slate-200">Password</Label>
              <div className="relative">
                <Input
                  id="admin-password"
                  type={show ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 border-white/10 bg-slate-950/50 pr-11 text-white placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? "Hide password" : "Show password"}
                  className="absolute top-1/2 right-0 flex size-11 -translate-y-1/2 items-center justify-center text-slate-400 hover:text-slate-200"
                >
                  {show ? (
                    <EyeOff className="size-4" />
                  ) : (
                    <Eye className="size-4" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <p className="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-200">
                {error}
              </p>
            )}

            <Button
              type="submit"
              disabled={busy}
              className="h-11 w-full justify-center gap-2"
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {busy ? "Signing in…" : "Sign in"}
            </Button>

            <p className="text-center text-xs text-slate-500">
              Authorized administrators only.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
