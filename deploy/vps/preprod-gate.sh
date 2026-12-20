#!/usr/bin/env bash
# The password in front of preprod.jobtiva.in (nginx/preprod-gate.conf).
# Run as root (ssh ubuntu@…, then sudo -i):
#
#   ./preprod-gate.sh add <name>      # new password for a person; again = replace it
#   ./preprod-gate.sh on              # close preprod (safe to run again after a change)
#   ./preprod-gate.sh list            # who has a password
#   ./preprod-gate.sh remove <name>   # take someone's access away
#   ./preprod-gate.sh off             # open preprod to everyone again
#
# add and remove work right away. Prod and the portfolio are never touched.
set -euo pipefail

KIT="$(cd "$(dirname "$0")" && pwd)/nginx"
HOST=preprod.jobtiva.in
SITE="/etc/nginx/sites-available/$HOST.conf"
SNIPPET=/etc/nginx/snippets/preprod-gate.conf
LIMIT=/etc/nginx/conf.d/preprod-gate-limit.conf
USERS=/etc/nginx/preprod-users
BACKUP=/root/nginx-backup-preprod-gate
INCLUDE="include snippets/preprod-gate.conf;"

usage() { echo "usage: $0 on | off | list | add <name> | remove <name>" >&2; exit 2; }
fail() { echo "!! $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || fail "Run this as root (sudo -i)."

CMD="${1:-}"; NAME="${2:-}"
case "$CMD" in
  add | remove) [[ "$NAME" =~ ^[a-z0-9-]{2,32}$ ]] || fail "Give a name in small letters, numbers or hyphens: $0 $CMD narendra" ;;
  on | off | list) ;;
  *) usage ;;
esac

# Everyone except $NAME, into a private temp file beside the real one, so the
# swap is a single rename and nginx never reads half a file.
others() {
  TMP="$(mktemp "$USERS.XXXXXX")"
  trap 'rm -f "$TMP"' EXIT
  if [ -f "$USERS" ]; then awk -F: -v n="$NAME" '$1 != n' "$USERS" > "$TMP"; fi
}
save_users() { chown root:www-data "$TMP"; chmod 640 "$TMP"; mv "$TMP" "$USERS"; }

# What a visitor without a password gets. Only nginx's own 401 carries this
# header, so the app's 401s can't be mistaken for the gate.
asks_for_password() {
  local headers
  headers="$(curl -sk -o /dev/null -D - --max-time 10 --resolve "$HOST:443:127.0.0.1" "https://$HOST$1" "${@:2}")" \
    || fail "https://$HOST$1 didn't answer on this server, so the gate couldn't be checked."
  grep -qi '^www-authenticate: basic' <<< "$headers"
}

# Before a change: keep a copy of every file it touches. If nginx won't accept
# the result, undo puts them all back, because a broken file left behind would
# stop nginx at its next restart and take prod down with it.
FILES=("$SITE" "$SNIPPET" "$LIMIT")
save_files() {
  SAVED="$BACKUP/$(date -u +%Y%m%d-%H%M%S)"
  mkdir -p -m 700 "$BACKUP" "$SAVED"
  local f
  for f in "${FILES[@]}"; do if [ -f "$f" ]; then cp -p "$f" "$SAVED/"; fi; done
}
undo() {
  local f
  for f in "${FILES[@]}"; do
    if [ -f "$SAVED/${f##*/}" ]; then cp -p "$SAVED/${f##*/}" "$f"; else rm -f "$f"; fi
  done
}
apply() {
  if ! nginx -t; then
    undo
    fail "nginx didn't accept the change, so every file was put back. Nothing changed."
  fi
  systemctl reload nginx
  sleep 1   # the old workers finish their requests
}

case "$CMD" in
  list)
    if [ -s "$USERS" ]; then cut -d: -f1 "$USERS"; else echo "Nobody has a password yet."; fi
    ;;

  add)
    # Made here, never typed: 96 random bits can't be guessed, which is also why
    # a quick hash is fine. nginx checks it on every request, and a slow hash
    # would hand strangers a way to keep this small server busy.
    PASS="$(openssl rand -hex 12)"
    others
    printf '%s:%s\n' "$NAME" "$(printf %s "$PASS" | openssl passwd -apr1 -stdin)" >> "$TMP"
    save_users
    echo "Name:     $NAME"
    echo "Password: $PASS"
    echo "Save it in Bitwarden now. It isn't shown again."
    ;;

  remove)
    grep -q "^$NAME:" "$USERS" 2>/dev/null || fail "$NAME has no password here. See: $0 list"
    others
    save_users
    echo "$NAME can't open preprod any more."
    [ -s "$USERS" ] || echo "Nobody is left on the list, so nobody can open preprod."
    ;;

  on)
    [ -s "$USERS" ] || fail "Add at least one person first: $0 add <name>"
    [ -f "$SITE" ] || fail "$SITE isn't there."
    save_files
    install -m 644 "$KIT/preprod-gate.conf" "$SNIPPET"
    install -m 644 "$KIT/preprod-gate-limit.conf" "$LIMIT"
    # In every server block for preprod (Certbot splits it into a port 80 and a
    # port 443 one), after removing any earlier copy of the line.
    sed -E -i -e '/^[[:space:]]*include snippets\/preprod-gate\.conf;/d' \
      -e "s|^([[:space:]]*)server_name[[:space:]]+${HOST//./\\.};.*|&\n\1$INCLUDE|" "$SITE"
    apply
    asks_for_password /login || fail "preprod still opens without a password. Look at $SITE: '$INCLUDE' must be inside the block that listens on 443."
    if asks_for_password /api/webhooks/razorpay -X POST; then fail "Razorpay's notices are being asked for a password too. Check $SITE for another copy of that address."; fi
    echo "Preprod is closed. Only the people on this list can open it:"
    cut -d: -f1 "$USERS"
    ;;

  off)
    [ -f "$SITE" ] || fail "$SITE isn't there."
    save_files
    sed -E -i '/^[[:space:]]*include snippets\/preprod-gate\.conf;/d' "$SITE"
    apply
    if asks_for_password /login; then fail "preprod still asks for a password. Check $SITE."; fi
    echo "Preprod is open to everyone. Close it again with: $0 on"
    ;;
esac
