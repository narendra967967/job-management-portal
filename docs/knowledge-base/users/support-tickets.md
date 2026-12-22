---
title: How support tickets work
category: Users and support
summary: Users write in from the help button on every page or Settings → Help & support. Each gets a TKT-0001 style number, and replies show up live in their chat with a notification. Resolving a ticket emails the user the whole conversation.
keywords: ticket, support, help widget, reply, resolve, categories, job site request, account deletion, tkt, priority, feedback, feature request, billing, interview problem
---

Users open a ticket from the **help button** at the bottom right of every page, **Help & support** in the sidebar, or **Settings → Help & support**. Some buttons open one already filled in, such as **Ask us to add it** in the Email log, **Report to support** in Ingestion issues, and **Get help** / **Contact support** on an AI interview that was stopped by a problem. That last one is set to AI mock interviews, names the interview in the subject and puts its reference (the first 8 characters of its id) in the message, so you can find it under Mock interviews → AI interview sessions.

The category picker has eight choices: Question, Bug / problem, Plans, payments & invoices, AI mock interviews, Account, Job site request, Feedback or feature idea, and Other. Under it, a one-line tip says what helps for that kind of request, such as the invoice number for a payment or the day of the interview. "Plans, payments & invoices" was called Billing until November 25, 2026; it's the same category, so older tickets show the new name. Feedback or feature idea keeps suggestions apart from problems, so they can be read together with the filter. A ninth, Account deletion, is created only by the deletion request flow, so users can't pick it.

Both the help widget and Settings → Help & support also link to the **How-to guides**, so people can try a guide before writing in.

To stop floods, a user can open at most 5 tickets an hour and have at most 8 open at once. That holds even when many are sent at the same moment: they're counted one by one (since December 22, 2026).

## Answering

Tickets arrive in admin **Customers → Support tickets**, with counts by status and a table you can filter and act on in bulk. Each ticket has a number like **TKT-0042**, which both sides see.

Conversations are live in both directions. A reply appears in the other person's open chat without a reload, with sent, delivered and read ticks. An admin reply also creates a notification for the user, but doesn't email them. After they send a request, the app tells them the same: the reply will be in Help & support, and the bell will say so.

## Statuses

| Status | Meaning |
|---|---|
| Open | Waiting for us |
| In progress | Being worked on |
| Resolved | Done. The user is emailed the full conversation, and can't reply any more; they raise a new request instead |

Admin replies and the user's messages are rich text, cleaned of anything unsafe when saved.
