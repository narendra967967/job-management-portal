"use client";

// Partner sign-in at /influencer (docs/referrals/spec.md F22): its own session,
// separate from the job-seeker and admin sign-ins. Build step 1: the form only;
// it opens the sample dashboard. The real sign-in comes in the wiring step.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function PartnerSignIn() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter the email we invited you with.");
    if (!password) return setError("Enter your password.");
    setError("");
    setBusy(true);
    router.push("/influencer/dashboard");
  };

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
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="h-11 w-full" disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
        Sign in
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Forgot your password, or never set one? Ask the person who invited you to send a new sign-in email.
      </p>
    </form>
  );
}
