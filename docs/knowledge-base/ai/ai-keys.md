---
title: AI keys, backup keys and model groups (Settings → AI)
category: AI
summary: Settings → AI holds the App AI and Mock interviews AI keys. Each has a primary and an optional backup key that takes over when the primary fails, and App AI picks a model per group of features. Test key makes a real call.
keywords: ai key, api key, backup key, primary key, failover, openai key, openrouter key, model, model group, test key, key refused, out of credit, running on backup, ai not working
---

Every AI feature in the app runs on keys set here; users don't bring their own. There are two areas, each with its own keys and its own bill:

| Area | What runs on it |
|---|---|
| App AI | Every user feature (job summaries, fit scores, outreach drafts, salary insight, the résumé check, reading forwarded alerts, Add with AI, interview topic suggestions) and the admin tools (the knowledge base assistant, the model price lookup) |
| Mock interviews AI | The question plan, the interviewer and the report of each AI interview |

The Mock interviews AI card also appears in Mock interviews → Interview settings → AI service. Both places change the same keys, so edit whichever is handy. Interview AI prices come from Settings → AI model prices, like every other key's; Interview settings → AI service only shows the rows for the interview models.

## Primary and backup

Each area has a **primary key**, which every call tries first, and an optional **backup key**, which can be from another provider. The backup takes over when the primary:

- is refused (wrong, revoked or blocked key),
- is out of credit or over its quota,
- can't find the model it's set to,
- times out, can't be reached, or the provider reports a problem of its own.

A plain rate limit gets one more try on the primary a moment later before moving on. A request the provider rejects as malformed or too long doesn't switch, because the backup would reject it too.

After a refused or out-of-credit primary, calls skip it for 10 minutes and go straight to the backup; then the primary gets another try. While that's happening the card says **Running on the backup key**. Saving the card ends the wait early, which is what you want right after fixing the key.

Set up a backup before you need one. Without it, a key that runs out of credit stops every AI feature for everyone until someone notices.

## Models

App AI lets each group of features use its own model, for the primary key and the backup key separately. Blank means the provider's default.

| Group | Features |
|---|---|
| Quick | Job summary, fit score, interview topic suggestions, contact from pasted text |
| Writing | Outreach draft, salary insight, résumé ATS check, custom prompt test |
| Reading | Reading forwarded alerts, Add with AI from text and from a screenshot |
| Admin | Knowledge base assistant, model price lookup, key tests |

Quick and Reading run the most often, so a cheap model there saves the most. Reading needs a model that can read images for screenshots. A backup model needs a backup key first. On OpenRouter, write the model with its maker, such as `openai/gpt-6-luna`.

## Testing a key

**Test key** sends a tiny real request with that saved key, once for each different model it's set to use, so a mistyped model name shows up too. A working key shows the model that answered, how long it took, the tokens and the reply. A failing one says what went wrong in plain words, what to do, and whether that kind of failure would move calls to the backup. The result stays on the card with when it ran. The test doesn't switch to the backup: it checks that one key alone.

Keys are stored encrypted and never shown again, only their last four characters. Typing a new key replaces the old one when you save; leaving the box empty keeps it. The primary can be replaced but not removed; the backup has **Remove backup key**.

## When something goes wrong

Two things tell you without anyone having to look:

| Signal | When |
|---|---|
| **Needs attention** on the dashboard | App AI has no key (critical); an area isn't working because every key failed and nothing has worked since (critical); an area is running on its backup key (warning). Each clears on its own once a call on the primary works again |
| An email to every admin | "Running on the backup key" or "AI not working", at most once every 6 hours per area. The wording is in Engagement → Email templates, under System |

## Where calls show up

Monitoring → AI usage lists every call with the key that made it, primary or backup, and why the backup was used. A run of backup calls or failures there usually means the primary needs attention.

## For developers

The keys live in `ai_keys` (area, slot), read through `lib/ai-keys.ts`; the failover is `runArea` in `lib/ai.ts`. A feature's group comes from `AI_MODEL_GROUPS` in `lib/central-ai-model.ts`.
