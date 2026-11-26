import { NextResponse, type NextRequest } from "next/server";
import { runJob } from "@/lib/job-runs";
import { runAiPriceSync } from "@/lib/ai-price-sync";

// Daily AI model price update (admin Settings → AI model prices), called by the
// server crontab. Public URL, so it requires the bearer CRON_SECRET and rejects
// otherwise before doing any work. Reads OpenRouter's public model list and the
// dollar-to-rupee rate; asks the admin AI key only for models the list lacks.

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const summary = await runJob("prices", () => runAiPriceSync());
  return NextResponse.json({ ok: true, ...summary });
}
