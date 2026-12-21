import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { authAdmin } from "@/lib/auth-admin";
import { safeNextPath } from "@/lib/safe-next";

// The acting user for data-layer reads/writes. Login is email+password
// (Better Auth), always enforced — no external dependency, so no dev bypass.

/**
 * Send a signed-out visitor to the login page, coming back afterwards to the
 * page they asked for (x-return-to, set by middleware on dashboard routes).
 * Covers a session that expired while its cookie was still there, which the
 * middleware's cookie check lets through.
 */
export async function redirectToLogin(): Promise<never> {
  const back = safeNextPath((await headers()).get("x-return-to"));
  redirect(back ? `/login?next=${encodeURIComponent(back)}` : "/login");
}

/** The signed-in user's id, or null when there's no valid session. */
export async function getSessionUserId(): Promise<string | null> {
  const s = await auth.api.getSession({ headers: await headers() });
  // An admin account never counts as signed in to the user app, even with a
  // session left over from before admin sign-ins were refused (lib/auth-role-guard.ts).
  if ((s?.user as { role?: string } | undefined)?.role === "admin") return null;
  return s?.user?.id ?? null;
}

/** The signed-in user's id, redirecting to the login page when unauthenticated.
 *  Use in dashboard reads and Server Actions. Admin accounts are refused at
 *  sign-in and treated as signed out here; the login page shows its form to an
 *  admin session instead of redirecting, so there's no loop. */
export async function getCurrentUserId(): Promise<string> {
  const u = await getSessionUser();
  if (!u) return redirectToLogin();
  // A deactivated account uses nothing, even moving between pages of one section in
  // a tab that's already open, where no layout check runs (pentest M1). /deactivated
  // and its reactivation request read the session themselves.
  if (u.status === "inactive") redirect("/deactivated");
  return u.id;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  mobile: string | null;
  role: string;
  status: string;
  planExpiresAt: Date | null;
}

/** The full signed-in user (user-app session), or null. No redirect. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const s = await auth.api.getSession({ headers: await headers() });
  const u = s?.user as
    | { id?: string; name?: string; email?: string; mobile?: string | null; role?: string; status?: string; planExpiresAt?: string | Date | null }
    | undefined;
  if (!u?.id || u.role === "admin") return null;
  return {
    id: u.id,
    name: u.name ?? "",
    email: u.email ?? "",
    mobile: u.mobile ?? null,
    role: u.role ?? "user",
    status: u.status ?? "active",
    planExpiresAt: u.planExpiresAt ? new Date(u.planExpiresAt) : null,
  };
}

export type AccessState = "ok" | "deactivated" | "expired";

/** Whether a user may use the dashboard, or is deactivated / past their plan expiry. */
export function accessState(u: { status: string; planExpiresAt: Date | null }): AccessState {
  if (u.status === "inactive") return "deactivated";
  if (u.planExpiresAt && u.planExpiresAt.getTime() < Date.now()) return "expired";
  return "ok";
}

/** Paths an expired user (limited mode) may still open: Upgrade Plan, Help &
 *  support, guides, Settings (which itself shows only Help + Account), the
 *  Mock interviews module, which is open whatever the plan (interview-prep spec D4),
 *  and Orders & payments, since invoices must stay reachable after a plan ends. */
export const LIMITED_MODE_PATHS = ["/upgrade", "/settings", "/support", "/guides", "/mock-interviews", "/orders"];

export function allowedInLimitedMode(pathname: string): boolean {
  return LIMITED_MODE_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** What a deactivated account is told when it tries to use something. */
export const DEACTIVATED_ERROR = "This account is deactivated.";

/**
 * Signed in and not deactivated, for features that stay open when a plan has
 * ended (Mock interviews, interview packages and archives): an expired plan
 * passes, a deactivated account doesn't (security pentest round 1, M1).
 */
export async function enabledUser(): Promise<{ userId: string } | { error: string }> {
  const u = await getSessionUser();
  if (!u) return redirectToLogin();
  return u.status === "inactive" ? { error: DEACTIVATED_ERROR } : { userId: u.id };
}

/** The same, throwing instead, for actions whose answer has no room for an error. */
export async function getEnabledUserId(): Promise<string> {
  const u = await enabledUser();
  if ("error" in u) throw new Error(u.error);
  return u.userId;
}

/** The signed-in user's id for FEATURE actions (leads, AI, notes…): refuses
 *  when the plan has expired (limited mode) or the account is deactivated.
 *  Account, help and payment actions use getCurrentUserId / getSessionUser. */
export async function getActiveUserId(): Promise<string> {
  const u = await getSessionUser();
  if (!u) return redirectToLogin();
  const state = accessState(u);
  if (state === "expired") throw new Error("Your plan has ended. Pick a plan on Upgrade Plan to keep going.");
  if (state === "deactivated") throw new Error(DEACTIVATED_ERROR);
  return u.id;
}

/** The signed-in admin's id, redirecting to the admin login when the session is
 *  missing or the account isn't an admin. Use in admin loaders + Server Actions. */
export async function requireAdmin(): Promise<string> {
  const id = await getSessionAdminId();
  if (!id) redirect("/jmp-admin/login");
  return id;
}

/** The same check for routes that answer with a status instead of a redirect. */
export async function getSessionAdminId(): Promise<string | null> {
  // The admin session lives in its OWN cookie (authAdmin), independent of the
  // user-dashboard session.
  const s = await authAdmin.api.getSession({ headers: await headers() });
  const u = s?.user as { id?: string; role?: string } | undefined;
  return u?.id && u.role === "admin" ? u.id : null;
}

/** Whether Google OAuth is configured, so the Settings "Connect Google" (Gmail
 *  linking) can work. Login does not depend on this. */
export function googleConfigured(): boolean {
  return !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
}
