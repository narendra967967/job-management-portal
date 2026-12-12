import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { referralPartnerPhotos } from "@/db/schema";
import { authAdmin } from "@/lib/auth-admin";
import { getPartnerId } from "@/lib/referrals/partner-session";

// A partner's profile photo, for signed-in admins and that partner only.
// Anyone else gets the same 404 as a photo that doesn't exist.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });

async function mayView(id: string): Promise<boolean> {
  const s = await authAdmin.api.getSession({ headers: await headers() }).catch(() => null);
  if ((s?.user as { role?: string } | undefined)?.role === "admin") return true;
  return (await getPartnerId()) === id;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[\w-]{1,64}$/.test(id) || !(await mayView(id))) return notFound();
  const [row] = await db.select().from(referralPartnerPhotos).where(eq(referralPartnerPhotos.partnerId, id));
  if (!row) return notFound();
  return new Response(new Uint8Array(row.data), {
    headers: {
      "Content-Type": row.contentType,
      "X-Content-Type-Options": "nosniff",
      // The address changes with each new photo (?v=), so the browser can keep this one.
      "Cache-Control": "private, max-age=86400",
    },
  });
}
