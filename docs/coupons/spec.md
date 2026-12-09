# Coupons and discounts: spec

Status: **draft for the owner's review, December 9, 2026.** Nothing is built. Decisions marked *owner*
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
| C2 | *owner* Three kinds of code: **percentage off** (e.g. 20%), **fixed amount off** (e.g. ₹100), and **free AI interview**. |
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
| C12 | *owner* Who: **anyone with the code**, **specific people** (a list of emails), or **new users only** (people who have never paid). Specific people and new users can be combined with the other limits. |
| C13 | *owner* Optional limits per code: **total uses**, **uses per person** (default 1), **start and end dates**, **minimum order amount**. |
| C14 | A use counts when the payment succeeds (or the free interview is booked). While someone is in checkout, their use is **held for 30 minutes** so the last use of a limited code can't be sold twice; a failed or closed payment releases it. |
| C15 | A code can be **paused** at any time without deleting it; a code that has been used is never deleted (it's on orders and invoices), only paused or ended. |

### Entering a code

| # | Decision |
|---|---|
| C16 | *owner* Only **inside the app, at checkout**: a "Have a code?" box on the plan checkout, the AI interview booking form (when it would be paid) and the package buy dialog. |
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
- `payment_orders` gains coupon id, code, price before the code and amount off.
- `ai_interviews.coverage` gains `coupon` (a free interview from a code), linked to its redemption.
- The invoice data gains a discount line; the invoice template version goes up by one, so older
  invoices keep printing exactly as issued.

---

## 4. Build plan (UI first, per `CLAUDE.md`)

1. **Screens on sample data:** admin list, code modal, uses; user code boxes on the three checkouts.
2. **Data:** the migration above, matched to what the screens turned out to need.
3. **Wiring:** checking codes on the server, holds and uses, prices and GST, Razorpay amounts,
   invoices and emails, free interview bookings, admin reports.
4. **Checks:** a check script (every limit, stacking, the ₹1 floor, GST on the discounted price,
   holds released, no double use under load, free interview only when it would be paid, guessing
   limit, user scoping, admin-only actions), the knowledge base article and a How-to guide section.

Each step ends with an owner checkpoint.

---

## 5. Still open

1. **Fixed amount off on plans:** fine as is, or percentage only for plans? (Fixed amounts on a
   yearly plan can be small; on a monthly one, large.)
2. **New users only:** "never paid before" (recommended) or "signed up within N days"?
3. **Showing codes on the pricing page later** (C17 keeps them out): leave for a later release?
