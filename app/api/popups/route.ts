import { z } from "zod";
import { getSessionUserId } from "@/lib/current-user";
import { countEvent, EVENTS, popupPreview, popupsFor } from "@/lib/popups/serve";

// Popups for the page someone is on (GET), and what happened to one (POST).
// Public, because popups show to people who aren't logged in. The answer is for
// one person, so nothing may keep a copy.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store" };
const text = (v: string | null, max: number) => (v ?? "").slice(0, max);
const userId = () => getSessionUserId().catch(() => null);

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  try {
    const preview = q.get("preview");
    if (preview) {
      const p = await popupPreview(text(preview, 200), userId);
      return Response.json({ popups: p ? [p] : [], perVisit: 1 }, { headers: HEADERS });
    }
    return Response.json(await popupsFor({ path: text(q.get("path"), 300), device: text(q.get("device"), 20), campaign: text(q.get("campaign"), 100), from: text(q.get("from"), 100) }, userId), { headers: HEADERS });
  } catch (e) {
    console.error("[popups] read:", e instanceof Error ? e.message : e);
    return Response.json({ popups: [], perVisit: 1 }, { headers: HEADERS });
  }
}

const event = z.object({ id: z.string().uuid(), event: z.enum(EVENTS), path: z.string().min(1).max(300) });

export async function POST(req: Request) {
  const done = new Response(null, { status: 204, headers: HEADERS });
  // Only from our own pages: another site could otherwise count as its visitor's click.
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) return new Response(null, { status: 403 });
  if (Number(req.headers.get("content-length") ?? 0) > 1000) return new Response(null, { status: 413 });
  const p = event.safeParse(await req.json().catch(() => null));
  if (!p.success) return new Response(null, { status: 400 });
  try {
    await countEvent(p.data.id, p.data.event, p.data.path, userId);
  } catch (e) {
    console.error("[popups] count:", e instanceof Error ? e.message : e);
  }
  return done;
}
