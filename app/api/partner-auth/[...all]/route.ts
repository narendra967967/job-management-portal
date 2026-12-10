import { toNextJsHandler } from "better-auth/next-js";
import { authPartner } from "@/lib/auth-partner";

// Referral partners' auth endpoints (own cookie, session and tables; referrals spec F22).
export const { GET, POST } = toNextJsHandler(authPartner.handler);
