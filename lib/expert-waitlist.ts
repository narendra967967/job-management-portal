import "server-only";

// The Expert interviews waitlist (docs/website/expert-interviews-copy.md). People
// join from the public page while Expert interviews are Coming soon; admin sees
// the list under Mock interviews → Expert waitlist and, once Expert interviews
// are Open, sends everyone the "it's open" email (Email templates), once each.
//
// Leaving needs no sign-in: each email carries a link signed with the app's
// secret for that one row. Mail apps' one-click button POSTs to
// /api/expert-waitlist/leave; a link opened in a browser shows a Leave button
// on the page, so scanners that open every link can't remove anyone.

import { createHmac, timingSafeEqual } from "node:crypto";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { expertWaitlist } from "@/db/schema";
import { getAppBaseUrl } from "@/lib/branding";

export const EXPERT_PAGE_PATH = "/expert-interviews";

export interface WaitlistRow {
  id: string;
  email: string;
  interviewer: boolean;
  hasAccount: boolean;
  createdAt: string;
  notifiedAt: string | null;
}

/** Adds an email, or updates it. Ticking "interviewer" later turns it on; it never turns it off. */
export async function joinWaitlist(input: { email: string; userId: string | null; interviewer: boolean }): Promise<{ already: boolean }> {
  const email = input.email.trim().toLowerCase();
  const [had] = await db.select({ id: expertWaitlist.id }).from(expertWaitlist).where(eq(expertWaitlist.email, email));
  await db
    .insert(expertWaitlist)
    .values({ email, userId: input.userId, interviewer: input.interviewer })
    .onConflictDoUpdate({
      target: expertWaitlist.email,
      set: {
        interviewer: sql`${expertWaitlist.interviewer} or ${input.interviewer}`,
        userId: sql`coalesce(${expertWaitlist.userId}, ${input.userId})`,
      },
    });
  return { already: !!had };
}

/** Whether this email is on the list (for a signed-in person's button). */
export async function isOnWaitlist(email: string): Promise<boolean> {
  const [r] = await db.select({ id: expertWaitlist.id }).from(expertWaitlist).where(eq(expertWaitlist.email, email.trim().toLowerCase()));
  return !!r;
}

export async function listWaitlist(): Promise<WaitlistRow[]> {
  const rows = await db.select().from(expertWaitlist).orderBy(desc(expertWaitlist.createdAt));
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    interviewer: r.interviewer,
    hasAccount: !!r.userId,
    createdAt: r.createdAt.toISOString(),
    notifiedAt: r.notifiedAt?.toISOString() ?? null,
  }));
}

/** People who haven't had the "it's open" email yet. */
export async function waitlistToNotify(limit = 500): Promise<{ id: string; email: string }[]> {
  return db
    .select({ id: expertWaitlist.id, email: expertWaitlist.email })
    .from(expertWaitlist)
    .where(isNull(expertWaitlist.notifiedAt))
    .orderBy(expertWaitlist.createdAt)
    .limit(limit);
}

/** Marks one row as emailed, only if it wasn't already (so two sends never double up). */
export async function markNotified(id: string): Promise<boolean> {
  const r = await db
    .update(expertWaitlist)
    .set({ notifiedAt: new Date() })
    .where(and(eq(expertWaitlist.id, id), isNull(expertWaitlist.notifiedAt)))
    .returning({ id: expertWaitlist.id });
  return r.length > 0;
}

export async function removeFromWaitlist(ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const r = await db
    .delete(expertWaitlist)
    .where(inArray(expertWaitlist.id, ids))
    .returning({ id: expertWaitlist.id });
  return r.length;
}

/* ---------------- leaving without signing in ---------------- */

const PURPOSE = "jobtiva:expert-waitlist-leave:v1";

function key(): Buffer {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(PURPOSE).digest();
}

const sign = (id: string) => createHmac("sha256", key()).update(id).digest().subarray(0, 24);

export function leaveToken(id: string): string {
  return `${Buffer.from(id).toString("base64url")}.${sign(id).toString("base64url")}`;
}

function verifyLeaveToken(token: string | null | undefined): string | null {
  if (!token || token.length > 200) return null;
  const [idPart, sigPart, extra] = token.split(".");
  if (!idPart || !sigPart || extra !== undefined) return null;
  let id: string;
  let given: Buffer;
  try {
    id = Buffer.from(idPart, "base64url").toString("utf8");
    given = Buffer.from(sigPart, "base64url");
  } catch {
    return null;
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const expected = sign(id);
  return given.length === expected.length && timingSafeEqual(given, expected) ? id : null;
}

/** Removes the token's row. False when the token is no good; true also when it was already gone. */
export async function leaveByToken(token: string): Promise<boolean> {
  const id = verifyLeaveToken(token);
  if (!id) return false;
  await db.delete(expertWaitlist).where(eq(expertWaitlist.id, id));
  return true;
}

/** The page link, where a Leave button does it from the browser. */
export const leavePageUrl = (id: string) => `${getAppBaseUrl()}${EXPERT_PAGE_PATH}?leave=${leaveToken(id)}`;

/** Headers that give mail apps their own one-click Unsubscribe button. */
export function leaveHeaders(id: string): Record<string, string> {
  return {
    "List-Unsubscribe": `<${getAppBaseUrl()}/api/expert-waitlist/leave?t=${leaveToken(id)}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}
