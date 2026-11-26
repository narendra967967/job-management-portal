#!/usr/bin/env bash
# Trigger a JMP cron route from the AWS host's scheduler (crontab / systemd timer).
#
#   Usage:   jmp-cron.sh <sync|purge|ai|broadcasts|reminders|interviews|prices>
#   Needs:   APP_URL       e.g. https://app.example.com  (the app's base URL)
#            CRON_SECRET   must match the server's CRON_SECRET
#
# Both routes are safe to call on a schedule:
#   - sync  gates each user by their own interval AND skips during quiet hours.
#   - purge is a no-op unless Lead retention is enabled in admin Settings.
#   - ai    reads forwarded emails waiting for the AI reader (usually none).
#   - broadcasts  starts due scheduled broadcasts and sends queued emails, paced.
#   - reminders   emails plan-ending reminders (once per user per day; safe to repeat).
#   - interviews  mock interview upkeep: closes dropped interviews, retries reports, expiry.
#   - prices      daily AI model price update from OpenRouter's public list (safe to repeat).
set -euo pipefail

route="${1:-}"
case "$route" in
  sync)  path="/api/cron/gmail-sync" ;;
  purge) path="/api/cron/purge-leads" ;;
  ai)    path="/api/cron/ai-intake" ;;
  broadcasts) path="/api/cron/broadcasts" ;;
  reminders) path="/api/cron/plan-reminders" ;;
  interviews) path="/api/cron/mock-interviews" ;;
  prices) path="/api/cron/ai-prices" ;;
  *) echo "usage: $0 <sync|purge|ai|broadcasts|reminders|interviews|prices>" >&2; exit 2 ;;
esac

: "${APP_URL:?set APP_URL (e.g. https://app.example.com)}"
: "${CRON_SECRET:?set CRON_SECRET}"

curl -fsS -X POST "${APP_URL}${path}" \
  -H "Authorization: Bearer ${CRON_SECRET}" \
  -o /dev/null -w "[$(date -u +%FT%TZ)] ${route} -> %{http_code}\n"
