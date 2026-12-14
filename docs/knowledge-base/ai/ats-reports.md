---
title: ATS reports (how the check works, limits per plan, failed checks)
category: AI
summary: ATS Check and Report compares a resume with one job and keeps the report. Each plan sets how many, per day, per month or in total. Reports never use AI tokens, and a check that fails doesn't count.
keywords: ats check and report, ats report, ats score, resume check, resume score, ats limit, reports left, used today's ats reports, reports in total, checking stuck, didn't finish, keywords missing, job description upload, old word file, .doc
---

**ATS Check and Report** is the last item in a user's Lead management menu. They pick a saved resume, upload one or paste its text, and compare it with a job: a pasted or uploaded job description, one of their leads, or just a job title. Every check is kept as a report until they delete it.

It replaced the older check under each resume in Settings → Resumes, which needed a finished career profile and kept only one result. That row now shows the resume's newest score and links to the new page.

## How many a plan gives

**Plans & pricing → Edit plan → ATS reports** takes a number and what it counts over:

| Choice | Meaning |
|---|---|
| per day | Starts again at midnight, Indian time |
| per month | Starts again on the 1st, Indian time |
| in total, for the whole plan | On a free plan, once ever. On a paid plan, within one paid term, starting again when they renew |

0 leaves ATS reports out of the plan, and **Unlimited** removes the limit. The pricing page, the plan cards, Settings → Plan and the ATS page all read it from there, so there's nothing else to edit. Unlike AI tokens, a change applies right away to everyone on the plan.

Reports have a count of their own. They don't use AI tokens, and the button limits in Settings → AI don't apply to them. Admin accounts aren't limited.

Deleting a report doesn't give the check back. If it did, the limit would mean nothing.

## How the score is worked out

Six parts add up to 100: keywords and skills (35%), role alignment (20%), standard sections (15%), measurable impact (15%), contact details (10%) and length (5%). The last four are plain checks on the resume's text. The AI lists what the job asks for and how well the person fits the role, and the app works out the score from that. 80 and up is strong, 60 to 79 is decent, and below 60 needs work.

The report never makes up facts about someone. A stronger version of a line has brackets, like [number], wherever their own details belong, and any number the resume doesn't have is replaced with one.

## When a check doesn't finish

A report usually takes 5 to 20 seconds and carries on if the person leaves the page. A number beside the menu item shows reports they haven't opened.

If the AI fails, or the app restarts in the middle, the report says **Didn't finish** within about 5 minutes and the check is given back. **Try again** fills the form in with the same job. If many fail, look at Monitoring → AI usage (the feature is called **ATS report**) and the keys in Settings → AI.

| What they see | What it means |
|---|---|
| We couldn't read the text in this file | Usually a scanned picture. They can paste the text instead |
| This is an old Word file (.doc) | Only PDF and .docx can be read. Saving it again as .docx works |
| A check is already running | One at a time for each person |
| You've used today's ATS reports | Their plan's limit. The message says when they get more |
