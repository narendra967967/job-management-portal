# AI interview packages (buy AI mock interviews in bulk): spec

Status: **steps 1 to 3 built (screens, data, wiring), December 8, 2026. Step 4 (check script, How-to guide section) next.** Decisions marked *owner* were made by
the owner on December 7, 2026; the rest are recommendations in this spec. Section 5 records the answers to
the last open questions. It extends the Interview Preparation spec (`docs/interview-prep/spec.md`), whose rules
still apply, and the project rules in `CLAUDE.md` win over both.

Today an AI mock interview is either covered by the plan's allowance or paid for when it's booked: the
level's per-minute rate × the length, minus that level's discount (list Easy ₹4, Medium ₹5, Hard ₹6 per
minute; launch discounts 25%, 30%, 35%). Packages let a candidate pay once, up front, for several
interviews at a better price, and give admin a way to sell bundles without guessing at the profit.

Scope: **AI interviews only.** *owner* Packages are never for Expert interviews or Lead management, and every
screen says so: they're called **AI interview packages** (menus, titles, buttons, buyer pages).

---

## 1. Decisions

### What's sold

| # | Decision |
|---|---|
| P1 | *owner* A **package** is a bundle of AI interview **types**, each with a count. A type is a **level** (Easy, Medium, Hard) plus a **length** (15, 30, 45 or 60 minutes). Example: 2 × Easy 15 min + 3 × Medium 30 min + 1 × Hard 60 min. |
| P2 | Buying a package gives the buyer one **credit** per interview in it, each tied to its type. |
| P3 | *owner* **Exact match only:** a credit covers one interview of exactly its level and length. A "Medium 30 min" credit can't be used for Easy 15 or Hard 30. |
| P4 | *owner* **No refunds** for unused credits. This is shown on the package and again at checkout, before paying. The existing give-back rule still applies (P20). |
| P5 | *owner* **Validity is set per package by admin** (for example 90 days). Credits expire that many days after purchase. The validity is shown before buying. |
| P6 | Anyone signed in can buy a package, whatever their plan, because Mock interviews is always open (interview spec D4). Packages are on sale only while AI interviews are switched to **Open**. *owner* A package can be bought **any number of times**; there's no purchase limit. |
| P6a | *owner* **Buying happens only inside the signed-in app.** The public AI mock interviews page (`/ai-mock-interviews`) shows **only the packages marked Popular**. Their **Buy** button goes to the in-app purchase page for that package, through the login page first when the visitor isn't signed in (and back to the package after signing in). There's no checkout on the public site. |

### Pricing (admin side)

