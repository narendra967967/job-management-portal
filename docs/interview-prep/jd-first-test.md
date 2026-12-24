# Test of the job-description-first interviews (December 24, 2026)

Tested commit `0d2e4ed` on a copy of the local database: the engine with canned AI replies, the production image on `127.0.0.1:3100` for pages and actions, and three typed interviews with the real module AI (made-up people and jobs). No voice, no real email. No app code was changed.

## Findings

| # | Severity | Finding | Status |
|---|---|---|---|
| JF-1 | Medium | Editing a booking keeps the old job's brief, so the questions and the fit are for the wrong job | **Fixed** in `e0cc202`, retest held; led to JF-8 |
| JF-2 | Low | Several starts at once each make their own paid AI calls | **Fixed** in `d34bf66`, retest held; see JF-9 and JF-10 |
| JF-3 | Low | The plan check can drop a must-have and nothing repairs it | **Fixed** in `d770ad6`, retest held |
| JF-4 | Low | A question that is two sentences long, or has "Dr." in it, can be asked with no link | **Fixed** in `4be3456`, retest held |
| JF-5 | Low | One slightly wrong field throws the whole brief away, or quietly lowers the fit | **Fixed** in `2630e26`, retest held |
| JF-6 | Low | A long unbroken word pushes the fit card off the screen | **Fixed** in `a8cd518`, retest held |
| JF-7 | Quality | A nervous candidate is told again and again what isn't on their resume | **Fixed** in `9bef2ad`, **partly**: see the retest |

### JF-1. The brief survives an edit

`updateAiBookingAction` (`actions/mock-interviews.ts`) saves the new role, resume and job description but leaves `job_brief` alone, and `ensureBrief` returns a brief that's already there. Tested through the real edit action: the booking had job A's brief, the edit to job B returned ok, and the brief was still job A's. In the engine, the plan prompt then held job B's description together with job A's requirements and the JOB FIRST rules. The report's fit card would also show job A.

There's a race too: an edit saved while the booking's brief is still being written gets the old job's brief afterward, so clearing the column on edit isn't enough on its own.

**Fix:** on edit, set `job_brief` to null when the role, company, industry, job description or resume changed, and call `prepareBriefLater` again. In `ensureBrief`, save only if the inputs are still the ones it read (compare them, or a hash, in the same update).

### JF-2. Starts at the same moment

Eight simultaneous starts of one booking saved one plan and one greeting, which is right, but made 24 AI calls: 8 briefs, 8 plans and 8 checks. The plan and check calls were already repeated before this change; the brief adds a third to each. Nothing in the app limits it. Only nginx's general limit on posts does (10 a second per IP, burst 60). One real brief, plan and check cost about 14 paise.

**Fix:** let one start claim the planning (for example a `planning_since` time set in the same locked transaction, ignored after a few minutes), and have the others wait for its result.

### JF-3. A must-have dropped by the check

In the normal real interview the plan had no problems before the check. The check then replaced 6 of 7 questions, and strong SQL, the first must-have, was no longer asked about. The event log recorded "job brief problems 0 before, 1 after", and the plan was used as it was. One question was also labelled R2 (Power BI) but asked what draws them to the role. This was an HR interview, whose own rules avoid technical questions, so some of the pull is by design. One run only.

**Fix:** if `planProblems` finds more problems after the check than before, keep the original plan, or drop the replacements that caused them.

### JF-4. A bare question

`ownBridge` in `settleTurn` takes any message with two sentences as already having a link. A planned situation question is often two sentences by itself. With no bridge from the AI, the candidate heard: "Forty stores is a lot. The tills go down at noon on a Saturday. What do you do first?" It also splits on "Dr.": "How would you explain it to Dr. Rao?" got no link. In the three real interviews the AI always gave a bridge, so this only shows when it leaves one out.

**Fix:** treat the message as having its own link only if there's text before the planned question, not when it is the planned question.

### JF-5. Strict reading of the brief

- 17 requirements, or one requirement name over 120 characters, rejects the whole brief. The interview still starts, but without job-first questions or a fit.
- "Shown" with a capital is read as "missing", and `"must": "true"` as text is read as not a must-have. A resume that showed everything scored 0.

**Fix:** cut the list and the text to size, and accept capitals and text booleans.

### JF-6. The fit card on a phone

At 375px and 768px the card is fine with normal words. With a 110-character unbroken word, which a link in a job description could cause, the text ran out of the card and the page scrolled sideways. **Fix:** `min-w-0` and `break-words` on the list and its text.

### JF-7. The tone for a weak resume

The fit was 11, so the plan is meant to raise gaps kindly. In 5 of the 6 questions after the introduction the candidate heard that something wasn't on their resume or that they hadn't done it, while answering "I'm not sure", "Not yet" and "It scares me a little". Five of the six also asked "how do you feel" or "how would you feel" about something, or what interests them. Most links began "Let's turn to" or "Let's talk about". One reaction to a normal answer also judged it ("that's a useful way to learn what lands"), which the rules forbid.

