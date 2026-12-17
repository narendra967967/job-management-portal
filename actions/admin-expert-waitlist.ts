"use server";

// Admin → Mock interviews → Expert waitlist: the list, removing people, and
// sending the "Expert interviews are open" email (Email templates). Sending only
// works while Expert interviews are Open, and each person gets it once: a row is
// claimed (notified_at) before its email goes, and released again if it fails.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/current-user";
import { getModuleSettings } from "@/lib/mock-interviews/config";
import { sendTemplateEmail } from "@/lib/email-templates";
import { absoluteUrl } from "@/lib/site-url";
import { db } from "@/lib/db";
import { expertWaitlist } from "@/db/schema";
import { eq } from "drizzle-orm";
import { leaveHeaders, listWaitlist, markNotified, removeFromWaitlist, waitlistToNotify, type WaitlistRow } from "@/lib/expert-waitlist";

const PATH = "/jmp-admin/mock-interviews/waitlist";

export async function listExpertWaitlistAction(): Promise<WaitlistRow[]> {
  await requireAdmin();
  return listWaitlist();
}

export async function removeFromExpertWaitlistAction(input: unknown): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  await requireAdmin();
  const p = z.object({ ids: z.array(z.string().uuid()).min(1).max(1000) }).safeParse(input);
  if (!p.success) return { ok: false, error: "Pick who to remove." };
  const count = await removeFromWaitlist(p.data.ids);
  revalidatePath(PATH);
  return { ok: true, count };
}

/** Emails everyone not yet told, up to 500 per press. */
export async function sendExpertOpenEmailsAction(): Promise<{ ok: true; sent: number; failed: number; left: number } | { ok: false; error: string }> {
  await requireAdmin();
  const { humanState } = await getModuleSettings();
  if (humanState !== "open") return { ok: false, error: "Switch Expert interviews to Open in Interview settings first." };

  const batch = await waitlistToNotify(500);
  let sent = 0;
  let failed = 0;
  for (const r of batch) {
    if (!(await markNotified(r.id))) continue; // someone else already sent it
    try {
      await sendTemplateEmail("expert_interviews_open", {
        to: r.email,
        values: {},
        buttonUrl: absoluteUrl("/mock-interviews/expert"),
        headers: leaveHeaders(r.id),
      });
      sent++;
    } catch (e) {
      failed++;
      console.error("[expert-waitlist] couldn't send the open email:", e instanceof Error ? e.message : e);
      await db.update(expertWaitlist).set({ notifiedAt: null }).where(eq(expertWaitlist.id, r.id));
    }
  }
  const left = (await waitlistToNotify(1000)).length;
  revalidatePath(PATH);
  return { ok: true, sent, failed, left };
}
