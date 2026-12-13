import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSessionAdminId, getSessionUserId } from "@/lib/current-user";
import { aiInterviewsOpen, getModuleSettings } from "@/lib/mock-interviews/config";
import { speakMessage, speakSample, type SpeechPart } from "@/lib/mock-interviews/voice-service";
import { interviewerVoice, PACES, speedOf, talkConfig, type PaceId } from "@/lib/mock-interviews/voices";
import { siteUrl } from "@/lib/site-url";

// The interviewer's voice from a paid service (lib/mock-interviews/voice-service.ts).
// The browser says which message of which interview, never the words, so nobody can
// spend the credits on text of their own. Answers with one JSON line per part as
// each is ready: how many there are, then the sound.

export const dynamic = "force-dynamic";

const schema = z.union([
  z.object({ voice: z.string().max(40), interview: z.string().uuid(), message: z.union([z.string().uuid(), z.literal("closing")]) }),
  z.object({ voice: z.string().max(40), sample: z.enum(["hello", "question"]), pace: z.enum(PACES.map((p) => p.id) as [PaceId, ...PaceId[]]).optional() }),
]);

const no = (status: number) => new NextResponse(null, { status });

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(siteUrl()).origin && origin !== request.nextUrl.origin) return no(403);
  const p = schema.safeParse(await request.json().catch(() => null));
  const s = await getModuleSettings();
  const talk = aiInterviewsOpen(s) ? talkConfig(s.talk) : null;
  const userId = await getSessionUserId();
  // Admins hear any voice's sample at any pace; candidates only what's offered, at the pace admin set.
  const admin = p.success && "sample" in p.data && p.data.pace !== undefined && !!(await getSessionAdminId());
  if (!userId && !admin) return no(401);
  if (!p.success) return no(400);
  const voice = admin ? interviewerVoice(p.data.voice) : talk?.voices.find((v) => v.id === p.data.voice);
  if (!voice?.service) return no(404);

  let parts: Promise<SpeechPart>[] | null;
  if ("sample" in p.data) {
    const speed = speedOf(voice.provider, admin ? p.data.pace : s.talk.pace);
    const one = await speakSample(voice, p.data.sample, speed).catch(() => null);
    parts = one && [Promise.resolve(one)];
  } else {
    parts = await speakMessage(userId!, p.data.interview, p.data.message, voice, speedOf(voice.provider, s.talk.pace));
  }
  if (!parts) return no(404);

  const list = parts;
  const line = (x: object) => new TextEncoder().encode(`${JSON.stringify(x)}\n`);
  const body = new ReadableStream<Uint8Array>({
    async start(out) {
      out.enqueue(line({ parts: list.length }));
      try {
        for (const part of list) {
          const { audio, pause } = await part;
          out.enqueue(line({ audio: audio.toString("base64"), pause }));
        }
      } catch {
        out.enqueue(line({ error: true }));
      }
      out.close();
    },
  });
  return new NextResponse(body, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
