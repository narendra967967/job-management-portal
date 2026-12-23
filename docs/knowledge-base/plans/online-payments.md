---
title: How online plan payments work
category: Plans and billing
summary: Users pay through Razorpay only when a gateway is on in Settings → Payments and Billing is complete; otherwise plans show "Request this plan". Each payment is confirmed on the server before the plan changes and listed in Orders & payments.
keywords: checkout, razorpay, pay, buy plan, payment failed, payment not showing, request this plan, fallback, receipt, invoice, billing details, orders, webhook, upgrade credit, renew, refund, refund a plan, yearly plan, monthly plan, money back, charged twice, cancel plan, auto renew
---

Two things have to be true before users see a **Pay** button: a gateway is turned on in admin **Settings → Payments**, and admin **Settings → Billing** shows **Ready** (which includes the business State). If either is missing, checkout quietly falls back to **Request this plan**, which opens a support ticket so you can sort the payment out by hand. Settings → Payments warns you when Billing is the thing holding it up.

Razorpay is the only gateway for now.

## Setting up Razorpay

In Settings → Payments, enter the key ID, the key secret and the webhook secret, then **Save changes**. The key ID has to match the mode: rzp_test_ keys in Test, rzp_live_ keys in Live. Changing the key ID or the mode asks for its key secret again, because a secret only works with its own key.

Copy the **Webhook URL** shown on the card into Razorpay's dashboard under Webhooks, with the events payment.captured, payment.failed, order.paid and refund.processed, and use the same webhook secret you saved here. Skipping the webhook is the mistake to avoid: if a user closes the tab right after paying, the webhook is what still gives them their plan.

**Test connection** checks the keys with Razorpay. **Turn on** needs all three values saved. Secrets are stored encrypted and never shown again, only "Saved".

In Test mode nothing is charged, and only Razorpay's test cards and test UPI work. Switch to Live only with live keys.

## What the user sees

In Settings → Plan a user gets **Renew** for their own plan plus only the plans above it. Upgrade Plan shows every paid plan. Picking one opens a summary with the dates and the total, then **Pay** opens Razorpay's window.

What they pay for:

| Situation | What happens |
|---|---|
| Same plan, still running | Renewal. The new term starts when the current one ends, so no days are lost |
| Another plan while a paid one is running | Upgrade. Starts today, and the unused value of the old plan becomes extra days on the new one |
| Expired, or coming from the free trial | Starts today. Free-trial days carry no credit |

**How the unused value is worked out (since December 22, 2026).** Each day left is worth what was paid for it: the order that covers it, before GST and after any discount code, divided by the days it bought (30 for monthly, 365 for yearly). Credit days that came with that order count at the same rate. Days no payment covers, such as days you gave or extended in Users, carry no credit. Only orders since the user last switched into the plan count: if they went Pro → Premium → Pro, the first Pro order's value already moved to Premium, so it doesn't count again. Changing someone's plan in **Users** counts as a switch too: their older payments stop counting toward credit from then on, so move people between plans there only when you mean it. The total is then turned into days of the new plan at its price before GST. So a year of Pro at ₹3,499 with 300 days left, plus a one-month renewal at ₹399, gives 493 days of Premium monthly at ₹199. The checkout shows the same number the payment then gives.

GST follows Billing as it was when the order was created. Each order keeps a copy of those Billing details, so changing Billing later never alters a past payment.

## How a payment is confirmed

The amount is worked out on the server, never taken from the browser. When Razorpay reports success, the server checks the signature, fetches the payment from Razorpay, and only applies the plan if the amount and currency match the order. The checkout window and the webhook both do this, and whichever arrives second changes nothing.

Before the payment window opens, the user needs complete billing details; if they're missing, Pay asks for them first. The invoice is issued the moment the payment is confirmed, and the "Payment received" email carries it as a PDF (more in the invoices article). A user can start at most 10 payments an hour.

## Orders & payments

Admin **Orders & payments** lists every attempt: Paid, Pending (window opened, not paid), Failed (with the reason), and Cancelled (window closed). Paid orders show their invoice number. The details window has **Download invoice**, **Send invoice** and **Resend payment email** for paid orders, plus **Open in Razorpay** and **View user**. Users see their own attempts on their **Orders & payments** page in the sidebar. An order keeps the user's name and email even if the account is deleted later.

Under the table are charts of exactly the orders the filters select, so narrowing the dates, status, plan, payment mode or gateway changes them too. They come in three groups, most used first. **Money**: revenue over time by what was sold (plans, AI mock interviews, AI interview packages), revenue by what was sold, revenue by plan (monthly vs yearly), new vs renewal vs upgrade, and GST collected. **Payment health**: payment outcomes, success rate, why payments fail, and how people pay. **Customers and timing**: paying customers (first-time vs returning, by their first payment ever), average order value, and when people pay by day and time. Money is before GST. Each chart shows values on hover or tap and has a Table view. With Payment mode on All, test payments are included; pick Live to leave them out. Days, weeks or months are picked from the length of the date range.

If a user says they paid but their plan didn't change, find the order here first. A Paid order means the plan was applied. A Pending one with a payment in Razorpay usually means the webhook isn't set up or its secret doesn't match.

## Refunds

The public policy (the /refunds page, linked in the footer and from checkout, and summed up in Terms) is simple: plans don't renew automatically, so there's nothing to cancel, and a plan isn't refundable once it starts. Payment errors are the exception: a double charge, a payment that went through without the plan being applied, or a different amount from the one shown. Those are refunded in full after you check them.

There's no refund button in the app yet. Check the order in **Orders & payments**, then use **Open in Razorpay** and refund it from Razorpay's dashboard. Reply to their ticket once it's sent; banks usually take 5 to 7 working days to show it.

Razorpay then tells the app (the refund.processed webhook event, so tick it in Razorpay's webhook settings). The order stays **Paid** and shows how much was refunded, and the status filter has **Refunded** to list them. Every admin gets a "Payment refunded" email, and the dashboard's Needs attention shows refunds from the last 30 days.

What the user bought keeps running, because a refund can be a goodwill gesture. If they shouldn't keep it, for example a double charge on a renewal, change their plan or end date in admin **Users**, or the booking or package in Mock interviews. On a full refund, a partner commission on that order is taken back by itself if it hasn't been paid out yet. If it has, it stays, and the email says so: settle it with the partner. The invoice isn't changed; a GST credit note is a separate step.
