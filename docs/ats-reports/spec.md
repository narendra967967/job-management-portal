# ATS reports

Check a resume against one job and keep the report. Started by the owner on December 14, 2026, as part of getting
the public site ready for ads.

**Status:** step 1 (screens on sample data) built. Steps 2 to 5 are not started. The menu item and pages exist only in
local development (`ATS_REPORTS_ON` in `lib/ats-reports/model.ts`), so preprod and production never show sample data.

## What the owner asked for (December 14, 2026)

1. A public page where anyone can have a resume checked. The report is made, but seeing it needs a sign-up.
2. A new page, **ATS Check and Report**, last in the Lead management menu, to upload a resume and check it. It's a
   direct menu item, not inside a group that opens and closes.
3. A properly designed report page.
4. The app's own menu and pages come first, then the public page.
5. Jobtiva is for anyone looking for a job, whatever their experience.

## What exists today

Settings → Resumes has an ATS check on plans that include it. It scores a resume against the career profile and keeps
only the latest result per resume. It stays as it is until step 3, which moves it onto the new reports.

## The design

| # | Point |
|---|---|
| A1 | **The page:** the check at the top, past reports below in a table (score boxes as filters, search, bulk export and delete). |
| A2 | **The check:** a resume (saved, uploaded or pasted) against a job (a pasted job description, one of the person's leads, or just a role). No career profile is needed, because a visitor from the public page doesn't have one. |
| A3 | **The report:** score and change since last time, what to fix first, points by part, the job's keywords (asked for, nice to have), what a system can read, and weak lines with stronger versions. |
| A4 | **The score** keeps the six parts and weights of today's check (`lib/ats-model.ts`) and its bands: 80 and up is strong, 60 to 79 decent, below 60 needs work. |
| A5 | **Never make up facts.** Stronger lines put brackets where the person's own numbers go. The report never promises an interview or a pass. |
| A6 | Every check is kept, and people can delete their reports. |

## The public check (step 4): proposal

| # | Point |
|---|---|
| P1 | The visitor uploads a resume and gives a role or job description. |
| P2 | The checks that cost nothing (sections, contact details, numbers, length) run right away. The page says the report is started and how many things were found, then asks for a sign-up. Nothing shown is invented. |
| P3 | The AI part runs after the email is confirmed, so bots can't spend our AI money. The report then opens by itself. |
| P4 | An upload nobody signs up for is deleted after 24 hours. |
| P5 | Protection: reCAPTCHA, a limit per visitor, the same file checks as today, 5 MB. |
| P6 | The Privacy Policy says what happens to the file before the page opens. |

## Steps

1. Screens on sample data. **Done.**
2. Database: reports, with the resume text and job each was based on.
3. The engine: real checks, plan limits, moving the Settings check over, knowledge base, guide, checks script.
4. The public page and its sign-up flow.
5. Release with the new site.

## Waiting for the owner

- Which plans get reports, and how many the free trial includes.
- Whether the public check works as P2 and P3 say.
