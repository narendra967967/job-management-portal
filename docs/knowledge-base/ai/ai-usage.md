---
title: AI usage page and AI model prices (cost per million tokens, by feature)
category: AI
summary: Monitoring → AI usage lists every AI call by section, feature and whose key paid, with tokens, failures and an estimated cost. Set each model's price per million tokens in Settings → AI model prices.
keywords: ai cost, interview ai cost, interview token prices, module settings prices, update prices, exchange rate, dollar rate, openrouter price list, ai estimate, openai bill, high bill, monthly bill, tokens, ai spend, analytics, ai calls, model price, set price, per million tokens, failed ai calls, which feature uses ai, own key cost
---

When the OpenAI or OpenRouter bill is high one month, **Monitoring → AI usage** is where to find out why. Every AI call the app makes leaves one line there: which feature made it, whose key paid, the model, the tokens in and out, how long it took, whether it worked and what it probably cost. The prompt and the answer are never kept, only those facts.

## Whose key pays

| Key | What uses it |
|---|---|
| App key | Every user feature (fit scores, job summaries, outreach drafts, Add with AI, ATS reports, salary insight, interview topic suggestions, the AI reader for forwarded job alerts) and the admin tools, on the App AI keys in Settings → AI |
| Mock interviews key | The question plan, the interviewer's replies and the report for each AI interview, on the Mock interviews AI keys. **Interviewer's voice** is counted here too, though it's paid with the voice services' own keys (Murf, Sarvam, Gnani) in Interview settings → Conversation mode, and so are **Voice samples** |
| User's own key (before central AI) | Calls from before users stopped bringing their own key. Kept for history; nothing new is logged this way |

Each call also records whether the **primary** or **backup** key made it, and why the backup was used. Every call on the App and Mock interviews keys is ours to pay for.

## Reading the page

The dates at the top pick the period, the last 7 days by default, in your own time zone, up to a year at a time. Changing them reads the page again, because the totals are counted in the database for the whole range. The boxes under the filters show calls, failures, the estimated cost and tokens, and calls and cost per key. Click a key's box to see only that key.

Token counts are shortened, here and on the AI interviews page, in plan cards and in key test results: 7,289 shows as 7.3K, 22 lakh as 2.2M and a thousand million as 1B. Hover over one, or tap it, for the exact number. The CSV export always has exact numbers.

The interviewer's voice has no tokens. It's charged by the character, so its rows and calls show characters instead, and the **Voice characters and cost** box adds them up, before GST.

**By feature** is the useful table when a bill jumps: each feature's calls, failures, users, tokens, estimated cost and average time. **Calls** filters the call list to that feature. The call list itself holds the newest 2,000 calls in the range, with search, filters, CSV export of the rows you tick, and **View user** in the Action menu. When there are more than 2,000 calls, a note says so; the totals still count all of them.

A failed call shows a short reason: **timeout**, **http 429** (the provider's rate limit or an empty balance), **http 401** (a bad key), **http 500** (the provider's own problem) or **failed**.

## Prices and the estimated cost

**Settings → AI model prices** holds what each model costs in rupees per million tokens: input, cached input (leave it empty to charge it as input) and output. You rarely need to type them. Once a day, at 21:20 UTC, the prices job reads OpenRouter's public model list, which carries OpenAI and Anthropic models too, and turns each dollar price into rupees at that day's rate. The rate comes from Frankfurter, or ExchangeRate-API when Frankfurter is down, or the last rate used if both fail. The box at the top of the card shows the rate, when the last update ran and what it changed. **Update now** runs it straight away.

The **Source** column says where each price came from:

| Source | Meaning |
|---|---|
| Daily update | From the list. It follows the list every day |
| Set by admin | Typed in by you. The update never changes it. When the list has a different price, it shows beside yours as **Latest**, and **Use it** (or **Use latest price** in the Action menu) switches to it, after which it follows the list again |
| AI estimate | The list didn't have this model, so the admin AI key was asked once. Check it against the provider's pricing page; changing it with **Change price** makes it yours |

A model the list doesn't have, and that AI couldn't price or that has no admin AI key to ask, is named in the box as **No price found**. Models that appear in the log or are set up on our keys without a price are listed under **No price yet**; click one to fill in its prices. Until a model has a price, its calls show **No price** and the cost boxes say how many were unpriced.

A call's cost is worked out when it's logged, with the prices in force then, so changing a price later doesn't change history. The Mock interviews key uses this list too, and so does each interview's own AI cost, so an interview's cost always matches its calls here. Until November 30, 2026, interviews used three prices typed into Interview settings; interviews and calls logged before then keep the cost they were given.

Mock interviews → Interview settings → AI service shows the same dollar rate, last update and **Update now** (it's the same update job), plus a read-only table of the interview keys' models and their prices. If an interview model has no price, a warning there says so, because its calls would show no cost. Prices are only edited here in Settings.

## How long it's kept

The log is kept for 180 days by default, set under **Settings → Data retention** as **AI usage log** (35 to 730 days; users' monthly AI limits are counted from it, so it can't be shorter than a month). When an account is deleted its calls stay in the totals, without the user attached.

## For developers

Every AI call goes through `lib/ai.ts`, which logs it. A new AI feature needs a key in `lib/ai-usage-model.ts` (its label, section and key kind) and passes it as `feature` to the call; the code won't compile without one.
