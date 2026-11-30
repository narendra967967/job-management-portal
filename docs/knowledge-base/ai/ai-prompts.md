---
title: How AI prompts are chosen: user, admin default or built-in
category: AI
summary: For summaries, outreach drafts and fit scores, the user's own prompt is used if their plan allows custom prompts. Otherwise the admin default from admin Settings → AI is used, and if that's empty, the built-in prompt.
keywords: compare prompts, test prompt, is my prompt better, keep my prompt, use jobtiva's, prompt test limit, prompts, custom prompt, default prompt, ai prompts, instructions, summarize prompt, draft prompt, fit score prompt
---

Three AI features use a prompt that can be changed: **summarizing a job description**, **drafting outreach** and the **fit score**. For each one, the prompt is chosen in this order:

1. **The user's own prompt**, from Settings → AI prompts, but only if their plan has custom prompts switched on. If their plan loses the switch, their saved prompt is ignored, not deleted.
2. **The admin default**, set in admin Settings → AI. Admins write these to improve results for everyone without users doing anything.
3. **The built-in prompt** in the code, when neither exists.

Users without custom prompts on their plan can't save their own. They still benefit from the admin defaults.

The other AI features, such as reading alerts, structuring contacts, Add with AI, salary insight and the ATS check, use fixed prompts in the code.

## How users check their own prompt

In Settings → AI prompts, each box has a **Compare** button (grayed out while the box is empty). It runs the user's prompt, saved or not, beside **Jobtiva's prompt**, which is whatever they'd get with an empty box: the admin default if one is set, otherwise the built-in. The user only ever sees the two outputs. Jobtiva's prompt text is never sent to their browser, and the empty boxes show a plain hint rather than any prompt.

They can compare on **one of their own jobs** or on **pasted text**. On a job, the request is built exactly like the real button: the saved job description for summaries; for fit scores the full description, the chosen résumé (it needs résumé text) and their career profile; for drafts the job, a contact on that job, the message type, the résumé and their career profile. Both sides use the real feature's AI model. Nothing is saved, no fit score is stored and no lead rule runs, so a strong score won't shortlist the job.

One comparison uses one **AI prompts: Compare** try (see the button limits article), and both AI calls count toward the user's AI allowance, listed in AI usage as **Custom prompt comparison**. If both sides fail, the try is given back. Up to three runs stay on screen; fit scores show each side's average and spread. **Keep my prompt** saves the box, and **Use Jobtiva's** empties it and saves, so Jobtiva's prompt is used again. Compare needs a plan with custom prompts, the same as saving.

Common questions: "No résumé with text" means the user hasn't pasted résumé text on any résumé in Settings → Resumes. "This job has no description yet" means the job has no saved description; they can pick another job or paste text.

## How admins check a default prompt

Each admin default has a **Compare** button. It runs Jobtiva's built-in prompt and whatever is in the box, saved or not, on the same pasted job description (plus a résumé for fit scores, and a recipient for drafts), side by side. Both sides get exactly what the real feature would send, on that feature's AI model, so the only difference is the prompt. The user's career profile isn't included, since there's no user.

**Run again** adds another run under the first, up to five, to show how steady each prompt is; for fit scores each side shows the average and the spread. A good comparison uses 8 to 10 real jobs, including some you already know are good or poor matches, and for fit scores your own score written down first. Each run is two AI calls on the App AI key, listed in AI usage as **Prompt comparison**; they never count toward a user's plan.
