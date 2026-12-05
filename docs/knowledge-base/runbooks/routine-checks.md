---
title: Routine checks, what to look at and how often
category: Runbooks
summary: The recurring checks that keep Jobtiva safe and quick: the release check before every prod release, a restore test every three months (next March 5, 2027), and a few server glances. Most take minutes.
keywords: routine, maintenance, checklist, schedule, how often, regular checks, health check, security review, roadmap, quarterly, monthly, what should I check
---

Most of the protection runs by itself: nightly backups, the uptime monitor, request limits, automatic security updates on the server. What's left for a person is short, and it's easy to forget because nothing breaks the day you skip it. Here it is in one place.

| When | What | Where it's explained |
|---|---|---|
| Before every prod release | `npm run check:release`, with the dev server running. Don't promote if anything fails | Deploying |
| Every three months | Restore last night's backup into a scratch database and compare it with prod. **Next: March 5, 2027** | Backups and restoring |
| When pages feel slow, or monthly once traffic grows | `./slow-queries.sh` on the server | Server operations |
| Now and then | `logs/backup.log` shows the Drive copy succeeding; `free -h` shows swap under about 1 GB; `df -h` shows disk to spare | Server operations, Backups |
| Now and then | The Amazon SES account dashboard: bounce and complaint rates near zero | Email delivery |
| After a big change to a public page | Lighthouse on a phone profile, in a window with no browser extensions (they add warnings that aren't ours) | This page |
| After editing a server env file | The fingerprint check, to confirm prod and preprod still don't share a secret | Where every secret lives |

The uptime monitor (Better Stack) watches both sign-in pages every 3 minutes and alerts the owner when one goes down, so there's nothing to check there unless an alert arrives.

## The last results, for comparison

Checked December 5 and 6, 2026:
- **Lighthouse** scores (performance, accessibility, best practices, SEO): homepage 98, 100, 96, 100; sign-in 95, 95, 73, 100 (reCAPTCHA's cookies cost the best-practices points, and it's needed). The leads page scores low on SEO on purpose, because it's kept out of search.
- **Slow queries:** nothing above about 11 ms.
- **Restore:** the backup matched prod.

A result much worse than these is worth a look even if nothing seems broken yet.

## Where the full plan lives

The security, data safety and speed roadmap is the Word file `docs/security/Jobtiva-security-roadmap.docx` in the repository. It lists every check with its status and what was deliberately left out, so the setup doesn't grow beyond what a site this size needs. Phases 1 and 2 are done and live, and Phase 3 is down to the routine above.
