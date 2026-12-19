// The picture shown when a public page's link is shared: the app's name and that
// page's headline (lib/share.ts), nothing else. /share-image/home is Home's,
// /share-image/pricing is Pricing's, and so on.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { getAppName } from "@/lib/branding";
import { SHARE_IMAGE, shareHeadline } from "@/lib/share";

export const dynamic = "force-dynamic";

// The invoices' font package, which has a bold. Listed in next.config.ts
// (outputFileTracingIncludes) so the server image has it.
const FONT = path.join(process.cwd(), "node_modules", "@fontsource", "noto-sans-devanagari", "files", "noto-sans-devanagari-latin-700-normal.woff");
let font: Promise<Buffer | null> | undefined;

export async function GET(_req: Request, { params }: { params: Promise<{ page: string[] }> }) {
  const { page } = await params;
  const headline = await shareHeadline(page.join("/") === "home" ? "/" : `/${page.join("/")}`);
  if (!headline) return new Response("Not found", { status: 404 });

  font ??= readFile(FONT).catch(() => null);
  const [appName, bold] = await Promise.all([getAppName(), font]);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "linear-gradient(135deg, #4f46e5 0%, #6d28d9 55%, #9333ea 100%)",
          color: "white",
        }}
      >
        <div style={{ display: "flex", fontSize: 44 }}>{appName}</div>
        <div style={{ display: "flex", fontSize: headline.length > 48 ? 72 : 88, lineHeight: 1.12, letterSpacing: -2, maxWidth: 1040 }}>{headline}</div>
      </div>
    ),
    {
      ...SHARE_IMAGE,
      ...(bold ? { fonts: [{ name: "Share", data: bold, weight: 700 as const, style: "normal" as const }] } : {}),
      headers: { "cache-control": "public, max-age=86400" },
    },
  );
}
