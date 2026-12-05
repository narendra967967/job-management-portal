---
title: Everyday server tasks: logs, settings changes, memory
category: Runbooks
summary: Run everything as the deploy user in /srv/jobtiva. The containers are app-prod, app-preprod, postgres and mail-in. Changing an env file needs docker compose up -d, not restart, to take effect.
keywords: uptime, better stack, http2, http/2, page speed, site down, down alert, monitor, server, logs, app logs, view logs, see the logs, rate limit, too many requests, 429, slow down a little, blocked ip, nginx limit, error reference, error page, something went wrong, this page ran into a problem, docker compose, env file, restart, memory, disk, ssh, deploy user, psql, mail-in
---

Everything runs as the `deploy` user from `/srv/jobtiva`. Become it with `sudo -iu deploy`; the default `ubuntu` user can't open that folder.

| Task | Command |
|---|---|
| What's running | `docker compose ps` |
| Memory and disk | `docker stats --no-stream`, `free -h`, `df -h` |
| App logs | `docker compose logs -f --tail 100 app-prod` (or `app-preprod`, `postgres`) |
| Email receiver logs | `docker compose logs --tail 50 mail-in` |
| Find an error a user reported | `docker compose logs --since 48h app-prod \| grep -B5 -A20 <reference>` |
| Database shell | `docker compose exec postgres psql -U postgres -d jmp_prod` |
| Change a setting in an env file | Edit `env/prod.env`, then `docker compose up -d app-prod` |
| Free memory when not testing | `docker compose stop app-preprod`; start it again with `docker compose up -d app-preprod` |

**Uptime alerts.** Better Stack (free plan, in the owner's account) opens `https://jobtiva.in/login` and `https://preprod.jobtiva.in/login` every 3 minutes from several places and alerts the owner when one stops loading, and again when it's back. It sees only the public sign-in page. Set up December 5, 2026. An alert means the whole chain failed somewhere (server, nginx, HTTPS, the app or its database), so start with `docker compose ps` and the app log.

**Request limits (nginx).** Each IP may send about 30 sign-in, sign-up or password-reset posts a minute (a burst of 20 first), and about 10 other form posts a second (a burst of 60). Page views, the app's session checks, cron jobs (they call the app directly) and the Razorpay webhook are never limited. Over the limit, nginx answers 429 with a short "Slow down a little" page and a one-minute Retry-After. The limits live in `/etc/nginx/conf.d/jobtiva-limits.conf` and are switched on by `include snippets/jobtiva-limited.conf;` in each site's HTTPS block. Refusals are logged as warnings in `/var/log/nginx/error.log` ("limiting requests"). Many people in India share one mobile IP, so if real users report being blocked, raise the rate in that file and run `nginx -t && systemctl reload nginx`.

**HTTP/2.** Every HTTPS site on the server (prod, www, preprod and the portfolio) answers over HTTP/2 since December 6, 2026, which lets a browser fetch a page's files in parallel over one connection. It's the word `http2` on each `listen … 443 ssl` line in `/etc/nginx/sites-available/`. nginx here is 1.24, where that setting covers the whole of port 443, so it can't be switched on for one site only. If Certbot ever rewrites a site file, check the word is still there (`grep -Rn 443 /etc/nginx/sites-enabled/`). The files from before the change are in `/root/nginx-backup-http2/`.

**Error pages and their reference.** When a page crashes, users see a friendly error page instead of the bare Next.js one: inside the app it keeps the menu and offers Try again, Back to leads and Tell support (which opens a bug ticket with the page and reference filled in); admin and the public site have their own versions. A crash on the server shows a reference number, the same number Next.js writes next to the full error in the app log, so search the log for it as above. A crash in the browser has no reference and isn't in the server log.

**Env changes need `up -d`.** `docker compose restart` keeps the old environment, which catches people out. Prod's app answers on port 3000 and preprod's on 3001, behind Nginx.

## Capacity

The server is a small 2 GB machine with 2 GB of swap and a 20 GB disk. If swap stays in use, stop preprod when you're not testing or move up a size. If the disk fills, shorten local backup retention first. Builds happen in GitHub, never on the server.
