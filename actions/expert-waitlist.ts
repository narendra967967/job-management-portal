"use server";

// The Expert interviews waitlist on the public page. Joining works signed out,
// so it's limited per visitor, checked for bots and open only while Expert
// interviews are Coming soon. A signed-in person joins with their account email.
// Leaving uses the signed link from the email (lib/expert-waitlist.ts).

import { headers } from "next/headers";
import { z } from "zod";
import { getSessionUser } from "@/lib/current-user";
import { verifyCaptcha } from "@/lib/captcha";
import { getModuleSettings } from "@/lib/mock-interviews/config";
import { joinWaitlist, leaveByToken } from "@/lib/expert-waitlist";

// Per visitor and hour, in memory (one server): plenty for a person, not for a script.
const WINDOW_MS = 60 * 60 * 1000;
const MAX = 10;
const g = globalThis as unknown as { __expertWaitlistHits?: Map<string, number[]> };
const hits = (g.__expertWaitlistHits ??= new Map<string, number[]>());

async function visitor(): Promise<{ ip: string | null; blocked: boolean }> {
  // Nginx's X-Real-IP, which the visitor can't set (see actions/signup.ts).
  const h = await headers();
  const ip = (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").pop() ?? "unknown").trim();
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  const blocked = recent.length >= MAX;
  if (!blocked) recent.push(now);
  hits.set(ip, recent);
  return { ip: h.get("x-real-ip"), blocked };
}

const schema = z.object({
  email: z.string().trim().max(254).optional().default(""),
  interviewer: z.boolean().optional().default(false),
  captchaToken: z.string().max(4000).optional().default(""),
});

type Result = { ok: true; email: string; already: boolean } | { ok: false; error: string };

export async function joinExpertWaitlistAction(input: unknown): Promise<Result> {
  const { humanState } = await getModuleSettings();
  if (humanState === "open") return { ok: false, error: "Expert interviews are already open. Book one from Mock interviews." };
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: "Check the form and try again." };
  const v = p.data;

  const me = await getSessionUser();
  let email = me?.email ?? "";
  if (!me) {
    const e = z.string().email().safeParse(v.email.toLowerCase());
    if (!e.success) return { ok: false, error: "Enter a valid email address." };
    email = e.data;
  }

  const { ip, blocked } = await visitor();
  if (blocked) return { ok: false, error: "That's a lot of tries from one place. Please try again a little later." };
  // Signed-in people have already passed a check to sign in.
  if (!me) {
    const human = await verifyCaptcha(v.captchaToken, "expert_waitlist", ip);
    if (!human.ok) return { ok: false, error: human.message };
  }

  const { already } = await joinWaitlist({ email, userId: me?.id ?? null, interviewer: v.interviewer });
  return { ok: true, email, already };
}

/** From the link in the email: removes that one person. */
export async function leaveExpertWaitlistAction(token: unknown): Promise<{ ok: boolean }> {
  if (typeof token !== "string") return { ok: false };
  return { ok: await leaveByToken(token) };
}
