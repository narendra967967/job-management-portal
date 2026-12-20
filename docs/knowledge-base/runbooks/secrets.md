---
title: Where every secret lives, and how to change one
category: Runbooks
summary: App secrets are in the server's env files, service keys (AI, email, payments, reCAPTCHA) encrypted in the database, deploy keys in GitHub. All belong in Bitwarden too. Some can't be changed without signing everyone out.
keywords: secrets, rotate, rotation, change secret, leaked key, env file, BETTER_AUTH_SECRET, APP_ENCRYPTION_KEY, CRON_SECRET, INBOUND_SECRET, database password, github secrets, deploy key, bitwarden, api key
---

Nothing secret is ever in git. This page says where each one lives, what it protects, and what happens when you change it. It never holds the values themselves; those belong in **Bitwarden**, one item per secret, so you can rebuild the server from scratch if you ever have to.

## On the server, in env files

As the deploy user in `/srv/jobtiva`. Prod and preprod each have their own file, and **every value should differ between the two**, so a leak on preprod never opens prod. The one exception is `INBOUND_SECRET`, below.

| Secret | File | What it protects |
|---|---|---|
| `BETTER_AUTH_SECRET` | `env/prod.env`, `env/preprod.env` | Signs sign-in sessions and cookies. Also encrypts users' Google (Gmail) connection tokens and signs one-time codes and unsubscribe links |
| `APP_ENCRYPTION_KEY` | same | Encrypts the service keys kept in the database (next section) |
| `CRON_SECRET` | same | Lets the scheduled jobs call the app; any other caller gets 401 |
| `INBOUND_SECRET` | `env/prod.env`, `env/preprod.env` **and** `env/mail-in.env` | Lets the mail receiver hand forwarded alerts to the app. One receiver serves both environments, so it's deliberately the **same** value in all three files |
| `DATABASE_URL` (contains the DB password) | same | The app's connection to its own database |
| `POSTGRES_PASSWORD`, `PROD_DB_PASSWORD`, `PREPROD_DB_PASSWORD` | `.env` | The database's admin and per-environment passwords |
| `GOOGLE_CLIENT_SECRET` | `env/*.env` | The Google sign-in app used to connect Gmail |
| `ADMIN_2FA_FORCE_OFF`, `RECAPTCHA_FORCE_OFF` | `env/*.env` | Not secrets: emergency switches, normally empty |

Changing any of these means editing the file, then `docker compose up -d --no-deps app-prod` (or `app-preprod`, or `mail-in`). A plain restart doesn't reload env files.

## In the database, encrypted

These are entered in admin and stored encrypted with `APP_ENCRYPTION_KEY`; admin only ever shows their last four characters.

| Secret | Entered in |
|---|---|
| App AI and Mock interviews AI keys (primary and backup) | Settings → AI, and Mock interviews → Interview settings → AI service |
| Amazon SES access key secret | Settings → Email delivery |
| SMTP password (the Hostinger fallback) | Settings → Email delivery |
| Razorpay key secret and webhook secret | Settings → Payments |
| reCAPTCHA secret key | Settings → Security |

To change one, create the new key at the provider, paste it into its admin screen, test it there, then delete the old key at the provider.

## Elsewhere

| Secret | Where | Notes |
|---|---|---|
| `VPS_SSH_KEY`, `VPS_KNOWN_HOSTS`, `VPS_HOST`, `VPS_USER` | GitHub → Settings → Secrets and variables → Actions | The deploy key lets GitHub log in as `deploy` to ship releases. It has no passphrase, so keep it for deploys only |
| Preprod's passwords, one per person | Bitwarden. The server keeps only hashes, in `/etc/nginx/preprod-users` | Let a tester open preprod at all. To replace one, run `./preprod-gate.sh add <name>` as root |
| Your laptop SSH key | `~/.ssh/id_ed25519`, with a passphrase | Your own way into the server |
| Backup encryption passwords (two) | The server's rclone config, and Bitwarden | Without them nobody can read the Google Drive backups, us included. Proved from Bitwarden on December 5, 2026 |
| AWS, Google Cloud, Razorpay, HostingRaja, GitHub accounts | Their own sign-ins | Each should have its own two-step login |
| Admin accounts in the app | Each admin's password, plus the emailed code | The admin's mailbox should have two-step login too |

## What changing each one breaks

Most are quiet swaps. These need care:

- **`BETTER_AUTH_SECRET`:** everyone is signed out, users and admins. Users who connected Gmail have to connect it again, codes already emailed stop working, and unsubscribe links in emails already sent stop working. Change it only if it may have leaked.
- **`APP_ENCRYPTION_KEY`:** every encrypted key in the table above becomes unreadable. Before changing it, have each one ready to paste again; after changing it, re-enter them all, and AI, email and payments are off until you do. Never change it without that list in hand.
- **`INBOUND_SECRET`:** change it in all three files together (`env/prod.env`, `env/preprod.env`, `env/mail-in.env`), then recreate `app-prod`, `app-preprod` and `mail-in`, or forwarded alerts are refused until they match.
- **Database passwords:** change the role's password in Postgres first (`ALTER ROLE … PASSWORD …`), then the env file, then recreate the app. The other way round takes the app down until both agree.
- **`CRON_SECRET`:** nothing to coordinate; the job runner reads the same file.

## If a secret may have leaked

Change it first, then look into how. The order that keeps the site running: create the new value, put it in place, recreate the container, check the site works, then revoke the old one at the provider. Record the change in Bitwarden straight away.

## Checking prod and preprod don't share a value

Become the deploy user first (`sudo -iu deploy`; don't wrap the block in `sudo … bash -c`, which scrambles it), then paste this. It compares fingerprints without printing anything secret, and refuses to compare when a file or value is missing, so two blanks can't pass as "the same":

```bash
cd /srv/jobtiva && echo "I am $(whoami) in $(pwd); env files:" && ls env/
for f in env/prod.env env/preprod.env; do [ -s "$f" ] || echo "STOP: $f is missing or empty"; done
for k in BETTER_AUTH_SECRET APP_ENCRYPTION_KEY CRON_SECRET; do
  a=$(grep "^$k=" env/prod.env | cut -d= -f2-); b=$(grep "^$k=" env/preprod.env | cut -d= -f2-)
  if [ -z "$a" ] || [ -z "$b" ]; then echo "$k: not set in one of the files"; continue; fi
  [ "$(printf %s "$a" | sha256sum)" = "$(printf %s "$b" | sha256sum)" ] && echo "$k: SAME in prod and preprod" || echo "$k: different"
done; unset a b
```

Every line should say "different". (`INBOUND_SECRET` is left out because it's meant to be the same.) Checked on December 5, 2026: all three different.
