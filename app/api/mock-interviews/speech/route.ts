import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSessionAdminId, getSessionUserId } from "@/lib/current-user";
import { aiInterviewsOpen, getModuleSettings } from "@/lib/mock-interviews/config";
import { toSpeech } from "@/lib/mock-interviews/speech";
import { siteUrl } from "@/lib/site-url";

// Text in, sounds out, for the interviewer's voice. The browser turns the sounds
// into speech itself (components/mock-interviews/talk/natural-voice.ts). A route,
// not a Server Action, so it never waits behind an answer being sent. Nothing is
// stored, and the text goes to no other service.

export const dynamic = "force-dynamic";

const schema = z.object({ text: z.string().trim().min(1).max(2000) });

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(siteUrl()).origin && origin !== request.nextUrl.origin) return new NextResponse(null, { status: 403 });
  // Candidates while AI interviews are open and spoken; admins any time, for the samples in Interview settings.
  const s = await getModuleSettings();
  const candidate = aiInterviewsOpen(s) && s.talk.on;
  if (!(candidate && (await getSessionUserId())) && !(await getSessionAdminId())) return new NextResponse(null, { status: (await getSessionUserId()) ? 404 : 401 });
  const p = schema.safeParse(await request.json().catch(() => null));
  if (!p.success) return new NextResponse(null, { status: 400 });
  return NextResponse.json({ sentences: await toSpeech(p.data.text) });
}
