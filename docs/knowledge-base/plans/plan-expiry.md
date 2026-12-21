---
title: What happens when a user's plan expires
category: Plans and billing
summary: When a plan expires the user can still sign in, in limited mode. Lead management locks; Upgrade Plan, Help & support, guides, Settings (Help and Account only) and Mock interviews stay open until they buy a plan or an admin renews it.
keywords: plan expired, renew, renewal page, expiry, access days, free trial, extend plan, limited mode, locked menus, upgrade plan
---

Every user has a plan and, usually, an expiry date. New users start on the default free plan, and their expiry is set from its **Free access duration (days)**. 0 means it never expires, and admin Users shows that as "Never". Changing a user's plan resets the expiry from the new plan.

The free trial is once only. Users can't pick a free plan for themselves, so after the trial the only ways forward are paying for a plan or an admin extending it in Users.

## Limited mode

The day the expiry passes, the user can still sign in, but everything under **Lead management** is locked, Resume ATS reports included. The **Lead management** button itself opens Upgrade Plan. The lock isn't just the menu: any way into a locked page, by its address or by a link inside the app, sends them to Upgrade Plan, and actions like adding a lead or using AI are refused on the server.

What stays open:

- **Upgrade Plan**, which lists every paid plan
- Help & support and the guides
- Settings, showing only the Help and Account tabs
- **Mock interviews**, which stays open whatever the plan
- Orders & payments, so invoices can still be downloaded

The Upgrade Plan page is headed "Your plan has ended" and tells them their leads, contacts and settings are safe. Nothing is deleted while a user is in limited mode.

New leads stop too. Forwarded job alerts are still accepted, so Gmail doesn't start bouncing them, but they show as **Paused** in the Email log and aren't read. Gmail sync skips the user. The moment they're on a plan again it all restarts: forwarded alerts are read as they arrive, and Gmail sync carries on from where it stopped, reaching back no further than their lookback window, so a long gap doesn't flood them with old alerts. The same pause applies to a deactivated account.

## Getting them back in

If online payment is on (see "How online plan payments work"), the user picks a plan and pays, and the menus open again as soon as the payment is confirmed. If it's off, each plan offers **Request this plan**, which opens a support ticket. You then renew or switch their plan in admin **Users**, by renewing for a number of days (30 by default) or picking another plan.

The old /renew address still works and forwards to Upgrade Plan.

## Deactivated is different

An admin can also deactivate a user. Deactivated users don't get limited mode. They see a separate page explaining it, with a way to ask an admin to reactivate them, which arrives as a support ticket.

Deactivation takes effect at once, even in a tab they already have open: every page, Mock interviews and Settings included, sends them to that page, and an AI interview under way stops answering, speaking and counting time. They can't book interviews or buy packages either.
