---
title: Plan limits (leads, résumés, AI actions and tokens) and what happens when a user reaches one
category: Plans and billing
summary: Plans can limit active leads, résumé uploads and AI tokens (a day, and a month or the free plan's total). At the lead limit, new jobs from alerts aren't added; at an AI limit, AI features stop until it resets.
keywords: limit, change plan ai tokens, existing subscribers, active leads, lead limit reached, résumé uploads, ai actions, ai actions included, ai tokens, ai allowance, ai limit reached, used today's ai, free plan ai, unlimited, usage, add with ai
---

Each plan can set these limits, or leave any of them Unlimited:

| Limit | What counts |
|---|---|
| Active leads | Open leads: New, Shortlisted, Applied, Interview and Offer Received. Stale leads count too, because they're still open. Closed and discarded don't |
| Résumé uploads | Résumés stored at once |
| AI tokens per day | Tokens the user's AI features used since midnight (IST) |
| AI tokens per month | Tokens since the 1st of the month (IST). On a free plan this is the total for the whole free access instead, and it never resets |

Users see their usage in **Settings → Plan**. AI shows as a share used, "Today 27% used" and "This month 56% used" ("Free allowance" on a free plan), never as tokens. An unlimited limit shows "Unlimited".

## AI tokens

Every AI call reports the tokens it read and wrote; both count, as one number. Only the user's own AI features count: job summaries, fit scores, outreach drafts, salary insight, the résumé check, reading forwarded alerts, Add with AI, contact parsing, interview topic suggestions and testing a custom prompt. Mock interviews are paid separately and don't count, and neither does admin AI.

Yearly plans get the same allowance each month as monthly plans. A call is allowed while the user is under both limits, so the call that crosses one still finishes; the next one is refused with:

| Limit reached | What the user sees |
|---|---|
| Today's | "You've used today's AI allowance. It resets at midnight, or upgrade your plan for more." |
| This month's | "You've used this month's AI allowance. It resets on the 1st, or upgrade your plan for more." |
| The free plan's total | "You've used the AI included with the free plan. Upgrade to keep using AI features." |

A forwarded alert waiting for AI when the limit is reached isn't read; its line in the email log says why and asks the user to forward it again later. Add with AI shows the message before the user starts, and says so from 80% used.

A user's AI limits are copied from the plan when they buy it, renew it, sign up on it or an admin gives it to them. Editing a plan's AI tokens later reaches only those new purchases: people already on the plan keep the limits they bought until their term ends, and get the new ones when they renew. Accounts set up before this existed have no copy yet and follow the plan's current limits until their next purchase. Renewing early takes the new limits right away, not when the new term starts. An admin's "Renew" by days on the Users page isn't a purchase, so it keeps the limits the user has.

In the plan editor, each token field shows what it costs: the most a user could spend in AI a day, and at full use a month (or the free total), with the share of the price after GST and fees. The rate comes from the last 30 days of real AI usage, or an estimate of ₹15 per million tokens until there are enough calls. Buyers never see tokens: the pricing page shows "About N AI actions a month" (or "included" on the free plan), worked out from the monthly limit and the average tokens of a real action.

## At the active-lead limit

- Adding a lead by hand is blocked with "Your plan allows N active leads. Archive leads you're done with, or upgrade your plan for unlimited leads."
- New jobs from forwarded alerts aren't added. Alerts for jobs the user already has still refresh them.
- The user gets a "Lead limit reached" notification, at most once a day.

At the résumé limit, uploading another says "Your plan allows N résumés. Delete one first, or upgrade your plan to add more."

Closing or discarding leads frees room right away, and so do the automatic cleanup rules.
