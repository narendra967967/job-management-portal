# AI usage analytics and interview dashboard blocks

Status: **in progress** (started November 25, 2026).

## What the owner asked for

An admin Analytics page showing AI use across every part of the site, and interview
information on the main admin dashboard.

## Owner decisions (November 25, 2026)

1. **A new log table, `ai_usage_log`.** One row per AI call: the feature, whose key paid
   (user / admin / module), provider, model, tokens, ok or failed, how long it took, the
   user, and the estimated cost. Never the prompt or the reply. Kept per admin Settings →
   Data retention, 180 days by default.
2. **Cost is estimated for every key.** Admin sets a price per model (₹ per million
   tokens in, cached in and out). The Mock interviews module key keeps using the prices in
   its Module settings. Calls on users' own keys show their estimate as paid by the user.
3. **The page lives at Monitoring → AI usage.** Tiles by section and key, a trend, and a
   filterable call table, last 7 days by default.
4. **Dashboard blocks:** interview activity, interview revenue and AI cost, interview
   health, and the most-booked kinds of interview, levels and lengths (no average-score
   block).

## How it's built

- `lib/ai-usage-model.ts`: the feature list (`AI_FEATURES`: label, section, key kind),
  section and key labels, the cost formula and failure reasons. A new AI feature gets a
  key here.
- `lib/ai.ts`: every provider call returns its token counts, and the entry points
  (`aiComplete`, `adminAiComplete`, `aiCompleteVision`, `moduleAiChat`) take a required
  `feature` and log each call through `logAiUsage` (`lib/ai-usage.ts`), whether it worked
  or not. Logging never gets in the way of the call.
- Cost is worked out when the row is written, from the prices then in force, so a later
  price change doesn't rewrite history. A model with no price logs a null cost.
- Tables: `ai_usage_log`, `ai_model_prices`; `retention_config.ai_usage_log_days`
  (migration 0075).

## Phases

| Phase | What | Status |
|---|---|---|
| 1 | The log: table, logging in lib/ai.ts, every call tagged, Data retention, checks U1–U2 | Done |
| 2 | Model prices in admin Settings (Settings → AI model prices) | Done |
| 3 | Monitoring → AI usage page (totals by section, feature and key; daily chart; call table) | Done |
| 4 | Dashboard interview blocks (activity, money, health, most-booked); AI interviews list takes filters from the link | Done |
| 5 | Checks and knowledge base | Done |
| 6 | Daily price update: OpenRouter's public list, AI on the admin key for models it lacks (saved as AI estimate), dollar rate from Frankfurter (ExchangeRate-API fallback); a price typed by admin is kept with the newer one beside it; cron job "prices", Update now; checks P1–P3 | Done |
