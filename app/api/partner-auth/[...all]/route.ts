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
  // Partners get a new sign-in email only from an admin (Send sign-in invite), which calls
  // the reset on the server, not through this route. Open to anyone, it would answer slower
  // for real partners (the email is awaited) and so tell who is one (pentest R2-I9).
  if (p.endsWith("/request-password-reset") || p.endsWith("/forget-password")) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Not found" }, { status: 404 });
  }
  const signingIn = p.endsWith("/sign-in/email") || p.endsWith("/sign-in/email-otp") || p.endsWith("/email-otp/send-verification-otp");
  if (signingIn && !(await getReferralConfig()).signInEnabled) {
    return NextResponse.json({ code: "SIGN_IN_CLOSED", message: "Partner sign-in is closed for now." }, { status: 403 });
  }
  return handler.POST(req);
}
