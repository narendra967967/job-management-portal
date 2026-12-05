#!/usr/bin/env bash
# Nightly backup: both databases + both upload volumes.
#   local:  /srv/jobtiva/backups/<stamp>/   (kept 14 days)
#   remote: rclone crypt remote "gdrive-crypt:<stamp>/" (kept 30 days): encrypted
#           before it leaves the server; its passphrase lives in Bitwarden, not here.
# Until "gdrive-crypt" is set up, falls back to the plain "gdrive:jobtiva-backups"
# remote with a warning, and skips the off-site copy if neither exists.
set -euo pipefail

ROOT=/srv/jobtiva
DEST="$ROOT/backups"
STAMP="$(date -u +%Y-%m-%d_%H%M)"
OUT="$DEST/$STAMP"
CRYPT_REMOTE="gdrive-crypt:"
PLAIN_REMOTE="gdrive:jobtiva-backups"
umask 077
mkdir -p "$OUT"
cd "$ROOT"

echo "[$(date -u +%FT%TZ)] backup $STAMP"
for db in jmp_prod jmp_preprod; do
  docker compose exec -T postgres pg_dump -U postgres -Fc "$db" > "$OUT/$db.dump"
  echo "  db $db: $(du -h "$OUT/$db.dump" | cut -f1)"
done
for env in prod preprod; do
  docker run --rm -v "jobtiva_uploads-$env:/data:ro" alpine tar czf - -C /data . > "$OUT/uploads-$env.tar.gz"
  echo "  uploads $env: $(du -h "$OUT/uploads-$env.tar.gz" | cut -f1)"
done

# Local retention.
# Local retention (pre-deploy/ is deploy.sh's own folder; it keeps its newest 5 dumps).
find "$DEST" -mindepth 1 -maxdepth 1 -type d ! -name pre-deploy -mtime +14 -exec rm -rf {} +

# Off-site copy: encrypted when the crypt remote exists.
REMOTE=""
if command -v rclone >/dev/null 2>&1; then
  if rclone listremotes | grep -qx 'gdrive-crypt:'; then
    REMOTE="$CRYPT_REMOTE"
  elif rclone listremotes | grep -qx 'gdrive:'; then
    REMOTE="$PLAIN_REMOTE"
    echo "  WARNING: off-site copy is NOT encrypted; set up the 'gdrive-crypt' remote (runbook: Backups and restore)" >&2
  fi
fi
if [ -n "$REMOTE" ]; then
  rclone copy "$OUT" "${REMOTE%/}/$STAMP"
  rclone delete --min-age 30d "$REMOTE" || true
  rclone rmdirs --leave-root "$REMOTE" || true
  echo "  off-site: copied to ${REMOTE%/}/$STAMP"
else
  echo "  WARNING: no rclone remote configured — off-site copy skipped" >&2
fi
echo "[$(date -u +%FT%TZ)] backup done"
