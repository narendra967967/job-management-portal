"use server";

// Admin → Engagement → Popups (docs/popups/plan.md). Every action checks for an
// admin session and validates its input; the work is in lib/popups/data.ts. What
// can go live is decided here by the same rules the editor shows (problems()).

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/current-user";
import { deleteDraft, duplicatePopup, endPopup, GONE, movePopup, pausePopups, popupResults, resumePopup, savePopup, savePopupSettings } from "@/lib/popups/data";
import { NAME_MAX, PER_VISIT, type Popup, type PopupResults } from "@/lib/popups/model";
import { popupInputSchema } from "@/lib/popups/schema";
import { forgetLive } from "@/lib/popups/serve";

/** What a form action answers when it's sent something that isn't a form. */
const NOT_A_FORM = "Something went wrong. Reload the page and try again.";

type Result = { ok: true } | { ok: false; error: string };

const zId = z.string().uuid();
const gone = { ok: false, error: GONE } as const;
const fresh = <T extends { ok: boolean }>(r: T): T => {
  if (r.ok) {
    forgetLive(); // the site follows at once
    revalidatePath("/jmp-admin/popups");
    revalidatePath("/jmp-admin/popups/[id]", "page");
  }
  return r;
};

/** `form` holds "popup" (JSON) and, for a new picture, "picture". */
export async function savePopupAction(id: string | null, as: "keep" | "live" | "paused", form: FormData): Promise<{ ok: true; popup: Popup } | { ok: false; error: string; issue?: boolean }> {
  const adminId = await requireAdmin();
  // A form action sent anything but a form is refused before it's read (pentest R2-L3).
  if (!(form instanceof FormData)) return { ok: false, error: NOT_A_FORM };
  if (id !== null && !zId.safeParse(id).success) return gone;
  if (!z.enum(["keep", "live", "paused"]).safeParse(as).success) return { ok: false, error: "Reload the page and try again." };
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("popup")));
  } catch {
    raw = null;
  }
  const p = popupInputSchema.safeParse(raw);
  if (!p.success) {
    // Our own wording where there is some; anything else means the page sent something it shouldn't.
    const said = p.error.issues.map((i) => i.message).find((m) => /^(Give|That name|The (text|HTML|CSS)) /.test(m));
    return { ok: false, error: said ?? "Some of the settings didn't come through. Reload the page and try again." };
  }
  const file = form.get("picture");
  try {
    return fresh(await savePopup(id, p.data, as, file instanceof File && file.size ? file : null, adminId));
  } catch (e) {
    console.error("[popups] save:", e instanceof Error ? e.message : e);
    return { ok: false, error: "Couldn't save the popup. Try again." };
  }
}

export async function duplicatePopupAction(id: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const adminId = await requireAdmin();
  if (!zId.safeParse(id).success) return gone;
  const copy = " (copy)";
  return fresh(await duplicatePopup(id, (from) => from.slice(0, NAME_MAX - copy.length) + copy, adminId));
}

export async function pausePopupsAction(ids: string[]): Promise<{ ok: true; paused: number } | { ok: false; error: string }> {
  const adminId = await requireAdmin();
  const p = z.array(zId).min(1).max(500).safeParse(ids);
  if (!p.success) return { ok: false, error: "Nothing to pause." };
  return fresh({ ok: true, paused: await pausePopups(p.data, adminId) });
}

export async function resumePopupAction(id: string): Promise<Result> {
  const adminId = await requireAdmin();
  return zId.safeParse(id).success ? fresh(await resumePopup(id, adminId)) : gone;
}

export async function endPopupAction(id: string): Promise<Result> {
  const adminId = await requireAdmin();
  return zId.safeParse(id).success ? fresh(await endPopup(id, adminId)) : gone;
}

export async function deletePopupDraftAction(id: string): Promise<Result> {
  await requireAdmin();
  return zId.safeParse(id).success ? fresh(await deleteDraft(id)) : gone;
}

/** Put `id` where `to` is now. */
export async function movePopupAction(id: string, to: string): Promise<Result> {
  await requireAdmin();
  return zId.safeParse(id).success && zId.safeParse(to).success ? fresh(await movePopup(id, to)) : gone;
}

export async function setPopupsOffAction(allOff: boolean): Promise<Result> {
  const adminId = await requireAdmin();
  const p = z.boolean().safeParse(allOff);
  if (!p.success) return { ok: false, error: "Reload the page and try again." };
  await savePopupSettings({ allOff: p.data }, adminId);
  return fresh({ ok: true });
}

export async function setPopupsPerVisitAction(n: number): Promise<Result> {
  const adminId = await requireAdmin();
  const p = z.number().int().min(PER_VISIT[0]).max(PER_VISIT[1]).safeParse(n);
  if (!p.success) return { ok: false, error: "Reload the page and try again." };
  await savePopupSettings({ perVisit: p.data }, adminId);
  return fresh({ ok: true });
}

const zDay = z.string().date();

export async function popupResultsAction(id: string, from: string, to: string): Promise<PopupResults | null> {
  await requireAdmin();
  if (![zDay.safeParse(from), zDay.safeParse(to), zId.safeParse(id)].every((x) => x.success) || from > to) return null;
  return popupResults(id, from, to);
}
