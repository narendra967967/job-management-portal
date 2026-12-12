# Referrals (influencer codes): spec

Status: **built, December 12, 2026.** All four steps done (see section 4). Decisions marked *owner* are the owner's
(December 10, 2026); the rest are recommendations. Section 6 has the owner's answers. The rules in `CLAUDE.md` win over this.

Influencers and other people who promote Jobtiva get their own codes. A buyer who uses one gets a
discount, and the person who owns the code earns a commission into a wallet. Admin pays wallets out
by hand. Each person can follow their sales on a private link or by signing in at `/influencer`.

Most of the machinery already exists in Coupons & discounts (docs/coupons/spec.md): the code box at
checkout, server-side pricing, holds, uses, invoices and the analytics blocks. A referral code is a
code with an owner and a commission, so this spec only describes what's different.

---

## 1. Decisions

### People and codes

| # | Decision |
|---|---|
| F1 | *owner* Admin creates every referral partner ("partner" in the app, "influencer" in the URL). Nobody signs up on their own. |
| F2 | A partner profile: name, *owner* what they do (influencer, teacher, career coach and so on, or Other with their own words), *owner* an optional photo, taken with the camera or chosen from the device (by admin, or by the partner when signed in), email (for sign-in and statements), phone, where they promote (links such as Instagram or YouTube), a note, status (active / paused / ended), and **their own hold period** (F13). No bank details are stored (F20). |
| F3 | *owner* A partner can have several codes. Each code belongs to exactly one partner. |
| F4 | *owner* One code covers all three things people pay for: **plans**, **AI interview packages** and **single AI mock interviews**. Each of the three has **its own discount and its own commission**, and any of the three can be switched off on a code. |
| F5 | Discount per target: percentage (1–99, optional cap) or fixed amount, the same rules as coupons. A free-interview kind isn't offered for referral codes (nothing is paid, so there's no commission). *owner* Commission is a **percentage only** (no fixed ₹ per sale). |
| F6 | *owner* Conditions per code, the same options as coupons: which plans, monthly or yearly, new / renewal / upgrade, first plan payment only, who can use it (anyone / new users only), total uses, uses per person, start and end dates, minimum order. |
| F7 | Referral codes and coupon codes share one name space (no coupon and referral code can have the same name), and the same "Have a code?" box takes either. One code per order: a referral code doesn't stack with a coupon. |
| F8 | A partner can't use their own code (matched on the email of the signed-in account). |

### Money

