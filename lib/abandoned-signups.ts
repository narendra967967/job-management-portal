import "server-only";

// Abandoned self sign-ups (owner, December 5, 2026): someone signed up on the
// sign-up page but never confirmed their email and never got in. After the
// days set in admin Settings → Data retention ("Unconfirmed sign-ups", default
// 30, 0 = off) the daily cleanup deletes the account, which frees the email
// for its real owner.
//
// An account goes only if EVERY rule below holds, checked inside the DELETE
// itself, so it can't race a confirmation or sign-in happening at that moment:
//   1. created on the sign-up page (created_via = 'self'): accounts from before
//      this existed, from admin Users, seeds or scripts are never touched;
//   2. a customer, never an admin;
//   3. email never confirmed;
//   4. never signed in: no last-login time AND no session row;
//   5. created at least `days` ago;
//   6. owns nothing: no leads, résumés, orders, invoices, tickets or interviews.
// Not signing in for a while is never a reason on its own: anyone who
// confirmed or signed in even once fails rule 3 or 4.
//
// The row goes with its cascading defaults (settings rows made at sign-up).
// Nothing else is kept about it, not even the email.

import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

/** Delete abandoned sign-ups older than `days`; returns how many. 0 or less does nothing. */
export async function deleteAbandonedSignups(days: number): Promise<number> {
  if (!Number.isFinite(days) || days <= 0) return 0;
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60_000);
  const rows = await db.execute(sql`
    delete from "user" u
    where u.created_via = 'self'
      and u.role = 'user'
      and u.email_verified = false
      and u.last_login_at is null
      and u.created_at < ${cutoff}
      and not exists (select 1 from "session" s where s.user_id = u.id)
      and not exists (select 1 from job_leads x where x.user_id = u.id)
      and not exists (select 1 from resumes x where x.user_id = u.id)
      and not exists (select 1 from payment_orders x where x.user_id = u.id)
      and not exists (select 1 from invoices x where x.user_id = u.id)
      and not exists (select 1 from support_tickets x where x.user_id = u.id)
      and not exists (select 1 from ai_interviews x where x.user_id = u.id)
    returning u.id
  `);
  return rows.rows.length;
}
