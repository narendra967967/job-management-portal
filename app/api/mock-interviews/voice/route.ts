import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSessionAdminId, getSessionUser } from "@/lib/current-user";
import { aiInterviewsOpen, getModuleSettings } from "@/lib/mock-interviews/config";
import { speakHello, speakMessage, speakSample, type SpeechPart } from "@/lib/mock-interviews/voice-service";
import { parseSound } from "@/lib/mock-interviews/voice-sound";
import { interviewerVoice, talkConfig } from "@/lib/mock-interviews/voices";
import { siteUrl } from "@/lib/site-url";

// The interviewer's voice from a paid service (lib/mock-interviews/voice-service.ts).
// The browser says which message of which interview, never the words or the voice, so
// nobody can spend the credits on text of their own. Answers with one JSON line per part as
// each is ready: how many there are, then the sound.

export const dynamic = "force-dynamic";

const schema = z.union([
  z.object({ interview: z.string().uuid(), message: z.union([z.string().uuid(), z.literal("closing")]) }),
  // The sound check before an interview.
  z.object({ interview: z.string().uuid(), sample: z.literal("hello") }),
  // Admin's Listen buttons.
  z.object({ voice: z.string().max(40), sample: z.literal("question"), sound: z.unknown() }),
]);

const no = (status: number) => new NextResponse(null, { status });

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(siteUrl()).origin && origin !== request.nextUrl.origin) return no(403);
  const p = schema.safeParse(await request.json().catch(() => null));
  const s = await getModuleSettings();
  const me = await getSessionUser();
  // A deactivated account gets no voice, even in a tab that's already open (pentest M1).
  if (me?.status === "inactive") return no(403);
  const userId = me?.id ?? null;
  // Admins hear any voice's sample with any settings, saved or not.
  const admin = p.success && "voice" in p.data && !!(await getSessionAdminId());
  if (!userId && !admin) return no(401);
  if (!p.success) return no(400);

  let parts: Promise<SpeechPart>[] | null = null;
  const alone = (one: SpeechPart | null) => one && [Promise.resolve(one)];
  if ("voice" in p.data) {
    const voice = admin ? interviewerVoice(p.data.voice) : undefined;
    if (!voice) return no(404);
    const sound = parseSound(voice.provider, p.data.sound);
    if (!sound.ok) return no(400);
    parts = alone(await speakSample(voice, p.data.sample, sound.sound).catch(() => null));
  } else if (userId && aiInterviewsOpen(s) && talkConfig(s.talk)?.service) {
    parts = "sample" in p.data ? alone(await speakHello(userId, p.data.interview, s.talk)) : await speakMessage(userId, p.data.interview, p.data.message, s.talk);
  }
  if (!parts) return no(404);

  const list = parts;
  const line = (x: object) => new TextEncoder().encode(`${JSON.stringify(x)}\n`);
  const body = new ReadableStream<Uint8Array>({
    async start(out) {
      out.enqueue(line({ parts: list.length }));
      try {
        for (const part of list) {
          const { audio, pause, gain } = await part;
          out.enqueue(line({ audio: audio.toString("base64"), pause, gain }));
        }
      } catch {
        out.enqueue(line({ error: true }));
      }
      out.close();
    },
  });
  return new NextResponse(body, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