| # | Decision |
|---|---|
| F9 | *owner* The buyer's discount works exactly like a coupon: it comes off the price as shown, on top of the level or package discount, GST worked out on what's left, every paid order at least ₹1. |
| F10 | *owner* Commission = the code's commission % for that target × **what the buyer actually paid after the referral discount, before GST** (the order's taxable value). Rounded down to the paisa. |
| F11 | *owner* A partner earns **only when their code is used** on that order. A later renewal without the code earns nothing. |
| F12 | Commission is created when the payment is confirmed, in the payment's own transaction, so a sale and its commission can never disagree. |
| F13 | *owner* Commission starts **Pending** and becomes **Available** after a hold period, which leaves time to catch a disputed or reversed payment. The hold is **set per partner** (on the partner's profile), starting from the default in Settings → Referrals (7 days). A partner's hold applies to commission earned after it's changed. |
| F14 | Admin can **reverse** a commission (a chargeback, a fraudulent order) with a reason of at least 10 characters while it's pending or available; a reversal is a record, nothing is deleted. |
| F15 | A test-mode payment never earns money. It is still recorded and shows to admin and the partner as a "Test payment" sale, but it stays out of every total, chart, payout and statement. |

### Wallet and payouts

| # | Decision |
|---|---|
| F16 | The wallet is a ledger: every commission, reversal and payout is a row, and the balances are added up from it. Nothing in it is ever changed or deleted. |
| F17 | Balances shown everywhere: **Earned** (all commission not reversed), **Pending**, **Available**, **Paid**. |
| F18 | *owner* Payouts are made outside the app (bank transfer or UPI). Admin records one with the amount, date, method and a reference (UTR or similar), up to the Available balance. *owner* The partner list is searchable and shows everyone with their available amount. *owner* An optional transfer proof (image, up to 1 MB; dropped, pasted or chosen) is saved with it, or added later; admins only. |
| F19 | Recording a payout emails the partner (through Email templates). |
| F20 | No bank account numbers or UPI IDs are stored in the app; admin keeps those wherever they pay from. (Keeps sensitive financial data out of the app.) |

### What the partner sees *owner: "income line, graphs, buyers' names (only, no contact), purchase details, commission per transaction, totals, payouts"*

| # | Decision |
|---|---|
| F21 | *owner* A **private link** per partner (`/influencer/r/<token>`): no sign-in needed. The token is long and random, admin can **reissue** it (the old link stops working) or turn it off, and it expires after a set time (default 180 days; reissue to renew). The page is never indexed by search engines. |
| F22 | *owner* A **sign-in** at `/influencer`, separate from the job-seeker and admin sign-ins (its own session, like the admin panel): email + password, set through an invite email admin sends. Signed in, they see the same dashboard as the link. |
| F23 | The partner dashboard (both ways in), *owner* laid out as their profile like admin's (F28): photo, what they do, links, earnings and the code to share on top, then tabs for sales with charts, codes and payouts. The private link shows the photo but never their email, and nothing can be changed from it. *owner* While the partner is paused or ended, or the program is off, it says their codes don't work and hides the copy buttons. It has: stat boxes (sales, revenue brought in, commission earned, pending, available, paid), a date range with filters (code, plans / packages / single interviews), charts (commission over time, sales by target, top codes), the **sales table** and the **payouts table**. |
| F24 | *owner* Sales table: date, buyer's name, what was bought (plan name and billing, package name, or interview level and length), code, price before the code, discount, amount paid before GST, commission %, commission, its status (pending / available / paid / reversed). No email, phone or any other contact detail. |
| F25 | *owner* Buyer names shown as **first name and last initial** ("Priya S."). |
| F26 | Extras: each code's own numbers (uses left, ends on); a "copy my link" for each code (the `?code=` link); the next date pending money becomes available; the payout history with references. *owner* A **monthly statement email**, sent only to partners who earned commission that month. |

### Admin

| # | Decision |
|---|---|
| F27 | **Sales → Referrals**, tabs: **Partners** (table: name, codes, sales, revenue, earned, pending, available, paid, status), **Codes** (every referral code, like the coupons Codes tab), **Payouts** (every payout, with "Record payout"), **Analytics** (like Coupons Analytics, plus commission). |
| F28 | *owner* A partner's page laid out as a profile: photo, name, what they do, contacts and links on top; then the money available with how it splits, and dashboard access; then tabs for sales (with charts of the filtered sales under the table), codes and payouts. Also the private link (copy, reissue, turn off) and "Send sign-in invite". |
| F29 | The referral code modal: the coupon modal with three target sections (plans / packages / single interviews), each with its discount and commission, plus the partner it belongs to. Live summary as for coupons. |
| F30 | *owner* **Settings → Referrals** (the influencer master settings): the default hold period for new partners (7 days) and the private link's lifetime (days). Each partner's own hold is on their profile (F13). |
| F31 | The usual table rules: filters, 7 days by default, multi-select, export, pagination (data table rule). |

### Records, privacy, email

| # | Decision |
|---|---|
| F32 | Referral orders are coupon-style orders (they carry the code and discount; the invoice has the "Discount (CODE)" line). The buyer never sees anything about commission. |
| F33 | The Privacy Policy gains a line: when you use a referral code, the person who owns it sees your name (as F25) and what you bought, never your contact details. |
| F34 | New automatic emails, all in Email templates: partner sign-in invite, payout recorded, monthly statement (F26). |
| F35 | Commission and payouts are money records: never deleted (database guard, as for coupon uses). The partner's sign-in attempts and link visits are logs under Data retention. |

---

## 2. Screens

- Admin **Sales → Referrals** (F27): Partners, Codes, Payouts, Analytics tabs; partner page (F28);
  code modal (F29); Record payout dialog; Reverse commission dialog.
- Admin **Settings → Referrals** (F30).
- Partner **`/influencer`** sign-in, set-password and forgot-password pages (F22).
- Partner **dashboard** (F23–F26), the same page behind the private link and the sign-in.
- User checkout: no change beyond the code box already built (it takes referral codes too).

Mobile-first throughout (375 px and 768 px, no sideways scrolling, 44 px touch targets).

---

## 3. Data (proposed; needs approval: new tables and a change to coupons)

- `referral_partners`: name, email, phone, links, note, status, link token hash, link expires at,
  created by and at.
- A separate partner sign-in, as the admin panel has its own (its own user and session tables, cookie
  prefix and `/api/partner-auth`).
- Referral codes: reuse `coupons` with a `partner_id` and per-target discount and commission columns
  (one place for codes keeps names unique and checkout unchanged). The existing coupon columns keep
  working for plain coupons.
- `referral_commissions`: the code's use (coupon_redemptions row), the order, the partner, target,
  base amount (taxable value), percent, commission, status (pending / available / paid / reversed),
  available from, reversed at / by / reason, payout id.
- `referral_payouts`: partner, amount, paid on, method, reference, note, recorded by.
- `referral_config`: hold days, link lifetime days.
- Never-delete guards on commissions and payouts.

---

## 4. Build plan (UI first, per `CLAUDE.md`)

1. **Screens on sample data:** admin Referrals (all tabs, partner page, code modal, payout and reverse
   dialogs), Settings → Referrals, the partner dashboard and the `/influencer` sign-in pages.
2. **Data:** the migration above, matched to what the screens needed.
3. **Wiring:** the partner sign-in and private link, referral codes at checkout (shared with coupons),
   commission on payment, the hold turning pending into available (daily job), payouts and
   reversals, emails, privacy line.
4. **Checks:** a check script (commission maths, GST excluded, test mode, self-use, holds, reversal,
   payouts never above available, the link's token, expiry and reissue, partner sees only their own
   data and no contact details, admin-only actions), the knowledge base article and a guide for
   partners. **Done December 12, 2026:** scripts/security/referrals-checks.mts (in the release
   check), docs/knowledge-base/plans/referrals.md, and the guide as a Help tab on the partner
   dashboard, because How-to guides are behind the job-seeker sign-in.

Each step ends with an owner checkpoint.

---

## 5. What this is not

- No automatic payouts (Razorpay Payouts needs its own account, KYC and bank details).
- No partner self sign-up, no multi-level referrals, no earnings on purchases without the code (F11).

---

## 6. Answers (owner, December 10, 2026)

1. **Buyer names:** first name and last initial (F25).
2. **Tax on commission (TDS, PAN):** handled outside the app. The app records payouts gross and stores no PAN.
3. **Commission:** percentage only (F5).
4. **Hold:** 7 days by default, set per partner on their profile, the default in Settings → Referrals (F13, F30).
5. **Monthly statement email:** yes, only to partners who earned commission that month (F26).

Nothing else is open. Building starts with step 1 of section 4.
