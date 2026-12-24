# Job description first: the job brief, the fit and the flow (December 24, 2026)

Owner's request: questions weighted by the job description first and the resume second, a fit score before the questions are written, questions specific to that job rather than any job with the title, and a conversation that moves from one question to the next with an acknowledgement and a linking sentence instead of a sudden change of topic. Decisions: the fit is shown in the report only (not before the interview); General preparation stays, with a note on the booking form; test interviews with real AI calls are fine locally.

## J1. The job brief

- A new AI call (`briefSystem` / `briefUser` in `lib/mock-interviews/prompts.ts`, feature `interview_brief`) reads the job description before any question is written: 4 to 12 requirements in order of importance (must-have or nice to have, with the words they come from), 3 to 6 real situations from that job, the tools it names, the level, and a two-sentence fit summary for the candidate. Requirements are only what an interview can test; years of experience, degrees, certificates and location go in the level (the first test run spent a question on "8+ years").
- For each requirement the resume is "shown", "partly" or "missing". The fit score is worked out in code (`fitScoreOf` in `model.ts`): a must-have counts twice, "partly" counts half. The AI never sets the number.
- Stored on `ai_interviews.job_brief` (migration 0113). Made in the background right after a booking (`prepareBriefLater`), or at the start if it isn't there (`ensureBrief`). Made once; two calls at once keep the first.
- Under 100 characters of job description counts as none (`hasJobDescription`, the booking form's own minimum). Then the brief is built from what the role usually needs, `fromJd` is false and there's no fit score.
- If the brief can't be made, the plan is written without it, as before. Nothing fails.

## J2. The plan

- `planFormat` gets the brief and adds JOB FIRST rules: every question after the opening names the requirement it tests (`req`), must-haves first; at most one in five (`maxClaims`) about a resume point; the fit sets the balance (below 50 more situations and kind gap questions, from 75 deeper specifics); every question built on a line of the job description or a situation from the brief, never one that fits any job with the title.
- Without chosen topics, questions are ordered so each follows from the one before. Every question after the first gets `link`: one sentence said just before it that names only its own subject, so it still fits when the check replaces a question next to it (the first test run had a link about merchant controls in front of the vendor question).
- `planProblems` finds in code what the plan got wrong (no requirement, a must-have not asked, too many resume questions). The second-look check gets that list plus a "specific to this job" test, and replaces questions to fix it. The event log records the problems before and after.
- With a weak resume (fit under 50) most questions are real situations from the job, and at most two questions say something isn't on the resume. No question asks how they feel about part of the job or what interests them, apart from one motivation question where the kind asks about motivation. No two links start with the same words. `planProblems` checks all three for every kind (jd-first-test JF-7).
- The check's replacements are used one at a time, each only if it doesn't add a problem (`applyReviewSafely`, JF-3). Only the start that opens the booking writes the plan; others wait for it, and take over after 5 minutes if it stopped (JF-2).
- Kinds with `notByRequirement` (Guesstimates and problem-solving, Salary and offer discussion) skip the requirement rules and only use the brief to set the scene.

## J3. The flow

- Each turn's reply has a `bridge` field. Moving to the next question is the reaction (an acknowledgement of a specific detail, still no verdict), the bridge, then the question.
- Bridges vary how they start, and a follow-up never goes into a subject a later planned question covers (so the next question doesn't repeat it).
- The note for each turn carries the next question's prepared `link`. If the AI leaves the bridge out, the link is used. If the AI's message already leads into the question (two or more sentences), no second link is added.
- The server's own fallbacks (a follow-up past the limit, a close too early, no AI reply) use the link too, so the candidate never hears a bare question after a short reaction.

## J4. The report

- `JobFitCard` (`components/mock-interviews/job-fit-card.tsx`) at the top of the report, under the score: fit score and band (`fitBand`, as for leads), the fit summary, what the resume shows and what to prepare, must-haves marked. Without a job description, one line instead. Admins see it in the session's Report tab.
- Interviews from before this have no brief and no card.

## Checks

`mock-interviews-checks` J1 to J10: the brief and fit in code, the weighting, the plan problems, the job-first plan and check prompts, the bridge in every way of moving on, the brief made once before the plan and read by it, and nothing of the brief or the links in the browser during the interview. The fake AI answers the brief call itself, so the queued replies keep their order.
