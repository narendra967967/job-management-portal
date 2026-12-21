---
title: Coupons & discounts (discount codes)
category: Plans and billing
summary: Admins make discount codes in Sales → Coupons & discounts: a percentage or fixed amount off plans, AI interviews and packages, or one free AI interview. People type them in "Have a code?" at checkout, and the server works out the price.
keywords: coupon, promo code, voucher, discount code, referral, free interview code, offer, LAUNCH20, code not working, invalid code, turned off in settings, coupon settings, code link
status: published
---

Codes live in **Sales → Coupons & discounts**. The page has two tabs: **Codes**, the list you
manage, and **Analytics**, every time a code was used.

## What a code can do

Pick one of three kinds when you make it with **New code**:

| Kind | What it does |
|---|---|
| Percentage off | 1% to 99% off, with an optional "Most it takes off" cap in rupees |
| Fixed amount off | ₹1 to ₹1,00,000 off the price shown |
| Free AI interview | Books one AI mock interview of a set level and length, with no payment |

Percentage and fixed amount codes can work on plans, AI mock interviews and AI interview
packages, in any mix. For plans you can narrow it further: which plans (none picked means any
paid plan), monthly or yearly billing, and which payments (New plan, Renewal, Upgrade).
**First plan payment only** means the person has never paid for a plan before.

A code comes off the price people would otherwise pay, so it stacks on top of the level
discount on a single interview and the package discount on a package. Every paid order must
still come to at least ₹1. A code that would take it lower is refused for that order. Only a
free AI interview code makes something free.

**Watch for losses.** While you fill in a code, its window lists any AI interview or package it would sell at a loss, with how much. It counts the gateway fee and the most the AI and the voice can cost. It doesn't stop you saving, in case you mean it.

## Who can use it, and how often

**Anyone with the code**, **Specific people** (a list of up to 500 emails; they must be signed
in with one of them), or **New users only**, meaning people who have never paid for anything.

The limits are all optional: total uses, uses per person (1 by default), start and end dates,
and a minimum order. Dates can't be set in the past. A code that's already running keeps its
own start date when you edit it.

## How the code behaves at checkout

The "Have a code?" box sits on the plan checkout, the AI interview booking form and the package
buy dialog. The server works out the price itself and checks the code against it, then shows
the new price or a plain reason it was refused (ended, used up, already used by you, not for
this plan, below the minimum order, and so on).

When someone presses Pay, one use is **held** while they're in Razorpay, for 30 minutes unless
Settings says otherwise. That's
what stops the last use of a limited code being sold twice. A failed or closed payment gives
the use back. A successful payment counts it. If two people race for the last use, only one
gets it; the other sees "That code has been used up."

A free AI interview code is only taken when the booking would otherwise be paid. If the plan
or a package credit already covers that interview, the form says the code stays unused, and
they keep it for later.

People who try codes that don't exist get stopped after 10 in an hour (also a setting). Every
code that doesn't exist counts, wherever it was tried: the "Have a code?" box, checkout or the
booking form, Apply pressed or not, and many sent at the same moment are counted one by one
(since December 21, 2026). Codes that exist but don't apply don't count, so a code filled in
from a link that's real never stops anyone.

## Links that carry a code

**Copy checkout link** in a code's row menu gives a link like
`/settings?tab=plan&code=LAUNCH20`. A `?code=` on any page of the site works the same way, so a
link to the homepage does too.

The browser keeps the code in a small cookie for 7 days, or the number of days set in Settings.
That covers someone who clicks a link, signs up, and opens the verification email in a new tab:
the code is still there when they reach checkout. It's only on that browser, though. Opening the
link on a laptop and paying on a phone means typing the code. Once a payment (or a free
interview booking) uses the code, the saved copy is cleared, and removing the code from the box
clears it too. A newer link replaces an older one.

Codes are never shown on the public pages, and the public prices never change.

## Turning codes off or limiting them

**Settings → Coupons & discounts** holds the switches that sit above every code. They work on
codes that already exist too, at the moment someone applies one, so nobody has to pause codes
one by one.

| Setting | What it does |
|---|---|
| Coupon codes | Off refuses every coupon code at checkout. Referral codes have their own switch in Settings → Referrals. |
| Coupon codes work on | Untick plans, single AI interviews or packages to refuse coupon codes there. |
| Free AI interview codes | Off refuses every free interview code. |
| Largest discount, % of the price | No code takes off more than this share. A code set higher is cut down to it. 99 means no limit. |
| Largest discount per order, ₹ | A rupee ceiling on any one order. Empty means no limit. |
| Codes in links | Off stops links filling in a code and forgets saved ones. Typing still works. |
| Remember a link's code for, days | 1 to 30. |
| Hold a code while paying, minutes | 10 to 120. |
| Wrong codes allowed per hour | 3 to 50, per person. |

The two "Largest discount" limits cover referral codes as well, since both kinds go through the
same box. When a limit cuts a code down, the buyer sees the smaller amount, like "₹150 off",
instead of the code's own wording, and the invoice shows what was actually taken off.

When no kind of code can work in a place, the "Have a code?" box isn't shown there at all.
The Codes list says when coupon codes are off, or off somewhere, and a code that a limit cuts
down has a note under its value.

## Making a free interview for one person

From a support ticket, press **Free interview code** under the requester's name. From
Customers → Users, it's in the row menu. Either way the code modal opens set up as a free AI
interview, one use, for that person's email only. Pick the level and length, then save. Send
them the code yourself; nothing is emailed automatically.

## Editing, pausing and ending

Once a code has been used (or is held in someone's checkout), its name and what it takes off
are locked, because they're printed on orders and invoices. Make a new code instead. You can
still change who can use it, the limits and the dates.

**Pause** stops a code without ending it, and **Resume** brings it back. **End now** stops it
for good. Codes are never deleted, and neither are their uses: they're payment records.

## Where the discount shows up

The order keeps the code, the price before it and the amount taken off. The invoice prints
the line at its value before the code, then **Discount (CODE)**, then the taxable value after
it. Invoices issued before codes existed print exactly as they did. The payment email, the
person's Orders & payments and the admin order details all show the code and the discount.
A free interview booked with a code has no order and no invoice; it shows as **Free with a
code** in their bookings and in AI interview sessions.

## Analytics

The Analytics tab works like Orders & payments: a date range (last 7 days to start), filters
for code, kind, what it was used on, result, who it was for and live or test payments, stat
boxes, a table you can export, and charts under it in three groups (money, use, customers).
**See uses** on a code opens Analytics filtered to it.

"Held" in the table means someone is in checkout right now. A hold that ran out without a
payment shows as released.

The list of codes people typed is kept for the days set in **Settings → Data retention →
Discount codes typed** (90 by default, at least 2). The uses themselves are kept for good.

## When someone says their code doesn't work

Ask for the exact code and what they were buying. The box tells them the reason. If it says
codes aren't available right now, or don't work on what they're buying, that's Settings →
Coupons & discounts (or Settings → Referrals for a referral code), not the code. Otherwise the
common ones are a code made for something else (a plans-only code on a package), first plan
payment only after an earlier plan payment, or a per-person limit they've already used. If they
hit the guessing limit, they can try again after an hour.