| # | Decision |
|---|---|
| P7 | *owner* While building a package, admin sees **three prices**, worked out live from the module's current rates: |
| | **1. Actual price:** each type's list rate × minutes × count, added up. |
| | **2. One-by-one price:** the same, using each level's current discount (what a candidate would pay booking them one at a time today). |
| | **3. Package price:** the actual price minus the **package discount %** admin types in. This is what the buyer pays. Rounded to ₹1. |
| P8 | *owner* A **profit section** under the prices shows, for each of the three, the estimated AI cost and the margin in ₹ and %. |
| P9 | The AI cost per minute for each level comes from **real interviews**: the average `ai_cost_paise` per minute of completed AI interviews of that level over the last 30 days. While a level has fewer than 10 such interviews, the section uses an **admin estimate** for that level instead and says so. |
| P10 | The profit section shows two cases **side by side, never one at a time** (*owner*): **worst case** (every interview runs its full length) and **typical** (the average minutes candidates actually use for that length), as a bar chart with a table view. Guardrails use worst case. |
| P11 | The **payment gateway fee** counts as a cost: a setting, default 2.36% (Razorpay's 2% plus GST on it). |
| P12 | *owner* **Guardrails:** a package can't be switched to Active if its price is below worst-case AI cost plus the gateway fee. If the margin is under the **minimum margin %** setting (default 30%), activating asks admin to confirm. |
| P13 | A warning (not a block) when the package price is **higher than the one-by-one price**. That happens whenever the package % is smaller than a level's launch discount, so buying the package would cost more than booking one at a time. |
| P14 | Rates and discounts change. The editor always shows today's numbers, and the package list flags any Active package whose margin or one-by-one comparison has gone wrong since it was saved. |

### What buyers see

| # | Decision |
|---|---|
| P15 | *owner* Each package shows the **actual price struck through**, the **package price**, and the saving against the actual price ("Save 40%"). The one-by-one price isn't shown to buyers. |
| P16 | Each package also shows what's inside (for example "2 × Easy · 15 min"), the validity, and "No refunds" in plain words, plus an optional short description. *owner* The **Popular** badge ships now: admin ticks it per package, and it also decides which packages the public page shows (P6a). |

*Owner confirmed (December 7, 2026):* show "Save X%" against the list price even while launch discounts are
on. The list rates are genuine published prices.

### Using credits

| # | Decision |
|---|---|
| P17 | When booking, Jobtiva uses, in this order: **1. the plan allowance**, **2. a package credit** for that exact type (the one expiring soonest), **3. pay** as today. The booking form says which one it will use before the candidate confirms. |
| P18 | If the candidate has a credit but picks a different level or length, the form says so ("Your credits are for Medium · 30 min") so they can switch. |
| P19 | A booking made with a credit is recorded with coverage **pack**, linked to the credit, and costs nothing at booking. |
| P20 | If an interview fails on our side, the existing **give-back once** rule applies. *Built (December 8, 2026):* admin's Give back makes a new booking of the same interview at no charge, as for every other interview, instead of returning the credit. Same result for the candidate (with the full booking validity, so more than 7 days), and no new fields. |
| P21 | Expired credits can't be used and are kept for reporting. |

### Packages over time

| # | Decision |
|---|---|
| P22 | A package is **Draft** (being built), **Active** (on sale) or **Archived** (off sale). Archiving never touches credits already sold. |
| P23 | **What was sold is frozen.** Each purchase keeps its own copy of the package name, types and counts, prices paid and validity. Editing or archiving the package later doesn't change it. |
| P24 | Active packages can't have their types, counts or discount edited (create a new one instead). Name, description, badge, display order and validity for future sales can still change. |

### Money, invoices and emails

| # | Decision |
|---|---|
| P25 | A purchase is a normal Razorpay payment through the existing checkout and **payment orders** (new order kind `interview_package`), and appears in the buyer's **Orders & payments**. |
| P26 | Each paid purchase gets an **invoice** from the existing invoice system, one line per interview type. It follows the GST on/off switch like every other invoice. Billing details are required before paying, as for all payments. |
| P27 | Emails, all registered in **Engagement → Email templates** (project rule): **purchase confirmation** (what's included, expiry date) and **credits expiring soon** (7 days before, only if credits are left). |

### Admin reporting

| # | Decision |
|---|---|
| P28 | A **Packages** report: packages sold and revenue; credits sold, used, unused and expired; and the money still owed in service (unused, unexpired credits × the price paid per credit). |
| P29 | *owner* Admin can see one buyer's credits in their customer record, and can **add credits by hand** (with a note) for support cases, in this release. Hand-added credits cost nothing and are marked as such. |

---

## 2. Screens

### Admin

- **Mock interviews → Packages** (new): table of packages (name, status, contents, package price, margin %,
  sold, credits unused) with the usual filters, multi-select and Action column (data table rule).
- *owner* **Sales → Package purchases** (new, its own page in the Sales menu, not a tab of Packages): every
  purchase with its credits and status, the sales report figures (P28), and **Give credits** (P29).
- **Package editor** (create and edit): name, description, Popular badge, display order, validity (days),
  the types list (level + length + count, add and remove rows), package discount %, then the **three
  prices** and the **profit section** (P7–P13), with warnings shown beside the numbers they're about.
  Draft / Activate / Archive buttons.
- **Module settings → Packages** (new section): gateway fee %, minimum margin %, the AI cost estimate per
  level used when there's too little real data, and the minimum number of interviews before real costs
  are trusted (default 10).
- **Customer record:** a credits card (package, type, used / left, expiry) with **Add credits**.

### Buyer

- **Mock interviews → Packages** (new page, linked from the AI interviews home and the booking form):
  cards for each Active package (P15–P16) with **Buy**. A link can open one package directly (used by the
  public page, P6a).
- **Public `/ai-mock-interviews` page:** a Packages section with the Popular packages only; **Buy** leads into
  the app (P6a).
- **Checkout:** the existing payment flow, with the package contents, validity and "No refunds" above the
  pay button.
- **My credits:** on the AI interviews home, a small panel listing unused credits by type and expiry.
- *owner* **Menu:** AI interview packages is something to buy, not a practice tool, so it isn't in the
  Practice group. It's a card in the sidebar's **promotions section**, just above Help & support (sidebar
  and phone menu). That section is the one place for upselling: anything promoted later goes there too.
- *owner* **AI interviews home:** a **Buy packages** button beside New interview, and a **Package credits**
  box in the top row (left, of how many bought) that filters the bookings list to the interviews paid
  with credits (the usage history).
- *owner* **Purchases and invoices** are listed in the existing **Orders & payments** (new kind "AI
  interview package"); no separate page.
- **Booking form:** shows what will cover the interview (P17) and the credit nudge (P18).
- **Orders & payments:** package purchases listed with their invoices, like other orders.

All of it mobile-first: checked at 375 px and 768 px, no sideways scrolling, 44 px touch targets.

---

## 3. Data (built December 8, 2026, migration `0085_interview_packages`)

The owner approved the tables on December 7, 2026. Built as proposed, with these additions the screens
turned out to need:

- `interview_packages`: name, description, popular, sort_order, validity_days, discount_percent, status
  (draft / active / archived), **first_activated_at** (set the first time it goes Active; from then its types
  and discount are locked, P24), created/updated by and at.
- `interview_package_items`: package_id, difficulty, duration_min, count. Each type once per package.
- `interview_package_purchases`: user_id plus a **name and email snapshot** (like payment orders),
  package_id, payment_order_id (one purchase per payment), frozen package_name, items, actual / one-by-one /
  paid prices (paise, before GST), validity_days, purchased_at, expires_at, source (`paid` or `admin`),
  added_by and note (an admin purchase must have a note and cost nothing), **expiry_reminder_sent_at** (P27).
- `interview_credits`: purchase_id, user_id, difficulty, duration_min, **its own expires_at** (a give-back
  can extend one credit, P20), **value_paise** (its share of the price paid, for the unused-credit
  liability, P28), used_by_interview_id + used_at (claimed with a guarded update so two bookings can't
  take the same credit), given_back_at.
- `ai_interviews`: coverage gains `pack`, plus `credit_id` (kept after a give-back as the record). A pack
  booking must name its credit and costs nothing.
- `payment_orders`: kind gains **`ai_interview_package`** (the spec said `interview_package`; renamed to
  match the "AI interview packages" naming rule and the Orders & payments kind), plus interview_package_id
  and a **package_snapshot** taken at checkout, which the purchase is made from (P23).
- `mock_interview_config`: package_gateway_fee_percent (2.36), package_min_margin_percent (30),
  package_cost_estimate per level ({Easy: 40, Medium: 60, Hard: 90} paise a minute), package_min_sample (10).
- Retention: purchases and credits are never deleted. As for payment orders, a database trigger refuses
  any delete; deleting an account clears their user_id instead.

---

## 4. Build plan (UI first, per `CLAUDE.md`)

1. **Screens on sample data:** admin Packages list, package editor with live prices and profit, Module
   settings section, buyer Packages page, checkout summary, My credits, booking form changes.
2. **Data:** migration for the tables above, written to match what the screens turned out to need.
3. **Wiring:** pricing and profit from real rates and costs, Razorpay purchase and invoice, credits on
   payment, booking with credits, give-back, expiry, the two emails, admin report, hand-added credits.
4. **Checks:** a check script (prices, guardrails, exact-match use, order of use, no double use when two
   bookings race, frozen purchases, expiry, give-back, user scoping, admin-only actions), plus the
   knowledge base article and a How-to guide section.

Each step ends with an owner checkpoint, as in the interview roadmap.

---

## 5. Answers to the last questions (owner, December 7, 2026)

1. **Purchase limit:** none. A package can be bought again and again (P6).
2. **Popular badge:** now (P16).
3. **Hand-added credits:** now (P29).
4. **Public page:** shows only Popular packages; buying always happens inside the signed-in app, through
   login when needed (P6a).
5. **"Save X%" against the list price:** yes, keep it (P15).

Nothing else is open. Building starts when the owner says go, with step 1 of section 4.
