"use client";

// Browser client for the PARTNER auth instance (/api/partner-auth, own cookie).

import { createAuthClient } from "better-auth/react";
import { emailOTPClient } from "better-auth/client/plugins";

export const partnerAuthClient = createAuthClient({ basePath: "/api/partner-auth", plugins: [emailOTPClient()] });

/** Email + password sign-in for the partner dashboard. Returns { data, error }. */
export function partnerSignInEmail(email: string, password: string) {
  return partnerAuthClient.signIn.email({ email, password, rememberMe: true });
}

/** Email a 6-digit sign-in code. An address that isn't a partner gets the same answer and no email. */
export function partnerSendCode(email: string) {
  return partnerAuthClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
}

/** Sign in with the emailed code. */
export function partnerSignInCode(email: string, otp: string) {
  return partnerAuthClient.signIn.emailOtp({ email, otp });
}

/** End the partner session (doesn't touch any job-seeker or admin session). */
export function partnerSignOut() {
  return partnerAuthClient.signOut();
}
