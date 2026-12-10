# Coupons and discounts: spec

Status: **built, December 10, 2026.** Steps 1–4 done: screens, data (migration 0086), server wiring, checks (scripts/security/coupons-checks.mts, in the release check), the knowledge base article and the Account guide section. Decisions marked *owner*
were made by the owner on December 9, 2026 (or November 29 for the free-interview idea); the rest are
recommendations in this spec. Section 5 lists what's still open. The rules in `CLAUDE.md` win over this.

Today every price is fixed: plans have their monthly and yearly prices, an AI mock interview is the
level's rate × the length less the level's discount, and an AI interview package is its list price less
the package discount. Coupons let admin give people a lower price with a code, for marketing and for
support cases, without touching those prices.

---

## 1. Decisions

### What a code can do

| # | Decision |
|---|---|
| C1 | *owner* A code can discount **plans**, **AI mock interviews** and **AI interview packages**. Each code picks which of the three it works on. |
| C2 | *owner* Three kinds of code: **percentage off** (e.g. 20%), **fixed amount off** (e.g. ₹100), and **free AI interview**. Percentage and fixed amount both work on plans too (*owner*). |
| C3 | A percentage code can have an optional **cap** ("20% off, up to ₹200"). |
| C4 | *owner* A **free AI interview** code is for one fixed **level and length** (e.g. Medium · 30 min), like a package credit. It books that interview at no charge, with no payment at all. |
| C5 | *owner* Codes apply **on top of** existing discounts: the level discount on a single interview, the package discount on a package. The code comes off the price the person would otherwise pay. |
| C6 | One code per order. |
| C7 | A paid order must still come to at least ₹1 after the code (Razorpay's minimum). A code that would take an order below that is refused for that order, with a clear message. Only a free AI interview code makes something free. |
| C8 | The discount comes off the price **before GST is worked out**, so GST is charged on the discounted price, as GST requires. |

### Plans (the code editor's options) *owner: "most options, as per selection made"*

| # | Decision |
|---|---|
| C9 | For plans, a code can be limited to **which plans** (any, or a list), **which billing** (monthly, yearly or both), and **which payments**: new plan, renewal, upgrade (any combination). |
| C10 | A **First payment only** box: the code works only on someone's first plan payment ever. |
| C11 | An upgrade keeps today's rule (the unused value of the old plan becomes extra days); the code only lowers the price paid. |

### Who can use it and how often

| # | Decision |
|---|---|
| C12 | *owner* Who: **anyone with the code**, **specific people** (a list of emails), or **new users only**, meaning people who have **never paid** for anything (*owner*). Specific people and new users can be combined with the other limits. |
| C13 | *owner* Optional limits per code: **total uses**, **uses per person** (default 1), **start and end dates**, **minimum order amount**. |
| C14 | A use counts when the payment succeeds (or the free interview is booked). While someone is in checkout, their use is **held for 30 minutes** so the last use of a limited code can't be sold twice; a failed or closed payment releases it. |
| C15 | A code can be **paused** at any time without deleting it; a code that has been used is never deleted (it's on orders and invoices), only paused or ended. |

### Entering a code

| # | Decision |
|---|---|
| C16 | *owner* Only **inside the app, at checkout**, now and later (no codes or discounted prices on the public pages): a "Have a code?" box on the plan checkout, the AI interview booking form (when it would be paid) and the package buy dialog. |
| C17 | Links can carry a code (`?code=LAUNCH20`): it's kept for the visit and filled in at checkout, so marketing emails and posts can link straight to it. The public pages don't show discounted prices. |
| C18 | The box says plainly why a code doesn't work: expired, not started yet, used up, already used by you, only for new users, not for this plan, below the minimum order, and so on. |
| C19 | A free AI interview code is only taken when the booking would otherwise be **paid**. If the plan or a package credit already covers it, the form says so and the code stays unused for later. |
| C20 | Codes are case-insensitive, 3 to 30 letters, digits or hyphens. To stop guessing, a person can try 10 wrong codes an hour. |

### Money, invoices and records

| # | Decision |
|---|---|
| C21 | The order keeps the code, the price before the code and the amount taken off. The **invoice** shows the price, a "Discount (CODE)" line, and the taxable value after it. |
| C22 | The buyer's Orders & payments and the payment email show the discount. |
| C23 | A free AI interview booked with a code has no order and no invoice (no money moved). It's recorded as a code use, shows as "Free with a code" in the bookings list, and in admin AI interview sessions. |
| C24 | Uses are money records: never deleted. |

### Admin

| # | Decision |
|---|---|
| C25 | **Sales → Coupons & discounts**: every code with its kind, value, what it works on, uses (and limit), status (Active, Scheduled, Ended, Paused, Used up) and the money it brought in and gave away; filter boxes by status; the usual table rules. |
| C26 | *owner* A **modal** to create and edit a code with all the options above, and a live summary of what the code will do ("20% off yearly Pro, up to ₹200, first payment only, 100 uses, until March 31, 2027"). |
| C27 | Per code: a **uses** list (who, when, which order or interview, amount off). |
| C28 | **Make a free interview code for one person** from a support ticket or a user's record: prefilled as a free AI interview code, one use, that person's email only. |
| C29 | Orders & payments: the details window shows the code and discount; the charts' money stays the amount actually paid. |

### Analytics *owner: "same as Orders & payments": filters, table, graphs and charts*

| # | Decision |
|---|---|
| C30 | The Coupons & discounts page has two parts: **Codes** (the list of codes, C25) and **Analytics** (every use), as tabs. |
| C31 | Analytics filters, in one row: date range (required, last 7 days by default), code, kind (percentage, fixed amount, free interview), used on (plans, AI mock interviews, AI interview packages), result (used, held, released), audience, test or live payments, and a search by name, email or code. |
| C32 | Stat boxes that filter, like the other admin tables: uses, people, revenue with codes, discount given, free interviews given. |
| C33 | A **uses table** (who, when, code, used on, price before the code, amount off, paid, order or interview, invoice) with multi-select, export and pagination (data table rule). |
| C34 | **Charts** under the table, drawn from exactly what the filters select, grouped by how often they're used, each with a legend, values on hover or tap and a table view (same building blocks as Orders & payments): |
| | **Money**: (1) revenue and discount over time (what people paid and what the codes took off, per day, week or month); (2) top codes by revenue, with the discount each gave; (3) revenue by what codes were used on (plans, AI mock interviews, packages). |
| | **Use**: (4) uses over time, by code (the top 3 and the rest as Other); (5) codes tried vs accepted, and why codes were refused (expired, used up, not for this plan, below the minimum, guessed wrong); (6) free AI interviews given over time. |
| | **Customers**: (7) first-time payers vs returning people using codes; (8) uses by audience (anyone, specific people, new users). |
| C35 | Every code typed at checkout is logged (code, person, result, when) so chart (5) and the guessing limit (C20) have data. The log follows Settings → Data retention like the other logs (default 90 days); the uses themselves are money records and are never deleted. |
| C36 | Per code, the uses list (C27) opens Analytics filtered to that code. |

---

## 2. Screens

### Admin
- **Sales → Coupons & discounts** (list, C25), **code modal** (C26), **uses** for a code (C27).
- **Give a free interview** shortcut from a ticket or user (C28).
- Orders & payments details: code and discount (C29).

### User
- Plan checkout, AI interview booking form, package buy dialog: **Have a code?** box with the price
  updating once a code is accepted, and the reason when it isn't (C16, C18).
- Booking form with a free AI interview code: "Free with a code" instead of the price (C4, C19).
- Orders & payments and the payment email: the discount line (C22).

All of it mobile-first: checked at 375 px and 768 px, no sideways scrolling, 44 px touch targets.

---

## 3. Data (proposed; needs approval because it adds tables and changes payment orders)

- `coupons`: code (unique, case-insensitive), kind (percent / amount / free_interview), value, cap,
  applies_to (plans / ai_interviews / packages), plan ids, billing (monthly / yearly), payment types
  (new / renew / upgrade), first_payment_only, free interview level and length, audience (anyone /
  emails / new users), email list, total limit, per-person limit, starts_at, ends_at, min order, paused,
  note, created by and at.
- `coupon_redemptions`: coupon, user, what it was used on (payment order or interview), amount off,
  status (held / used / released), held until, used at. Never deleted.
- `coupon_attempts`: code typed, user, result (accepted or the reason it was refused), when. A log:
  kept for the days set in Settings → Data retention (C35).
- `payment_orders` gains coupon id, code, price before the code and amount off.
- `ai_interviews.coverage` gains `coupon` (a free interview from a code), linked to its redemption.
- The invoice data gains a discount line; the invoice template version goes up by one, so older
  invoices keep printing exactly as issued.

---

## 4. Build plan (UI first, per `CLAUDE.md`)

1. **Screens on sample data:** admin Codes list, code modal, Analytics (filters, stat boxes, uses table,
   charts); user code boxes on the three checkouts.
2. **Data:** the migration above, matched to what the screens turned out to need.
3. **Wiring:** checking codes on the server, holds and uses, prices and GST, Razorpay amounts,
   invoices and emails, free interview bookings, admin reports.
4. **Checks:** a check script (every limit, stacking, the ₹1 floor, GST on the discounted price,
   holds released, no double use under load, free interview only when it would be paid, guessing
   limit, user scoping, admin-only actions), the knowledge base article and a How-to guide section.

Each step ends with an owner checkpoint.

---

## 5. Answers (owner, December 9, 2026)

1. **Fixed amount off on plans:** yes, both percentage and fixed amount work on plans (C2).
2. **New users only:** people who have never paid (C12).
3. **Where codes are entered:** only at checkout, now and later; nothing on the public pages (C16).
4. **Analytics:** a section like Orders & payments, with filters, a table, and charts (C30–C36).

Nothing else is open. Building starts with step 1 of section 4.
