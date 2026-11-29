---
title: Which AI features count toward the AI allowance, and which also need the plan
category: AI
summary: Every AI feature runs on the App AI key and counts toward the plan's AI tokens. Some are also plan features: outreach drafts, salary insight, the résumé ATS check, AI reading of alerts and custom prompts.
keywords: ai features, ai allowance, ai tokens, premium, locked, draft with ai, save and summarize, structure with ai, fit score, add with ai, salary insight, ats check, career profile
---

Users don't bring their own AI key: every feature below runs on the App AI keys in admin Settings → AI, and every one counts toward the plan's AI tokens (see Plan limits). The "Needs" column is what else it takes.

| Feature | Where | Needs |
|---|---|---|
| Save & Summarize with AI | A lead's job description | Nothing else |
| Structure with AI | Adding a contact from pasted text | Nothing else |
| Fit score | A lead, scored against a chosen résumé | Nothing else |
| Add with AI | Add lead, from pasted text or a screenshot | Nothing else |
| Draft with AI | Outreach on a lead | The AI outreach drafts plan switch |
| Estimate my salary | A lead's Overview | The AI salary insight plan switch |
| Résumé ATS check | Each résumé | The Résumé ATS score check plan switch, and a complete career profile |
| AI reading of alerts | Forwarded alerts from sites without a reader | The AI reads alerts plan switch |
| Custom prompts | Settings → AI prompts | The custom prompts plan switch |

## The career profile

The fit score reads the job's full description (the first 12,000 characters), not the AI summary, so no requirement is lost; outreach drafts still use the summary when there is one.

**Settings → Career profile** feeds the fit score and outreach drafts: target roles, title, years of experience, seniority, skills, tools, industries, work mode and locations. Drafts also get the professional summary and the selected résumé's text. Pay, work eligibility and the optional diversity questions never go to AI. Changing the profile doesn't change existing fit scores until the lead is rescored.

The ATS check needs the profile complete: title, years, at least 3 skills, at least one target role, a summary and at least one job. Until then it shows how complete the profile is.

## Scoring and stage moves

Scoring a lead can move it to Shortlisted. While the Strong fit cleanup rule is on, only a score at or above its number does (80 by default). See the article on automatic stage moves.
