"use client";

// The Expert interviews waitlist form on /expert-interviews. Signed out: email,
// the "I'd also like to be an interviewer" tick and reCAPTCHA. Signed in: one
// button for the account email. Links to #join-as-interviewer elsewhere on the
// page tick the box and bring the form into view. With ?leave=<token> (the link
// in the email) it shows a Leave button instead, which acts only when pressed.

import { useEffect, useRef, useState } from "react";
import { BellRing, Check, Mail } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useRecaptcha } from "@/components/auth/use-recaptcha";
import { joinExpertWaitlistAction, leaveExpertWaitlistAction } from "@/actions/expert-waitlist";

export function ExpertWaitlistForm({
  signedInEmail,
  alreadyOnList,
  captchaSiteKey,
}: {
  signedInEmail: string | null;
  alreadyOnList: boolean;
  captchaSiteKey: string | null;
}) {
  const getCaptcha = useRecaptcha(captchaSiteKey);
  const [email, setEmail] = useState("");
  const [interviewer, setInterviewer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [joined, setJoined] = useState<string | null>(alreadyOnList ? signedInEmail : null);
  const emailRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLDivElement>(null);

  // "Be an interviewer" buttons elsewhere point here with the box ticked.
  useEffect(() => {
    const go = () => {
      if (window.location.hash !== "#join-as-interviewer") return;
      setInterviewer(true);
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => emailRef.current?.focus({ preventScroll: true }), 400);
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!signedInEmail && !/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Enter a valid email address.");
    setBusy(true);
    const r = await joinExpertWaitlistAction({ email, interviewer, captchaToken: signedInEmail ? "" : await getCaptcha("expert_waitlist") });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setJoined(r.email);
  }

  return (
    <div ref={formRef} id="waitlist" className="glass-strong scroll-mt-28 rounded-3xl p-6 sm:p-7">
      {joined ? (
        <div className="text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
            <Check className="size-6" aria-hidden />
          </span>
          <p className="mt-4 text-base font-semibold">You&apos;re on the list</p>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            We&apos;ll email <span className="font-medium text-foreground break-all">{joined}</span> when Expert interviews open.
          </p>
        </div>
      ) : (
        <form onSubmit={join} className="space-y-4">
          <p className="flex items-center gap-2 text-base font-semibold">
            <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-violet-600 text-white">
              <BellRing className="size-4" aria-hidden />
            </span>
            Join the waitlist
          </p>
          {signedInEmail ? (
            <p className="text-sm text-muted-foreground">
              We&apos;ll email <span className="font-medium text-foreground break-all">{signedInEmail}</span> when they open.
            </p>
          ) : (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Email</span>
              <Input
                ref={emailRef}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                className="h-11 bg-white/70"
                maxLength={254}
              />
            </label>
          )}
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-white/60 px-3 text-sm ring-1 ring-white/80 select-none">
            <input type="checkbox" checked={interviewer} onChange={(e) => setInterviewer(e.target.checked)} className="size-4 rounded border-input accent-primary" />
            I&apos;d also like to be an interviewer
          </label>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <Button variant="action" type="submit" disabled={busy} className="h-11 w-full">
            <Mail className="size-4" aria-hidden />
            {busy ? "Adding you…" : "Tell me when it opens"}
          </Button>
          <p className="text-[11px] leading-relaxed text-muted-foreground">We&apos;ll only email you about Expert interviews. Unsubscribe in one click.</p>
        </form>
      )}
    </div>
  );
}

/** Shown instead of the form when someone opens the leave link from the email. */
export function LeaveWaitlistCard({ token }: { token: string }) {
  const [state, setState] = useState<"ask" | "busy" | "done" | "bad">("ask");
  async function leave() {
    setState("busy");
    const r = await leaveExpertWaitlistAction(token);
    setState(r.ok ? "done" : "bad");
  }
  return (
    <div id="waitlist" className="glass-strong rounded-3xl p-6 text-center sm:p-7">
      {state === "done" ? (
        <>
          <p className="text-base font-semibold">You&apos;ve left the waitlist</p>
          <p className="mt-1.5 text-sm text-muted-foreground">We won&apos;t email you about Expert interviews.</p>
        </>
      ) : state === "bad" ? (
        <>
          <p className="text-base font-semibold">That link didn&apos;t work</p>
          <p className="mt-1.5 text-sm text-muted-foreground">Write to us and we&apos;ll take you off the list.</p>
        </>
      ) : (
        <>
          <p className="text-base font-semibold">Leave the Expert interviews waitlist?</p>
          <p className="mt-1.5 text-sm text-muted-foreground">We won&apos;t email you about them again.</p>
          <Button variant="outline" disabled={state === "busy"} onClick={() => void leave()} className="mt-5 h-11 w-full">
            {state === "busy" ? "Removing you…" : "Leave the waitlist"}
          </Button>
        </>
      )}
    </div>
  );
}
