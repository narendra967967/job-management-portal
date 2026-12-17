import { NextResponse, type NextRequest } from "next/server";
import { leaveByToken, EXPERT_PAGE_PATH } from "@/lib/expert-waitlist";

// The List-Unsubscribe target in the "Expert interviews are open" email. Mail
// apps' one-click button POSTs here (RFC 8058) and the person leaves the
// waitlist straight away; the signed token is the only key. A plain GET goes to
// the page, which shows a Leave button instead of acting on its own.

export async function POST(request: NextRequest) {
  const ok = await leaveByToken(request.nextUrl.searchParams.get("t") ?? "");
  return NextResponse.json({ ok }, { status: ok ? 200 : 400 });
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl.clone();
  url.pathname = EXPERT_PAGE_PATH;
  url.search = "";
  const t = request.nextUrl.searchParams.get("t");
  if (t) url.searchParams.set("leave", t);
  return NextResponse.redirect(url, 303);
}
