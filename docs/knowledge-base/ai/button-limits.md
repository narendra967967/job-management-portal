---
title: Limits on AI buttons, such as tests per day and fit scores per job
category: AI
summary: Six AI buttons have their own limits, separate from plan AI tokens, set for Free and paid users in Settings → AI → Button limits. Per day, or per job per week. Only tries that work count.
keywords: no tries left, ai button limit, used today's, reset on monday, rescore limit, prompt test limit, ats check limit, salary estimate limit, draft limit, add with ai limit, misuse, daily limit, weekly limit
---

These stop someone clicking the same AI button over and over. They're on top of the plan's AI token limits, and the admin sets them in **Settings → AI → Button limits**, with one column for Free plans and one for paid plans. A blank box means no limit.

| Button | Period | Starting number |
|---|---|---|
| AI prompts → Compare | per day | 5 |
| Résumé ATS check | per day | 3 |
| Salary insight | per job, per week | 7 |
| Outreach draft | per job, per week | 7 |
| Fit score and rescore | per job, per week | 7, whichever résumé is picked |
| Add with AI (text or screenshot) | per day | 50, both together |

Users see what's left beside each button, for example "3 of 5 left today". At zero the button refuses with a message such as "You've used today's 5 prompt comparisons. Try again tomorrow." or "…They reset on Monday."

- Days start at midnight India time; weeks start Monday at midnight India time.
- Only tries that work are counted. If AI fails, the try comes back.
- Admins aren't limited. Changing a number applies straight away, including to tries already used today.
- **AI prompts → Compare** also needs a plan with custom prompts. One comparison is one try, even though it makes two AI calls.

Job summaries and reading forwarded alerts have no button limit; the plan's token limits cover them. The counting records are deleted after 15 days.
