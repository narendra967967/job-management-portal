# Central AI: one app key, backup keys, AI tokens per plan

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
| D10 | **AI tokens** (owner, 2026-11-26, replacing credits): usage is counted in tokens, input and output together as one number, exactly as the provider reports them for each call. No per-feature weights. |
| D11 | Each plan has **AI tokens per month** (blank = unlimited). The allowance resets on the 1st of each calendar month (IST). Yearly plans get the same monthly allowance, reset monthly. When a user reaches it, their AI features stop until the reset; the call that crosses the line finishes (we only know a call's tokens after it ends). Paid plans are limited only by their allowance. |
| D12 | **Free plan cap**, shared by all Free-plan users, on top of their own allowance, in tokens: 1.3 million a day or 20 million a month, whichever is reached first (admin-editable; about ₹20 and ₹300 on gpt-6-luna). When reached, AI pauses for Free-plan users until midnight IST (day) or the 1st (month). |
| D13 | The plan editor shows the **cost at full use**: what a user who spends every token would cost in AI, and that as a share of the plan price after GST and the gateway fee, from the real cost per million tokens over the last 30 days (or an estimate until there's data). A token budget limits usage, not money: a pricier model makes the same tokens cost more, which this line shows. |
| D14 | Users see the **share of this month's AI used** as a percentage (a warning from 80%), never raw tokens; admins see exact tokens. Users get a clear message when they run out, when Free AI is paused, or when AI is unavailable. |
| D15 | **Custom prompts stay** (plans that include them), run on the app key, with a length limit; the prompt test counts its tokens like any call. Admin-side AI (knowledge base, price lookup, key tests) and mock interviews don't count against users' tokens. |
| D16 | Users' saved AI keys are deleted and the columns dropped. No notice needed (the app isn't publicly launched yet). |
| D17 | AI usage: calls on the app key are the "App key" kind (the old admin kind); rows from before the change keep "User's own key". |
| D18 | Public pages, Privacy, Terms, llms.txt, guides, the knowledge base and the onboarding tour stop mentioning user keys. Privacy names the AI providers as service providers that process data on our account. |
| D19 | The **"Add with AI per month"** plan limit is removed once token limits are enforced (phase 4). |

## Phases

| Phase | What | Status |
|---|---|---|
| 1 | UI (mock data): Settings → AI with both areas, primary and backup keys, model groups, key test panel; AI allowance card (Free plan token caps); plan editor tokens field with cost at full use; user meter (share used) | Done |
| 2 | Schema: ai_keys (area, slot, provider, key, models, last test) with the current admin and module keys copied in; ai_settings (Free caps, skip-primary and alert state); plans.ai_tokens_monthly; ai_usage_log key slot, fallback reason and Free-plan flag. Nothing is dropped yet: old columns go when the code stops reading them (phases 4 and 5) | Done (migration 0077) |
| 3 | Engine: central key, model groups, failover and skip, logging, real key tests, alerts and their email templates | Not started |
| 4 | Token allowance and the Free cap enforced; user messages; plan editor and meter on real data; drop plans.limit_ai_add_monthly; raise the AI usage log's minimum retention to 35 days (monthly totals are summed from it) | Not started |
| 5 | Remove user-side keys: Settings → AI provider, key actions, ATS/email log/salary/topic key states, admin Users column, dashboard funnel step; drop the user key columns and the old admin and module key columns | Not started |
| 6 | Copy: homepage, pricing, AI mock interviews FAQ, llms.txt, Privacy, Terms, guides, knowledge base, onboarding tour | Not started |
| 7 | Checks | Not started |
