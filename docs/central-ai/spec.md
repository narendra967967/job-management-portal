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
| D11 | Every plan has two **per-user** limits, set in Plans & pricing (blank = unlimited): **AI tokens per day** (resets at midnight IST) and **AI tokens per month** (resets on the 1st, IST). Yearly plans get the same monthly allowance, reset monthly. On the **Free plan**, which a user gets only once, the second limit is the **total for the whole free access** rather than per month. When either limit is reached the user's AI features stop until it resets (the Free total doesn't reset); the call that crosses the line finishes, since a call's tokens are known only after it ends |
| D12 | **No shared pool** (owner, 2026-11-26, replacing the shared Free cap): Free-plan users are limited only by their own per-day and total limits, like every plan. The free allowance is a deliberate one-time investment per user. Settings → AI allowance is removed |
| D13 | The plan editor shows the **cost at full use** per user: for paid plans a month at the monthly limit (and that as a share of the plan price after GST and the gateway fee), for the Free plan the whole free total, plus the most a day can cost. From the real cost per million tokens over the last 30 days (or an estimate until there's data). A token budget limits usage, not money: a pricier model makes the same tokens cost more, which this line shows |
| D14 | Users see **today's and this month's share** of their AI as percentages (a warning from 80%), never raw tokens; admins see exact tokens. Users get a clear message when a limit is reached (today's, this month's, or the Free total) or when AI is unavailable |
| D15 | **Custom prompts stay** (plans that include them), run on the app key, with a length limit; the prompt test counts its tokens like any call. Admin-side AI (knowledge base, price lookup, key tests) and mock interviews don't count against users' tokens. |
| D16 | Users' saved AI keys are deleted and the columns dropped. No notice needed (the app isn't publicly launched yet). |
| D17 | AI usage: calls on the app key are the "App key" kind (the old admin kind); rows from before the change keep "User's own key". |
| D18 | Public pages, Privacy, Terms, llms.txt, guides, the knowledge base and the onboarding tour stop mentioning user keys. Privacy names the AI providers as service providers that process data on our account. |
| D20 | The public pricing and upgrade pages show each plan's AI as an estimate, **"About N AI actions a month"**, worked out from the plan's monthly tokens and the real average tokens per call; unlimited plans say "Unlimited AI" (owner, 2026-11-26). |
| D21 | **Limits are bought, not live** (owner, 2026-11-28): a user's AI limits are copied from the plan onto the user (`user.ai_limits_set`, `ai_tokens_daily`, `ai_tokens_monthly`, migration 0081) when they buy or renew it, sign up, or an admin gives them a plan. A later edit to the plan reaches only new purchases; current subscribers keep theirs until the term ends. Users with no copy (set up earlier) follow the plan's limits until their next purchase. The Terms say so |
| D22 | **Button limits** (owner, 2026-11-29): to stop repeated clicking, six AI buttons have their own limits, Free and paid columns in Settings → AI: prompt Test 5/day, ATS check 3/day, salary insight, outreach draft and fit score 7 per job per week (Monday, IST), Add with AI 50/day. Only tries that work count (`ai_action_uses`, migration 0082) |
| D19 | The **"Add with AI per month"** plan limit is removed once token limits are enforced (phase 4). |

## Phases

| Phase | What | Status |
|---|---|---|
| 1 | UI (mock data): Settings → AI with both areas, primary and backup keys, model groups, key test panel; plan editor per-day and per-month (Free: total) token limits with cost at full use; user meter (today and this month, as shares) | Done |
| 2 | Schema: ai_keys (area, slot, provider, key, models, last test) with the current admin and module keys copied in; ai_settings (skip-primary and alert state); plans.ai_tokens_monthly; ai_usage_log key slot, fallback reason and Free-plan flag (the Free total sums a user's calls made on the Free plan). 0078: plans.ai_tokens_daily; the shared Free cap columns dropped. Nothing is dropped yet: old columns go when the code stops reading them (phases 4 and 5) | Done (migration 0077) |
| 3 | Engine: central key, model groups, failover and skip, logging, real key tests (3a); alerts on the dashboard (Needs attention) and to every admin by email, registered in Email templates under System (3b) | Done |
| 4 | Per-day and per-month (Free: total, kept in ai_free_usage) token limits enforced in aiComplete/aiCompleteVision; user messages (actions, Add lead dialog, alert reader); plan editor saves the limits with the real cost rate (lib/ai-rates.ts); user meter on real shares; pricing cards and comparison show "About N AI actions"; the Add with AI limit and its column dropped (migration 0079); AI usage log minimum retention 35 days | Done |
| 5 | Remove user-side keys: Settings → AI provider, key actions, ATS/email log/salary/topic key states, admin Users column, dashboard funnel step; drop the user key columns and the old admin and module key columns | Done (migration 0080) |
| 6 | Copy: homepage, pricing, AI mock interviews FAQ, llms.txt, Privacy, Terms, guides, knowledge base, onboarding tour | Done (c93b5fe, 4e5b462) |
| 7 | Checks: scripts/security/central-ai-checks.mts (code and schema, user messages, admin-only actions and no key in pages, plan limits and bought limits, failover by error type and alerts) | Done |
