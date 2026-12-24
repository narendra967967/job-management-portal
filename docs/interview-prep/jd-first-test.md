# Test of the job-description-first interviews (December 24, 2026)

Tested commit `0d2e4ed` on a copy of the local database: the engine with canned AI replies, the production image on `127.0.0.1:3100` for pages and actions, and three typed interviews with the real module AI (made-up people and jobs). No voice, no real email. No app code was changed.

## Findings

| # | Severity | Finding | Status |
|---|---|---|---|
| JF-1 | Medium | Editing a booking keeps the old job's brief, so the questions and the fit are for the wrong job | **Fixed** in `e0cc202` |
| JF-2 | Low | Several starts at once each make their own paid AI calls | **Fixed** in `d34bf66` |
| JF-3 | Low | The plan check can drop a must-have and nothing repairs it | **Fixed** in `d770ad6` |
| JF-4 | Low | A question that is two sentences long, or has "Dr." in it, can be asked with no link | **Fixed** in `4be3456` |
| JF-5 | Low | One slightly wrong field throws the whole brief away, or quietly lowers the fit | **Fixed** in `2630e26` |
| JF-6 | Low | A long unbroken word pushes the fit card off the screen | **Fixed** in `a8cd518` |
| JF-7 | Quality | A nervous candidate is told again and again what isn't on their resume | **Fixed** in `9bef2ad` |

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
