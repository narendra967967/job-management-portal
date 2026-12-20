---
title: How a deploy works, and rolling one back
category: Runbooks
summary: Pushing to preprod deploys preprod. Pushing to prod deploys prod after an approval click. Each deploy builds the image in GitHub, runs its migrations, switches the container and rolls back by itself if the health check fails.
keywords: payments-checks, production build, guides missing after deploy, articles missing after deploy, deploy, release, preprod, prod, migrations, rollback, roll back, github actions, ci, promote, check:release, release check, before release, run all checks
---

Both environments run on one server, as separate containers with separate databases. Work happens on `narendra`; the owner merges and pushes.

| Push to | Workflow | Deploys |
|---|---|---|
| `preprod` | Deploy preprod | Preprod, right away |
| `prod` | Deploy prod | Prod, after the owner approves it in GitHub |

## What a deploy does

1. GitHub builds the image on an ARM runner, matching the server, unless that exact commit's image is already there.
2. The image is shipped to the server and `deploy.sh` runs.
3. **The database is backed up, then migrations run from the new image**, against that environment's database. The backup goes to `backups/pre-deploy/` (newest 5 kept); if it fails, the deploy stops before migrating. A deploy with new migrations needs nothing extra.
4. The container switches to the new image.
5. It checks `/login` responds. If not, it switches back to the previous image and the deploy fails.
6. The newest 3 images are kept for rollback.

On start, the app also syncs the admin knowledge base from `docs/knowledge-base`. The container log shows a line like `knowledge base sync: 0 added, 2 updated, 0 removed, 29 unchanged`, plus a warning for any file it skipped.

## Before every prod release: one command

With the dev server running locally (`npm run dev`), run:

```bash
npm run check:release
```

It runs the type-check, lint, an audit of production packages (fails on any high or critical issue), and then every check script that works against the local app and database, one after another, since several of them change settings and put them back. It ends with a table and says either "All steps passed. Safe to release." or how many steps failed. If the dev server isn't running it fails on purpose, so a release can't go out half-checked. A full run takes about seven minutes.

