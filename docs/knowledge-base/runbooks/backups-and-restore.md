---
title: Backups and restoring from one
category: Runbooks
summary: Nightly backups of both databases and uploads, on the server (14 days) and encrypted on Google Drive (30 days), plus a database backup before every deploy's migrations. Restoring means recreating the database from a dump.
keywords: backup, restore, restore test, next restore test, google drive, rclone, rclone crypt, gdrive-raw, encrypted backup, backup passwords, bitwarden, database dump, pre-deploy backup, undo a migration, lost data, recover, uploads
---

The nightly backup at 21:30 UTC saves each environment's database and its uploaded files, such as résumés, into `backups/` on the server, and copies them to Google Drive. Local copies are kept for 14 days and Drive keeps 30. If the Google Drive connection (the rclone gdrive remote) isn't set up, the Drive copy is skipped with a warning in logs/backup.log, so check that log now and then. To run one now: `./backup.sh` as the deploy user in `/srv/jobtiva`.

**The Drive copy is encrypted.** `gdrive` is an rclone *crypt* remote layered over the plain `gdrive-raw` Drive remote (server setup guide, deploy/VPS.md), so files are encrypted on the server before upload and Google only ever holds scrambled data. Its two passwords are kept in Bitwarden, never only on the server: without them nobody can read the Drive copies, us included. To confirm on the server, `rclone config show gdrive` should say `type = crypt`.

**Before every deploy**, `deploy.sh` saves that environment's database to `backups/pre-deploy/` (for example `jmp_prod_2026-12-05_1030_4339933.dump`, ending in the commit being deployed) and keeps the newest 5 per environment. If that backup fails, the deploy stops before any migration runs. These dumps stay on the server only.

## Restoring prod

Pick a folder from `backups/`, or bring one back from Drive with `rclone copy gdrive:jobtiva-backups/<stamp> backups/<stamp>` (rclone decrypts it on the way down). Then, as the deploy user in `/srv/jobtiva`:

```bash
S=backups/<stamp>
docker compose stop app-prod
docker compose exec -T postgres dropdb -U postgres jmp_prod
docker compose exec -T postgres createdb -U postgres -O jmp_prod jmp_prod
docker compose exec -T postgres pg_restore -U postgres -d jmp_prod --no-owner --role=jmp_prod < $S/jmp_prod.dump
docker run --rm -i -v jobtiva_uploads-prod:/data alpine sh -c 'rm -rf /data/* && tar xzf - -C /data' < $S/uploads-prod.tar.gz
docker compose start app-prod
```

This replaces everything in prod with the backup, so anything since then is lost. For preprod, use the `preprod` names instead.

To undo a bad migration, use the newest `backups/pre-deploy/jmp_prod_*.dump` in the `pg_restore` line instead, and skip the uploads line (deploys don't touch uploaded files). Then roll the app back to the previous image (deploying runbook).

Test a restore once in a while, too. A backup that has never been restored is a hope, not a backup. The last test was December 5, 2026: a nightly backup from Drive, restored into a scratch database, matched prod. Repeat it **every three months**; the next one is due **March 5, 2027**. After each test, update this paragraph.

## If the whole server is lost

Launch a new server, move the Elastic IP to it, set it up from the deploy kit, and restore the latest dump and files from Google Drive.
