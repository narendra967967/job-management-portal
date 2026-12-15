# ATS reports

Check a resume against one job and keep the report. Started by the owner on December 14, 2026, as part of getting
the public site ready for ads.

**Status:** steps 1 to 4 built (December 14–15, 2026). Step 5, the release, waits for the new public site; the
public page works but isn't linked or listed for search engines until its copy is written.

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

## Limits (owner, December 14, 2026)

| # | Point |
|---|---|
| L1 | Each plan sets a number of ATS reports and what it counts over, chosen from a dropdown: per day, per month, or in total for the whole plan (on a free plan, once ever; on a paid plan, one paid term). 0 leaves them out; Unlimited has no count. Starting values: Free 2 in total, paid plans that had the old check 10 a day. |
| L2 | The number shows everywhere the plan is described, read from the plan: pricing page, plan cards, Settings → Plan, the ATS page. |
| L3 | Reports have their own count and don't use AI tokens. Deleting a report doesn't give the check back; a failed one is given back. |

## The public check (owner, December 14, 2026)

| # | Point |
|---|---|
| P1 | The visitor uploads a resume (PDF or .docx, fully checked) or pastes it, and gives a job title with a job description (pasted, or from a PDF or .docx) or without one. |
| P2 | The checks that need no AI run at once. The page shows the real steps and then how many things it found, or that the resume passed the basic checks; nothing shown is invented (owner agreed). The buttons lead to sign-up or log-in. |
| P3 | Signing up ties the upload to the new account. The AI runs only after the email is confirmed, at the first sign-in, in the background during the tour. |
| P4 | When the tour ends or is skipped, a number beside ATS Check and Report (and on the phone's menu button) shows the new report; the tour's last step offers See my ATS report. A bell entry and an email say it's ready. |
| P5 | Kept 3 hours from the upload if nobody signs up, and 7 days from sign-up while the email isn't confirmed; both set in admin Settings → ATS reports, in minutes, hours or days. |
| P6 | The uploaded file is saved to the new account's résumés when the plan has room. |
| P7 | Protection: reCAPTCHA when on, 10 checks an hour per visitor, the same file checks as résumés, 5 MB. No AI before sign-up. |
| P8 | Privacy Policy covers it while the page is open. |

## Steps

1. Screens on sample data. **Done** (cd33c12).
2. Database (migration 0099). **Done.**
3. The engine, plan limits, Settings → Resumes moved over, knowledge base, checks. **Done** (7fc8abe).
4. The public page, sign-up hand-over, admin Settings → ATS reports, email. **Done.**
5. Release with the new public site: its copy, a link from the menu, the sitemap, and the How-to guide (docs/guides/ats-check.html still describes the old check).
