// Shared by the check scripts: sign in as admin through the API. Admin sign-in
// is password + a code emailed after it (lib/auth-admin.ts), and a script can't
// read email, so after asking for a code this puts a known one in that code's
// database row, hashed the way Better Auth hashes it (SHA-256), and verifies
// with it. LOCAL DATABASES ONLY, like the scripts that use it.

import { createHash } from "node:crypto";

type Query = (sql: string, params: unknown[]) => Promise<unknown>;

const cookiesOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]);

/** Returns the admin session cookie header, or throws with the step that failed. */
export async function adminSignIn(opts: {
  app: string;
  email: string;
  password: string;
  query: Query;
  fetchFn?: typeof fetch;
  /** Extra request headers, e.g. x-real-ip to keep scripts off each other's rate limits. */
  headers?: Record<string, string>;
}): Promise<string> {
  const f = opts.fetchFn ?? fetch;
  const base = { "content-type": "application/json", origin: opts.app, ...opts.headers };
  const first = await f(`${opts.app}/api/admin-auth/sign-in/email`, {
    method: "POST",
    headers: base,
    body: JSON.stringify({ email: opts.email, password: opts.password, rememberMe: false }),
  });
  if (!first.ok) throw new Error(`admin sign-in failed: ${first.status}`);
  const pending = cookiesOf(first);
  const twoFactor = pending.find((c) => c.includes(".two_factor="));
  // No code step: the emergency switch (ADMIN_2FA_FORCE_OFF) is on.
  if (!twoFactor) return pending.join("; ");

  const cookie = pending.join("; ");
  const key = decodeURIComponent(twoFactor.split("=").slice(1).join("=")).split(".")[0];
  const sent = await f(`${opts.app}/api/admin-auth/two-factor/send-otp`, { method: "POST", headers: { ...base, cookie }, body: "{}" });
  if (!sent.ok) throw new Error(`admin sign-in code wasn't sent: ${sent.status}`);
  const code = "246810";
  await opts.query("update verification set value = $1 where identifier = $2", [`${createHash("sha256").update(code).digest("base64url")}:0`, `2fa-otp-${key}`]);
  const done = await f(`${opts.app}/api/admin-auth/two-factor/verify-otp`, { method: "POST", headers: { ...base, cookie }, body: JSON.stringify({ code }) });
  if (!done.ok) throw new Error(`admin sign-in code was refused: ${done.status}`);
  return cookiesOf(done).join("; ");
}
