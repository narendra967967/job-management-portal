---
title: How long logs and history are kept
category: Settings and data
summary: Admin Settings → Data retention sets how many days each kind of log is kept, and the daily cron job deletes anything older. It also removes abandoned sign-ups. Leads are never removed by this.
keywords: retention, data retention, delete logs, how long, notifications, email log, processed ledger, conversations, history, mock interview events, unconfirmed sign-ups, abandoned sign-ups, never confirmed, delete unverified accounts, inbound email log
---

**Admin Settings → Data retention** sets a window in days for each kind of log. The daily cron job deletes anything older. Leads themselves are never removed by this, only by the user, or by Lead retention when it's switched on. Orders and invoices are never removed at all, by this or anything else: tax law needs them, and the database refuses to delete them.

| Type | What it is | Default | Allowed |
|---|---|---|---|
| Forwarded email log | Every forwarded email, metadata only | 30 | 1 to 365 |
| Ingestion issues | Users' list of alerts that couldn't be read | 30 | 7 to 365 |
| Processed-email ledger | Stops one email being read twice | 180 | 60 to 730 |
| Lead purge history | Record of leads removed by Lead retention | 365 | 30 to 1095 |
| Notifications | The bell, read or not | 90 | 7 to 365 |
| Automatic move history | Why the system moved a lead, on its card and Timeline | 365 | 90 to 1095 |
| Knowledge base conversations | Admins' chats with the agent, from the last message | 60 | 7 to 365 |
| Broadcast email lists | Who each broadcast was emailed to and whether it arrived. Only finished or canceled broadcasts; the totals on the broadcast stay | 90 | 30 to 365 |
| Sent emails | Every email the app sent, shown in Monitoring → Sent emails. No content | 30 | 7 to 365 |
| AI interview event logs | What happened during each mock interview, shown in Mock interviews → AI interview sessions. The interview and its report stay | 365 | 90 to 1095 |
| AI usage log | One line per AI call, shown in Monitoring → AI usage. Never the prompt or the answer. Users' monthly AI limits are counted from it | 180 | 35 to 730 |
| Wrong password sign-ins | Each wrong password for an email on the user and partner sign-ins, with the address scrambled. Only the last 15 minutes pause sign-in | 7 | 1 to 90 |
| Unconfirmed sign-ups | Accounts, not logs: see below | 30 | 7 to 365, or 0 for off |

Two have reasons behind their limits:

- **Processed-email ledger** stays at least 60 days, so an alert re-sent by a job site isn't read again as new.
- **Automatic move history** keeps moves a user undid for as long as the lead exists, because they're what stops that rule acting on the lead again.

## Unconfirmed sign-ups

This one removes whole accounts, so it's deliberately narrow. The daily job deletes an account only when **every** one of these is true:

1. It was made on the **sign-up page**, on or after December 5, 2026. Accounts that existed before then, accounts made in admin **Users**, and seeded accounts are never touched.
2. It's a customer account, never an admin.
3. Its email was **never confirmed**.
4. It **never signed in**: no last-login time and no sign-in session on record.
5. It was made at least the set number of days ago (default 30).
6. It owns nothing: no leads, résumés, orders, invoices, support tickets or mock interviews.

Not signing in for a while is never enough on its own. Anyone who confirmed their email or signed in even once can't match rules 3 and 4, however long they've been away. The rules are checked inside the delete itself, so someone who confirms at the very moment the job runs is safe. Nothing about a removed account is kept, not even the email, which frees it for the real owner to sign up again; the daily job only records how many went (Daily cleanup in job runs). Set it to **0** to switch it off. Abandoned sign-ups from before December 5, 2026 stay; remove them by hand in **Users**, where they show *not verified*.

Plan reminder emails (before and after a plan ends) also skip unconfirmed addresses, since they may be typos or someone else's inbox and bounces hurt the email service's reputation.

The Privacy page states these periods, read from the same settings, so changing a window updates it automatically. Unconfirmed sign-ups appear there too, and drop out of it while the setting is 0. Expired one-time codes are always deleted and have no setting.
