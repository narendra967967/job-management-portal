// The code from a ?code= link (coupons spec C17), kept in a first-party cookie
// for the days set in Settings → Coupons & discounts (C9), so it survives a new
// tab (the email verification link) on the same browser. Read by the
// "Have a code?" box; cleared once the code is used. Never sent anywhere else.

export const LINK_CODE_COOKIE = "jt_code";