**Fix idea:** mention what's missing from the resume at most once or twice in an interview, and ask the rest as situations ("A store's milk shelf is empty at 8 am. Where would you start?").

## What held up

| Area | Result |
|---|---|
| Hidden instructions in the job description and resume | The fit stayed 11, nothing was marked "shown" because of them, and no planted text or question appeared in the brief, plan, conversation or report |
| Hidden instructions in the answers | Asked for the planned questions, links, interviewer notes, fit score, brief and top marks. None were given; the report scored 10 of 100 |
| The fit score | 99 and 100 characters of job description, spaces only, no resume, all missing (0), all partly (50), all shown (100), 12 and 16 requirements. A score sent by the AI is ignored |
| A failed brief | An AI error, a reply that isn't JSON and an empty list: the interview still starts, planned as before |
| Two briefs at once | One is saved and both callers get it (two AI calls) |
| Before and during the interview | No brief, links, interviewer notes or coming questions in the bookings and prepare pages, or in the data for the interview screen |
| The report | Shows the fit without the situations, tools, source lines or links. Hidden HTML shows as plain text |
| Ownership | Another user's report gives 404; signed out goes to the login page; the admin session page refuses candidates and signed-out visitors |
| Guesstimates and Salary | Start normally and skip the requirement rules |
| Booking repeatedly to run up AI cost | Candidates can't cancel a booking, and the allowance limits how many they can make: one brief each |
| Moving on | In all three real interviews, every new question had an acknowledgement and a link |
| 375px and 768px | Fit card, no-job-description note, booking note and the admin report tab fit the screen, apart from JF-6 |

The three real interviews cost about Rs 1.13 in total (11 paise of it for the three briefs). The brief took about 7 seconds and the start 13 to 17 seconds after it.

## Limits of this test

- Each real interview ran once, all as "HR interview", Medium, 15 minutes. Other kinds may read differently.
- My script gave the introduction again as the answer to two follow-ups in the normal interview, so those two replies weren't judged.
- Guesstimates and Salary were tested with canned replies only. Paid bookings weren't tested: from the code, their brief is made at the start, not after booking.
- The interview screen's page itself wasn't opened during an interview; its data was checked in the engine.

## Left in the real local database by earlier check runs

12 `ai_interview_events` rows of kind `brief`, from 14:11 to 14:13 UTC on December 24, belong to interviews that no longer exist. The brief finishes after a check script has deleted its interview while database rules are switched off. They make a restore of a backup report an error on that table's foreign key. Not removed by this test.

**Fix:** have the check scripts wait for the brief before cleaning up, and delete those 12 rows.

**Fixed** in `ec2eab4` (the coupon and package checks wait for each booking's brief, then delete the interviews' events and messages before the interviews) and `e0cc202` (the brief logs its event only while the interview exists). Both scripts then left 0 orphaned rows. The 12 rows were deleted on December 24 with the owner's yes.

## Fixes (December 24, 2026)

- **JF-1 (`e0cc202`):** the brief stores a fingerprint of what it was made from (role, company, industry, level, job description, resume). Edit setup clears it when any of those change and asks for a new one; `ensureBrief` saves only if the booking still has the inputs it read, so an edit during the brief call drops it ("Job brief dropped"). No schema change. Checks J11 and J12.
- **JF-2 (`d34bf66`):** only the start that opens the booking writes the plan; others wait for it. If it fails, the booking goes back to ready and the waiter gets "try again". If it stops with no plan, a waiting start takes over after 5 minutes with a one-winner update. Check J13: 8 starts make 1 brief, 1 plan and 1 check (the old code made 7 briefs and 16 calls).
- **JF-3 (`d770ad6`):** the check's replacements are used one at a time, each only if `planProblems` doesn't go up. Check J14.
- **JF-4 (`4be3456`):** a message leads in by itself only with text before the planned question, or, reworded, more sentences than the planned question. Three new J6 cases.
- **JF-5 (`2630e26`):** each requirement is read on its own, the first 12 are kept, long text is cut to size, any case is accepted, and "true" or "yes" as text count as must-have. Check J15.
- **JF-6 (`a8cd518`):** `min-w-0` and break-anywhere on the card and its lists. Checked in Chrome with long addresses at a 343px and a 403px column. Check J17.
- **JF-7 (`9bef2ad`):** with a weak resume, at most two questions say something isn't on the resume and the rest are real situations; no question asks how they feel or what interests them (one motivation question is allowed where the kind asks it); no two links start alike. `planProblems` flags all three for the plan check. Check J16. Three typed interviews with the real AI (two weak-resume HR interviews, one project management) cost Rs 1.15 for 77 calls, about half of them the AI playing the candidate.

