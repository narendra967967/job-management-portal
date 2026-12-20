import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { popupImages } from "@/db/schema";

// A popup's picture. Public, because popups show to people who aren't logged in;
// the id is random, and a new picture gets a new one, so it never changes.

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [row] = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? await db.select({ contentType: popupImages.contentType, data: popupImages.data }).from(popupImages).where(eq(popupImages.id, id)) : [];
  if (!row) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: {
      "Content-Type": row.contentType,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
