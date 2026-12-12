# The interviewer: how the conversation runs

Status: **approved by the owner and built, December 12, 2026.** It changes how every AI interview runs, spoken
or typed. It replaces the parts of D10 in [spec.md](spec.md) about follow-ups and the ending.

**The goal:** the candidate faces the hard questions here first, from an interviewer who is kind in how it
speaks and serious in what it asks, and leaves comfortable.

## Why it changed

In the owner's own interview the questions came one after another with "Thanks." in between. The saved prompt
asked for that, and so did fixed rules in the code, so changing the prompt alone couldn't fix it.

## The three stages

| Stage | What happens |
|---|---|
| Welcome | Greets them by first name and asks one easy question. Then it responds to the answer, says how the interview works in a sentence, and asks question 1, an easy "tell me about yourself" for this role. |
| Questions | The planned ones, most important for the job first. |
| Close | Says it has asked everything (or that time is nearly up), thanks them and asks if they have questions. Answers only from the job description. Then a warm goodbye. |

The welcome and the close aren't scored. Someone who only answered the greeting has nothing to score.

## Rules

| # | Rule |
|---|---|
| I1 | Every turn starts with a reaction to something they said. It reacts and never judges: no praise, no hint of right or wrong, no scores. Those are in the report. |
| I2 | What it asks about, in order: what the job needs and the resume shows; what the job needs and the resume doesn't show; resume claims worth checking; situations from the job. With no job description, what the role normally needs. |
| I3 | For something missing from the resume it says so politely and asks if they've done it and how they'd approach it. An honest "not yet" with a sensible approach gets fair marks. |
| I4 | Usually one follow-up or none, two at most. It moves on when they've covered the point, don't know, repeat themselves or seem stuck, and never presses on two answers in a row. |
| I5 | The number of planned questions stays as it was, as **the most it asks** (the owner: people answer at different speeds). Someone quick gets all of them, then the close, even with time left. |
| I6 | Someone slow gets one follow-up at most, and may not reach the last questions, which matter least. |
| I7 | The close starts with about 2 minutes left. Nothing new is asked after that. |
| I8 | Planned questions are a guide: it can reword one to fit what they've said, or ask only the part they haven't covered. |
| I9 | A repeat for the same role avoids the questions of their last three interviews for it. Only their own. |
| I10 | Questions are written to be heard, under 45 words. |
| I11 | The clock runs during the welcome. |
| I12 | The browser never gets the questions to come or what the interviewer listens for. |

## The candidate's choices

Added the same day, after the owner asked whether the questions follow the booking form strictly. They didn't:
an HR, a Leadership, a Salary and a Final round interview for the same job got nearly the same project
questions, and a candidate who chose one topic got it in 3 questions of 7.

**The kind decides what type of question is asked. The topics decide the subject. The role, resume, job and
industry make it specific. The difficulty decides how hard it is.**

| # | Rule |
|---|---|
| I13 | Each of the 14 built-in kinds has its own rules in `lib/mock-interviews/kinds.ts`: what it asks, what belongs to another round, how it uses the resume and the job, how it opens, and what "technical knowledge" means in its report. A kind an admin adds goes by its name. |
| I14 | With topics chosen, the app gives every question after the opening a topic, in turn, so they're shared evenly. With more topics than questions, some take two. When a topic doesn't suit the kind, both are kept: Budget tracking in a Leadership interview is about leading people through a budget decision. |
| I15 | Cover all topics: free choice, always from the job description and the resume, and within the kind. |
| I16 | Easy is one simple thing at a time. Medium is a real situation with one complication. Hard is a mix of medium and hard: goals that conflict, missing information, a decision with a cost. |
| I17 | Situations happen in the chosen industry and turn on what matters there. |
| I18 | Before the interview starts, a second AI call checks every question against the choices and replaces the clear misses, never the opening. If it fails, the plan is used as written. The event log says how many were replaced. |
| I19 | Follow-ups keep to the same choices, and the report judges only what was asked. |

Measured over 22 sets of choices: the check adds 2 to 3 seconds, so an interview starts in about 9. A full
15-minute interview still costs about ₹0.31. In a full HR interview with a candidate who kept drifting into
technical detail, the follow-ups brought it back to them. Checks: W1 to W6.

**Where they live.** The prompts in Interview settings → Prompts set the tone and what to look for, and admin
can change them. What each choice means, the order, the limits and the reply format are in the code (`lib/mock-interviews/prompts.ts`,
`settleTurn`), so no prompt can undo them. If the AI doesn't answer, the interview carries on from the plan.

**Database:** migration 0091 allows two new kinds of message, `welcome` and `close`. Nothing else changes, and
interviews already under way carry on.

## What was measured

Full 15-minute interviews with the real AI and three invented candidates:

| Candidate | Questions | Ended | AI cost |
|---|---|---|---|
| Quick and strong | 7 of 7, with 2 follow-ups | after 6:37 | ₹0.32 |
| Slow, about 2 minutes an answer | 7 of 7, no follow-ups | close at 13:37 | ₹0.30 |
| Nervous, knows little | 7 of 7, reassured and moved on | after 9:57 | ₹0.32 |

About the same cost as before: the owner's own 4-question interview cost ₹0.30 with the old rules. The plan
takes about 6 seconds and each reply about 2.

Checks: N1 to N7 in `scripts/security/mock-interviews-checks.mts`.

## The owner's decisions

| Question | Decision |
|---|---|
| Feedback during the interview? | **React, don't judge.** |
| Fewer questions, 3 minutes each? | **No.** Keep the number as the upper limit and let the interviewer manage the time. |
| Clock during the welcome? | **Runs.** |
| When does the close start? | **About 2 minutes before the end**, or as soon as the questions are done. |