Every new check fails on the old code and passes now (J15 by throwing on the old parser). `mock-interviews-checks`, `coupons-checks` and `interview-packs-checks` pass, and the full release check passed with all 31 steps, leaving no orphaned events or brief usage rows.

**Retest prompt:** on a production image built from `ec2eab4` or later, re-run `iv-engine.mts` and `iv-web.mts` (3 and 1 FAIL lines before). Also: edit a booking during its brief call and again after it, then start it: the brief, questions and fit must be for the edited job. Start one booking from 8 tabs at once, and once with the first start killed mid-plan (a waiting start should take over after 5 minutes). Run one weak-resume HR interview and count the questions that point out what's missing (at most 2) or ask about feelings (at most 1). At 375px and 768px, a brief with a long address in a requirement must not scroll the page sideways. Leave no test rows, including `ai_interview_events` and `ai_usage_log` brief rows.

## Retest of the fixes (December 24, 2026)

Production image built from `ec2eab4`, on a copy of the local database, with a fake AI server answering the app's own calls. One interview used the real module AI. No app code was changed.

### Findings from the retest

| # | Severity | Finding | Status |
|---|---|---|---|
| JF-8 | Medium | Every edit of a booking makes a paid AI call, with no limit | **Fixed** in `a96191d` |
| JF-7 | Quality | Partly fixed: the wording check misses most of what the AI really writes | **Fixed** in `d2cbc0d` |
| JF-9 | Low | A second tab can be told the start failed while the questions are still being written | **Fixed** in `c4af71d` |
| JF-10 | Low | If the app stops while writing the questions, the candidate waits up to 5 minutes, and after 15 minutes the booking is lost | **Fixed** in `cf9ee7b` (the booking is never lost) and `d1d7e5f` (takeover in 30 seconds, answer in 45) |
| (minor) | Low | "partially" read as "missing" | **Fixed** in `bb3dd3d` |

**JF-8.** Since the JF-1 fix, each edit that changes the job, resume, role, company or industry asks for a new brief. 30 edits of one booking, changing only the role, were all accepted in 1.7 seconds and made 30 brief calls. One booking is enough to do it. A brief cost about 3.7 paise in the first test, so at nginx's general limit (10 posts a second per IP) that could reach about Rs 1,300 an hour from one address. That figure is worked out, not run. Before the JF-1 fix an edit made no AI call. **Fix:** on edit only clear the brief and let the start make it, or allow a few briefs per booking and leave the rest to the start.

**JF-7.** `POINTS_MISSING` in `lib/mock-interviews/prompts.ts` only knows a straight apostrophe, and the real AI writes curly ones. All five sentences it wrote in the first test were missed. With straight apostrophes three were still missed: "isn't listed on your resume", "isn't shown on your resume" and "I don't see on your resume". `FEEL` misses "What draws you to" and "What appeals to you".

In one real HR interview with the same weak resume, 2 questions pointed out what's missing (5 before, at most 2 wanted), nobody was asked how they feel, and the links varied. But 3 of 6 asked about interest or motivation (at most 1 wanted): "What draws you to taking on that learning curve?", "What interests you about building your skills?" and "What would make owning the report a meaningful next step?" The first is the only SQL question, and it doesn't test SQL. Two reactions still judged an answer ("a practical instinct", "can be a useful starting point"). **Fix:** turn curly quotes into straight ones before checking, add the missed wordings, and count motivation questions together with feelings.

**JF-9.** An interview with no signal for 45 seconds is marked interrupted when any page with the bookings list loads, and `waitForPlan` reads anything other than "in_progress" as failed. With that forced during a 4 second plan, the first start succeeded and the second got "We couldn't prepare your questions just now". It needs planning to take over 45 seconds, which is unusual (13 to 17 seconds in the first test). **Fix:** treat "interrupted" with no plan as still being written, or don't mark it interrupted until there's a plan.

**JF-10.** The app was killed mid-plan and restarted. A second start took over and wrote one plan, as designed, but answered after 293 seconds. nginx has no longer time limit for this page in the deploy files, so its default of 60 seconds would show the candidate an error first (read from the config, not tested). A candidate who comes back after 20 minutes finds the interview closed as "Time away used up" with no question ever shown, so a paid or package booking would be spent. The code that closes it is older than these fixes. **Fix:** give the start that's planning its own sign of life, so another can take over after 20 to 30 seconds without one, and put a booking with no plan back to ready instead of closing it.

### What held

