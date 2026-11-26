---
title: When AI reads a job alert
category: Email forwarding
summary: AI reads an alert only when the site has no built-in reader, or the reader found no jobs, and the user's plan includes AI email reading. It runs on the App AI key in the background and counts toward the user's AI tokens.
keywords: ai read, read alert, ai reads alerts, ai email reading, reading with ai, ai reader failed, ai found no jobs, ai allowance used up, job cap
---

AI steps in only when the built-in route can't: the site has no reader, or its reader found no jobs in the email. Even then, the user's plan needs **AI reads alerts from sites without a built-in reader** switched on, and App AI needs a key in admin Settings → AI. Without either, the email is logged as No jobs found, and the Email log says what would help.

Reading runs on the App AI key, like every user AI feature, and its tokens count toward the user's AI allowance (see Plan limits).

## How it runs

The email is reduced to its text and a numbered list of its links, and queued. The row shows **Reading with AI** until it finishes, usually within moments. A sweep every 5 minutes picks up anything left over. Failed reads are retried up to 3 times, and the queue gives up after 24 hours.

AI picks out jobs and points to them by link number. A job is only kept if its link really appears in the email, so a made-up job can't slip through. Each email is capped at a number of jobs, 20 by default, set in admin Settings → Email intake.

## How it can end

| Result | What the user sees |
|---|---|
| Jobs found | Accepted, with "AI found N, kept M" |
| Nothing usable | AI found no jobs |
| Every App AI key refused or out of credit | AI couldn't read this email at the time |
| Failed after retries | AI couldn't read this email at the time |
| The user's AI allowance was used up | Arrived after your AI allowance was used up |

A refused or out-of-credit key stops right away instead of retrying, since retrying won't fix it; admins get the "AI not working" alert. The user is told to forward the alert again a little later, or once their allowance resets.
