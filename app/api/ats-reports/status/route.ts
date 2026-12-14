// What the menu and a running check ask for: how many new reports there are,
// whether one is under way, and (with ?id=) how that one is doing.

import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUserId } from "@/lib/current-user";
import { atsMenuState, atsReportStatus } from "@/lib/ats-reports/data";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const id = z.string().uuid().safeParse(new URL(req.url).searchParams.get("id"));
  const status = id.success ? await atsReportStatus(userId, id.data) : null;
  return NextResponse.json({ ...(await atsMenuState(userId)), status }, { headers: { "cache-control": "no-store" } });
}
