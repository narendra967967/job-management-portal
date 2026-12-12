# Master settings: coupons & discounts and referrals

Agreed with the owner on December 10, 2026. Only values that no create or edit form holds, and
that stop or limit the feature. Each is checked on the server at the moment it matters
(applying a code, confirming a payment, signing in, opening a link), so it covers existing
codes and partners too.

## Settings → Coupons & discounts (`coupon_config`)

| # | Setting | Default | Where it's enforced |
|---|---|---|---|
| C1 | Coupon codes on/off | On | `checkCoupon` (lib/coupons/model.ts) via `getCodeLimits` |
| C2 | Coupon codes work on: plans / single AI interviews / packages | All | `checkCoupon` |
| C3 | Free AI interview codes on/off | On | `checkCoupon` |
| C4 | Largest discount, % of the price (covers referral codes too) | 99 | `checkCoupon`: the discount is cut down to it; 99 = no limit, so a fixed amount that would leave under ₹1 is still refused (C7) |
| C5 | Largest discount per order, ₹ (covers referral codes too) | No limit | `checkCoupon` |
| C6 | Codes in links (`?code=`) on/off | On | `CouponLinkCatcher` (root layout) clears the cookie when off |
| C7 | Hold a code while paying, minutes (10–120) | 30 | `holdCoupon` |
| C8 | Wrong codes allowed per hour (3–50) | 10 | `tooManyWrongCodes` |
| C9 | Remember a link's code for, days (1–30) | 7 | cookie `jt_code` (lib/coupons/link-code.ts); cleared after a payment or free booking uses a code |

## Settings → Referrals (`referral_config`)

| # | Setting | Default | Where it's enforced |
|---|---|---|---|
| R1 | Referral program on/off | On | `checkCoupon`; partners see a paused notice |
| R2 | Referral codes work on: plans / single AI interviews / packages | All | `checkCoupon` |
| R3 | Highest commission, % | 50 | `commissionForOrder` (lib/coupons/data.ts) |
| R4 | Smallest payout, ₹ | None | `recordPayoutAction` |
| R5 | Partner sign-in on/off | On | partner-auth route (sign-in), `getPartnerId`, invite action |
| R6 | Private links on/off | On | `partnerIdByLink` |
| R7 | Private link works for, days | 180 | when a link is made (existing) |
| R8 | Invite email works for, hours (1–168) | 24 | `sendResetPassword` in lib/auth-partner.ts sets the token's expiry |
| R9 | Monthly statement on/off, and day of month (1–28) | On, 1st | `sendMonthlyStatements` |
| R10 | Default hold for new partners, days | 7 | partner form start value (existing) |

## Behavior notes

- The "Have a code?" box is hidden where no kind of code can work (C1/C2 with R1/R2), through
  `CodeTargetsProvider` in the dashboard layout.
- A code that a limit cuts down shows the actual amount ("₹150 off") at checkout; admin code
  lists show a note under it, and a banner when a kind of code is off or off somewhere.
- R1 off: a checkout already held before the switch still completes and earns commission.
- Kept fixed on purpose: the ₹1 minimum charge, discount before GST, one code per order, the
  commission basis, test payments never earning, the buyer-name format, never deleting money
  records, the code format, partner sign-in attempts and session length.