Wait for the result before promoting prod. If a single app check fails with an HTTP 500, run that one script again on its own (the command is in its file's header) before deciding: the local dev server sometimes answers 500 while it compiles a page for the first time. That happened on December 6, 2026, when page-secret-checks hit a 500 on the admin Data retention page and passed on the re-run. A failure that comes back on the re-run is real, so don't release.

Two checks need their own setup and aren't in it: **forwarding-checks** (the app and mail-in containers) and **payments-checks** (a production build). Run those before releasing changes to forwarded alerts or payments. The payments one is explained below; for forwarding, the setup is at the top of the script.

## Before deploying knowledge base changes

Run the knowledge base checks locally, after a sync, from the repo root:

```bash
node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/kb-checks.mts
```

It confirms every knowledge base page and action needs an admin, that every article parses and holds nothing shaped like a secret, that odd search input is safe, and that a set of known questions still finds the right article. Add `APP_URL=http://127.0.0.1:3100` with a production build running there to also check the pages turn signed-out visitors away. It never calls the AI. When an article changes enough that a known question finds something else, update the list in the script.

## Before deploying changes to emails

Anything that touches an automatic email, its sender or Email templates gets its own check:

```bash
node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/email-templates-checks.mts
```

It fails if an email can't be filled in, if saving would let a broken placeholder through, if unsafe HTML survives cleaning, or if any code sends email without going through a template (broadcasts and the two test emails in Settings → Email delivery are the only ones allowed to). It also saves wording for one email for a moment to prove the fallback works, then puts back exactly what was there. Nothing is ever sent.

Changes to how email is sent (the mailer, SMTP or Amazon SES) have a second check:

```bash
node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/email-delivery-checks.mts
```

It never contacts AWS. It runs its own stand-in for the SES API and confirms that the chosen service is the one used, that requests are signed and never carry the secret key, that the admin screen never receives it, that unsubscribe headers survive, that AWS errors come out in plain words, and that an incomplete SES setup fails rather than quietly using SMTP. Its test SES details are made up and assembled when it runs, so secret scanners don't mistake them for real keys. They're saved for a moment and then removed, leaving the table exactly as it was.

## Before deploying Mock interviews changes

Anything that touches AI interviews (booking, the interviewer, reports, the allowance, AI interview payments or Interview settings) gets its check. Run it with the app running locally; the dev server on port 3000 is fine:

```bash
APP_URL=http://localhost:3000 node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/mock-interviews-checks.mts
```

It confirms signed-out visitors and candidate accounts are turned away from every AI interview page and action, that nobody can open, answer or edit someone else's interview, and that the allowance can't be spent twice, even by bookings made at the same moment. Paid bookings must charge the level's rate for the length, with the discount only when it's switched on, and one payment confirmed three times must still give one booking, one order and one receipt. Unusable AI replies must never become a report, the module key must stay out of every page and browser script, and Coming soon must refuse the actions as well as hide the pages.

It never calls OpenAI, Razorpay or a mail server: inside the script those are stand-ins, and its HTTP requests are all ones that must be refused before any of that happens. It flips Interview settings, the Razorpay row, the Free plan's allowance and ui-test's plan while it runs, then puts every one back exactly and deletes the bookings and orders it made. The price checks need Billing complete locally and fewer than 7 payment orders on ui-test in the last hour.

## Before deploying AI interview package changes

Anything that touches AI interview packages (prices, the editor, buying, credits, booking with a credit, the sales page or the reminder) has its own check, also part of `npm run check:release`:

```bash
node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/interview-packs-checks.mts
```

It works through the price maths and guardrails, then the database guards (inside a transaction it rolls back), then a real purchase on ui-test with Razorpay stood in: one order at the package price, a payment confirmed twice giving one purchase, a wrong amount refused, credits that add up to what was earned, an invoice line per type, and a package edited after checkout still selling what was frozen. Then it books: a different level or length never takes a credit, two bookings at the same moment each take their own credit and none twice, an expired credit is skipped, and the reminder goes out once. Archived packages and Coming soon refuse to sell. It makes a throwaway package, switches AI interviews to Open if they weren't, and afterwards deletes everything it made for ui-test and puts the switch and invoice counters back.

## Before deploying AI changes

Anything that touches how AI is called (the keys in Settings → AI, failover to the backup, the model groups, plan AI tokens, or the alerts) gets the central AI check. Run it with the app running locally:

```bash
APP_URL=http://localhost:3000 node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/central-ai-checks.mts
```

It walks the primary key through every error that should or shouldn't hand the call to the backup: 401, 402 and 403 and running out of quota switch and park the primary for 10 minutes, a plain 429 retries once first, 404 and server errors switch for that call only, and a 400 or an unreadable reply never switches. It confirms both alerts are raised, that the day, month and free-plan limits stop a call before it reaches the provider, that subscribers keep the limits they bought when a plan is edited, that only admins can save or test keys, and that no key or its ciphertext appears in either settings page. Users must never see a provider's own error text.

No AI provider is called: the script answers in their place and adds a fake backup key for the run. Admins are set inactive while alerts can fire, so no email goes out. It puts back the backup key row, the skip and alert state, ui-test's plan and limits, the plan's AI tokens and the free total, and deletes the usage rows it made.

## Before deploying payment or invoice changes

Anything that touches checkout, billing details, orders or invoices gets the invoice check. Run it with the app running locally:

```bash
APP_URL=http://localhost:3000 node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/invoices-checks.mts
```

It confirms every paid order has exactly one invoice, the numbers in each series run without gaps, and test payments stay out of the real series. It also checks that the database refuses to change or delete an invoice or delete an order, that nobody can pay without billing details, and that one person can't open another's invoice. It issues invoices for two throwaway test orders to prove two requests at once still give one invoice, then removes them and puts the counters back. Nothing is emailed and Razorpay isn't contacted.

Then the payments security check, which needs a production build made the way the Docker image makes it. Stop the dev server first, because a build while it runs breaks it:

```bash
npx next build
npx next start -p 3000
```

Leave that running, and in a second terminal:

```bash
APP_URL=http://localhost:3000 ACTION_MANIFEST=.next/server/server-reference-manifest.json node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/payments-checks.mts
```

Use `npx next build`, not `npm run build`. That one builds differently and leaves out admin actions no page uses, so the check stops with "action … not in manifest". Lines saying "create order failed: Authentication failed" are expected, because it uses made-up Razorpay keys. It puts the gateway, Billing and the test account's plan back at the end, and says so.

After a deploy that brings invoices for the first time, set the business **State** in Settings → Billing straight away. Until it's set, Billing counts as incomplete and online payment shows "Request this plan".

## Before deploying sign-in changes

Admins sign in with a password and then a code emailed to them (since migration 0083). Before deploying to an environment for the first time with this, send a test from **Settings → Email delivery** there and check it arrives, because without working email no admin can finish signing in. If it ever happens anyway, the runbook **Admins can't get the sign-in code** has the server switch.

## Content doesn't travel with a deploy

A deploy brings code, database changes and this knowledge base. It doesn't bring what admins write, because each environment has its own database. After deploying, carry these over with **Export** on one site and **Import** on the other:

| Content | Where |
|---|---|
| How-to guides | Masters → How-to guides |
| Career advice articles | Masters → Career advice |
| Email wording | Masters → Email templates |

Deploy first, then import. The preview shows every change before it's saved, and anything marked Active or Published in the file is live the moment it's imported. Popups, plans, prices, interview settings and AI prompts have no export, so set those by hand.

## Promote, don't rebuild

To release what preprod tested, point `prod` at the same commit: `git push origin <sha>:prod` with the commit preprod is running (or fast-forward with `git merge --ff-only preprod`). The commit is the same, so the exact image that ran on preprod goes live without being rebuilt.

## Deploys never restart the database

A deploy restarts only that environment's app. Postgres keeps running, so a change to its settings in `docker-compose.yml` (such as the query statistics) takes effect only when someone runs `docker compose up -d --no-deps postgres` on the server. That takes both sites' database away for a few seconds, so pick a quiet moment.

## Rolling back

As the deploy user in `/srv/jobtiva`, run `./deploy.sh prod <older-sha>`. `docker images jobtiva` lists the images still on the server. A rollback doesn't undo migrations. If the older version can't work with the migrated database, restore the pre-deploy backup first (backups runbook), then roll back.

**Keep rollbacks possible.** A release never drops or renames a column, table or setting it has only just stopped using: the previous image may still need it. Stop using it in one release, and remove it in a later one.