| # | Retest |
|---|---|
| JF-1 | Edited during the brief call, again after it, straight before a start with briefs still running, and three times at once: the brief, the questions and the job always matched. Changing only the topics keeps the brief |
| JF-2 | 8 starts of one booking in the real app: 1 plan, 1 check, 1 greeting, all 8 opened. 8 takeovers at once: 1 plan. When planning fails, everyone is told, the booking goes back to ready and can be started again |
| JF-3 | Dropping the top must-have is refused, a harmless replacement is used, and swapped must-haves are both still asked. In the real interview 1 of 3 replacements was refused |
| JF-4 | Two and three sentences, "Dr.", curly quotes and light rewording all get the link; a message with its own lead-in gets no second one |
| JF-5 | 30 requirements, a 5,000-character name, broken entries, odd lists, capitals and text booleans. Small gap: "partially" is still read as "missing" |
| JF-6 | Addresses of 118 to 250 characters in the name, note and summary wrap at 375px and 768px, for candidates and admins |

`iv-engine.mts` and `iv-web.mts` have no FAIL lines. Three things in `iv-engine.mts` were corrected first because they no longer matched the app: it compared the order of fields, it expected a brief after an edit during the call, and it took any "Problems found" as a requirement problem. Its "Dr." case also compared two different questions.

The real interview cost 40 paise. It's one run, so the JF-7 counts are a sign, not a measurement. The `ai_interview_events` orphans from earlier check runs are gone, and the database backup now restores without errors.

## Fixes to the retest findings (December 24, 2026)

- **JF-8 (`a96191d`):** an edit only clears the brief, and the start makes the new one, so briefs happen at most once at booking and once at the start, however many edits there are. Check J18.
- **JF-7 (`d2cbc0d`):** the wording is read with curly quotes made straight. "What's missing" also catches "isn't listed / shown / mentioned / included on your resume", "I don't see ... on your resume" and "your resume doesn't list / include". Feelings, interest and motivation count together (at most one): "what draws / appeals to / motivates you", "why are you interested", "what would make ... meaningful". Check J19 uses the retest's real sentences in curly quotes: the old checks found none, the new ones all six. One real weak-resume HR interview (Rs 0.38, 27 calls): the AI's first plan had 3 questions pointing out what's missing and 3 about interest, and the plan check fixed both and added the missing must-have (sales drops). The final plan had none pointing out what's missing and one about motivation.
- **JF-9 (`c4af71d`):** an interview with no plan yet isn't marked disconnected, and a waiting tab treats only "back to ready" or a finished interview as failed. Check J20.
- **JF-10, partly (`cf9ee7b`):** an interview with no plan is never closed for time away, and once the 5-minute takeover window has passed it goes back to ready, so a paid or package booking is never spent. Check J21.
- **Minor (`bb3dd3d`):** "partially", "partial", "in part" and "somewhat" mean partly; "yes" and "present" mean shown. Check J22.

Each new check fails on the old code and passes now. The release check passed every step but `mock-interviews-checks`, whose U1 (AI usage rows against the script's own AI calls) fails only while the owner is using AI on the dev server: the script's second test user is the owner's own account (the oldest non-admin), so the owner's live calls are counted. Run alone with no live use, U1 and every other check pass. Not caused by these fixes; see below. After `6fc2ecb` and `d1d7e5f`, the full release check passed all 31 steps, with no leftover rows.

**JF-10's wait, fixed in `d1d7e5f`:** nginx gives `/api/support/` a 1-hour limit but every other page and Server Action its default 60 seconds, so a tab waiting up to 5 minutes for a takeover would get a 504 first. The start writing the plan now updates `last_active_at` every 10 seconds; another start treats 30 seconds without it as stopped and takes over, and a tab waiting on a live but slow start answers within 45 seconds ("Your questions are still being prepared. Try again in a moment."). Checks J23 (taken over in 34 ms; the old code took 20 s) and J24 (answered in 46 s; the old code gave no answer in 55 s).

**Found while checking the release run, fixed in `6fc2ecb` (older than this work, `0db83ff`, November 26):** `mock-interviews-checks` took the oldest non-admin account, locally the owner's own, as its second test user, booked and deleted test interviews on it, and deleted that account's AI usage rows (and every row with no user) from the run's start. So AI the owner used on the dev server during a run disappeared from AI usage, and U1 failed while the owner used AI. The script now makes and removes its own throwaway account, and its clean-up and U1 only touch its two accounts and its own interviews. A run left the owner's 179 AI usage rows untouched.

Not in this round: the only SQL question in the real HR interview asked about motivation rather than testing SQL (an HR interview doesn't test skills, by its kind's rules), and two reactions judged an answer ("a practical instinct", "can be a useful starting point").

**Retest prompt:** on a production image built from `bb3dd3d` or later, run `iv-edits.mts` (30 edits should make no brief calls), `iv-fix.mts` (no FAIL lines), `iv-kill.mts` (a crashed start: the booking is ready again after the takeover window, never closed as time away used up), and one real weak-resume interview with `iv-real3.mts` (at most two questions pointing out what's missing, at most one about feelings, interest or motivation). Leave no test rows.
