"use client";

// Browser client for the PARTNER auth instance (/api/partner-auth, own cookie).

import { createAuthClient } from "better-auth/react";

export const partnerAuthClient = createAuthClient({ basePath: "/api/partner-auth" });

/** Email + password sign-in for the partner dashboard. Returns { data, error }. */
export function partnerSignInEmail(email: string, password: string) {
  return partnerAuthClient.signIn.email({ email, password, rememberMe: true });
}

/** End the partner session (doesn't touch any job-seeker or admin session). */
export function partnerSignOut() {
  return partnerAuthClient.signOut();
}
