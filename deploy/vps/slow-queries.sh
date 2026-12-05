#!/bin/bash
# The 10 queries that have taken the most database time in one environment
# (security roadmap F1). Run as deploy in /srv/jobtiva:
#
#   ./slow-queries.sh            # prod
#   ./slow-queries.sh preprod
#   ./slow-queries.sh prod --reset   # start counting afresh, e.g. after a fix
#
# Reads Postgres's pg_stat_statements (turned on in docker-compose.yml and
# installed in the "postgres" database, so app backups never include it). It
# shows query shapes with $1, $2 in place of values, so no user data is
# printed. Read-only apart from --reset.
set -euo pipefail
cd "$(dirname "$0")"

ENV="${1:-prod}"
case "$ENV" in
  prod | preprod) ;;
  *) echo "usage: $0 [prod|preprod] [--reset]" >&2; exit 2 ;;
esac
DB="jmp_$ENV"
psql_db() { docker compose exec -T postgres psql -U postgres -d postgres -v ON_ERROR_STOP=1 -P pager=off "$@"; }
THIS_DB="(SELECT oid FROM pg_database WHERE datname = '$DB')"

if [ "${2:-}" = "--reset" ]; then
  psql_db -At -c "SELECT pg_stat_statements_reset(0, $THIS_DB, 0);" >/dev/null
  echo "Query counters for $DB reset."
  exit 0
fi

echo "Slowest queries in $DB, by total time. Counting since: $(psql_db -At -c "SELECT coalesce(to_char(min(stats_since), 'YYYY-MM-DD HH24:MI'), 'nothing yet') FROM pg_stat_statements WHERE dbid = $THIS_DB;") (server time, UTC)"
psql_db -c "
SELECT round(total_exec_time)::bigint        AS total_ms,
       calls,
       round(mean_exec_time::numeric, 1)     AS avg_ms,
       round(max_exec_time::numeric, 1)      AS max_ms,
       left(regexp_replace(query, '\s+', ' ', 'g'), 150) AS query
FROM pg_stat_statements
WHERE dbid = $THIS_DB
  AND query NOT ILIKE '%pg_stat_statements%'
ORDER BY total_exec_time DESC
LIMIT 10;"
