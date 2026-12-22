import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse, type NextRequest } from "next/server";
import { authPartner } from "@/lib/auth-partner";
import { getReferralConfig } from "@/lib/referrals/data";

// Referral partners' auth endpoints (own cookie, session and tables; referrals spec F22).
const handler = toNextJsHandler(authPartner.handler);

export const GET = handler.GET;

/** Settings → Referrals can close partner sign-in (R5): no new sign-ins while it's off. */
export async function POST(req: NextRequest) {
  const p = req.nextUrl.pathname;
  const signingIn = p.endsWith("/sign-in/email") || p.endsWith("/sign-in/email-otp") || p.endsWith("/email-otp/send-verification-otp");
  if (signingIn && !(await getReferralConfig()).signInEnabled) {
    return NextResponse.json({ code: "SIGN_IN_CLOSED", message: "Partner sign-in is closed for now." }, { status: 403 });
  }
  return handler.POST(req);
}
