---
title: How plans work and what each plan switch controls
category: Plans and billing
summary: Plans are set up in admin Sales → Plans & pricing. Each has prices, limits and feature switches. One free plan is the default for new sign-ups, and a feature that's off shows as locked to the user.
keywords: plans, pricing, free plan, default plan, features, plan switches, locked, upgrade, pricing page, paid plan
---

Plans live in admin **Sales → Plans & pricing**. Each plan has a name, an internal code (made from the name and fixed once saved), a description, a header color, prices, limits and feature switches.

## Free and paid plans

- A **free plan** has no prices. Its **Free access duration (days)** sets how long a new user gets, and 0 means it never expires. Exactly one free plan is active at a time.
- One free plan is the **default for new sign-ups**. Registration only opens while a default plan exists.
- A **paid plan** has a monthly price, a yearly price or both. Setting a price to 0 turns that billing period off, but at least one must be above 0.
- **Show on the public pricing page (when active)** puts the plan on `/pricing`, which reads everything straight from the plan as stored. Each card lists only what that plan includes: a limit of 0 or a switch that's off leaves the line off that card, and the comparison table only shows rows where plans differ. The public page uses visitor words (jobs, resumes, "AI-written messages to recruiters", "resume checks", "Set how the AI writes for you") and leaves out AI actions; the app and reminder emails keep their own wording. Included practice interviews appear while AI interviews are open. The plan's **Description** shows under its name on the card, so write it in the same plain words.

A plan someone is on can't be deactivated, the default plan can't be deleted, and a plan anyone has ever been on can't be deleted, only deactivated.

## Feature switches

| Switch | Turns on |
|---|---|
| Allow custom AI prompts on this plan | Users can write their own AI prompts in Settings → AI prompts |
| Notes (personal notepad) | The Notes tab on the right edge (computers) or the notebook button in the top bar (phones and tablets) |
| AI salary insight on jobs | **Estimate my salary** on a lead |
| ATS reports | How many resumes they can check against a job: a number per day, per month or in total, 0 for none, or Unlimited. See the ATS reports article |
| AI outreach drafts | AI-written outreach messages |
| AI reads alerts from sites without a built-in reader | AI reading of forwarded alerts |
| Priority support | Marks the plan for priority support |

Every AI feature runs on the App AI key in admin Settings → AI; users don't bring a key. The plan decides whether a feature is allowed, and its AI tokens per day and per month (on the Free plan, in total) decide how much AI a user gets. See Plan limits. AI mock interviews are the exception: they run on the Mock interviews AI keys and are paid per minute or included in the plan.

**AI mock interviews included** sets how many AI mock interviews the plan gives. A paid plan has a number **on monthly billing** and another **on yearly billing**: a monthly subscriber gets the first each month they pay for, a yearly subscriber gets the second for the year. They can be used any time in the term and don't carry over. The Free plan has one number, once ever. Beyond that, interviews are paid per minute. While AI interviews are open, the pricing page compares these across plans, following its Monthly / Yearly switch ("2 a month", "20 a year"); the row only appears when plans differ. The plan cards on Upgrade Plan and Settings → Plan add a line like "15 AI mock interviews a year", also following their switch, and leave it out for a plan with none. On the AI mock interviews page, a **Free interviews left** box shows what's left for the current term ("2, of 3 on Pro"); tapping it lists the bookings that used them. See the AI mock interviews article. Under the numbers, the plan window says the most those interviews can cost (the longest length at the dearest level, with the voice) and what share of the price that is. It turns red above 30%.

When a feature is off, users see it locked with "On higher plans" or "isn't on your plan". Messages never name a plan, because plan names can change in admin.

## Payments

Users buy plans themselves from Settings → Plan or the Upgrade Plan page. They pay online when a gateway is on in Settings → Payments and Billing is complete; otherwise each plan offers **Request this plan**, a support ticket you handle by changing their plan in Users. Free plans are never offered for sale. The details are in "How online plan payments work".
