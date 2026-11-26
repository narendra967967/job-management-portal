# Central AI: one app key, backup keys, AI credits

Status: approved by the owner on 2026-11-26. Supersedes "AI features run on the
user's own key". Users never enter an AI key; every AI feature runs on keys the
admin sets.

## Decisions

| # | Decision |
|---|---|
| D1 | Every user AI feature runs on the central **App AI** key set by admin. Users' own keys, provider and model settings are removed. |
| D2 | Two AI areas, each with its own keys: **App AI** (leads, email intake, résumés, interview topic suggestions, admin features) and **Mock interviews AI** (question plan, interviewer, report). Both are managed in admin Settings → AI. The Mock interviews key can also be set in Mock interviews → Module settings; both places edit the same values. |
| D3 | Each area has a **primary** key and an optional **backup** key (provider, key, models). The primary is always tried first. |
| D4 | App AI models are chosen per **group**, each with a primary model and a backup model (blank = the provider's default): **Quick** (job summary, fit score, interview topic suggestions, contact from pasted text), **Writing** (outreach draft, salary insight, résumé ATS check, custom prompt test), **Reading** (AI reader for forwarded alerts, Add with AI from text and from a screenshot), **Admin** (knowledge base assistant, model price lookup, key tests). Mock interviews AI has one model plus a backup model. |
| D5 | **Switch to the backup** when the primary fails with 401 or 403 (key wrong, revoked, blocked), 402 or an "insufficient quota" 429 (out of credit), 404 model not found, 500/502/503/504 or Anthropic 529 (provider down or overloaded), a timeout or a network error. A plain 429 rate limit retries the primary once after a short wait (at most 2 seconds), then switches. **Never switch** on 400 (too long, bad setting, content refused) or on a reply we can't parse. |
| D6 | **Skip a dead primary**: after a key-level failure (401, 403, 402, out of quota) the area goes straight to the backup for 10 minutes, then tries the primary again. |
| D7 | **Recording**: the primary's failed attempt and the backup's call are both logged in AI usage, each marked primary or backup; the backup row keeps why it was used. Cost uses the model that answered. |
| D8 | **Alerts**: "AI running on the backup key" and "AI key failing" (primary and backup both failing, or no backup) show under Needs attention on the admin dashboard and email the admins. The emails are registered in Engagement → Email templates. At most one email per area per problem every 6 hours. |
| D9 | **Key test panel** in Settings → AI for each key (app primary, app backup, interviews primary, interviews backup): a real call that shows whether it worked, the model that answered, how long it took, tokens used and the reply; on failure, a plain-English reason and what to do. The last result and time are kept per key. |
| D10 | **AI credits**: each feature costs a set number of credits (admin-editable weights). Defaults: 1 for job summary, fit score, topic suggestions, contact from pasted text, custom prompt test; 2 for outreach draft, Add with AI from text, reading one forwarded alert; 3 for salary insight, résumé ATS check, Add with AI from a screenshot. Admin-side AI (knowledge base, price lookup, key tests) and mock interviews cost users no credits. |
| D11 | Each plan has **AI credits per month** (blank = unlimited). The allowance resets on the 1st of each calendar month (IST), the same month the Add with AI limit uses. Yearly plans get the same monthly allowance, reset monthly. Paid plans are limited only by their allowance. |
| D12 | **Free plan spending cap**, shared by all Free-plan users, on top of their credits: ₹20 a day or ₹300 a month, whichever is reached first (admin-editable). When reached, AI pauses for Free-plan users until midnight IST (day) or the 1st (month). |
| D13 | The plan editor shows the **cost at full use**: what a user who spends every credit would cost in AI, and that as a share of the plan price, from the real cost per credit over the last 30 days (or an estimate until there's data). |
| D14 | Users see their credits (used and left this month) in their Settings, and a clear message when they run out, when Free AI is paused, or when AI is unavailable. |
| D15 | **Custom prompts stay** (plans that include them), run on the app key, with a length limit; the prompt test costs credits like any call. |
| D16 | Users' saved AI keys are deleted and the columns dropped. No notice needed (the app isn't publicly launched yet). |
| D17 | AI usage: calls on the app key are the "App key" kind (the old admin kind); rows from before the change keep "User's own key". |
| D18 | Public pages, Privacy, Terms, llms.txt, guides, the knowledge base and the onboarding tour stop mentioning user keys. Privacy names the AI providers as service providers that process data on our account. |
| D19 | Open question for phase 2: the existing "Add with AI per month" plan limit overlaps with credits. Proposal: retire it once credits are live. |

## Phases

| Phase | What | Status |
|---|---|---|
| 1 | UI (mock data): Settings → AI with both areas, primary and backup keys, model groups, key test panel; AI credits card (weights, Free plan cap); plan editor credits field with cost at full use; user credits meter and out-of-credit states | In progress |
| 2 | Schema: keys and models per area and slot, test results, credit weights, Free cap, plan credits, usage log slot and fallback reason; drop user key columns | Not started |
| 3 | Engine: central key, model groups, failover and skip, logging, real key tests, alerts and their email templates | Not started |
| 4 | Credits and the Free cap enforced; user messages; plan editor and meter on real data | Not started |
| 5 | Remove user-side keys: Settings → AI provider, key actions, ATS/email log/salary/topic key states, admin Users column, dashboard funnel step | Not started |
| 6 | Copy: homepage, pricing, AI mock interviews FAQ, llms.txt, Privacy, Terms, guides, knowledge base, onboarding tour | Not started |
| 7 | Checks | Not started |
