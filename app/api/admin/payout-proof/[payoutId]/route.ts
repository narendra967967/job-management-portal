import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { referralPayoutProofs } from "@/db/schema";
import { requireAdmin } from "@/lib/current-user";

// A payout's transfer proof. Admins only (requireAdmin sends anyone else to the
// admin sign-in): it can show our own bank or UPI details.

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ payoutId: string }> }) {
  await requireAdmin();
  const { payoutId } = await params;
  const [row] = z.string().uuid().safeParse(payoutId).success ? await db.select().from(referralPayoutProofs).where(eq(referralPayoutProofs.payoutId, payoutId)) : [];
  if (!row) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return new NextResponse(new Uint8Array(row.data), {
    headers: {
      "Content-Type": row.contentType,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
