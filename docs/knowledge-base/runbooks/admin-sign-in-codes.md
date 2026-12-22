---
title: Admins can't get the sign-in code
category: Runbooks
summary: Admin sign-in needs a code emailed after the password. If email is down and no admin can get in, set ADMIN_2FA_FORCE_OFF=true on the server, fix email, then remove it.
keywords: admin code, admin sign-in code, two-factor, 2fa, otp, locked out, admin login, no code, email down, ADMIN_2FA_FORCE_OFF
---

Every admin signs in with their password and then a 6-digit code emailed to them. If that email can't be delivered, nobody can finish an admin sign-in. There's no bypass in the app on purpose; the way round it lives on the server.

## Check the simple things first

- **Spam and the newest code.** Only the newest code works, for 5 minutes. **Send a new code** appears after 30 seconds.
- **A signed-in admin.** Anyone already signed in stays signed in. If an admin still has a session, look at **Monitoring → Sent emails** for the failed "Admin sign-in code" and at **Settings → Email delivery** (Send a test email), and fix delivery from there. You can stop here.
- **One admin only.** If only one admin is missing their codes, the problem is their mailbox, not the app. Another admin can check **Sent emails**.

## If nobody can get in

Use the server switch. `ADMIN_2FA_FORCE_OFF=true` makes admin sign-in skip the code; the password is still needed. Do one environment at a time, and turn it off again as soon as email works.

1. Connect to the server and become the deploy user with `sudo -iu deploy`, then `cd /srv/jobtiva`.
2. Add the switch to that environment's env file:
   `echo 'ADMIN_2FA_FORCE_OFF=true' >> env/prod.env`
3. Recreate the app container so it reads the file: `docker compose up -d --no-deps app-prod`. A plain restart doesn't reload env files.
4. Sign in as admin with just the password. Fix email in **Settings → Email delivery** and send a test.
5. Take the switch out and recreate the container:
   `sed -i '/^ADMIN_2FA_FORCE_OFF=/d' env/prod.env`, then `docker compose up -d --no-deps app-prod`.
6. Sign out and back in to check the code arrives. The next admin sign-in switches the code back on by itself.

## "Too many wrong passwords for this email"

After 10 wrong passwords for an admin's email in 15 minutes, that admin's sign-in pauses for 15 minutes, right password included. Usually waiting is enough, or another admin resets the password in **Users**. If someone keeps it paused on purpose and there's no other admin, clear it from the server: `docker compose exec -T postgres psql -U postgres -d jmp_prod -c "delete from sign_in_failures where side = 'admin'"`. Then sign in straight away, and change the password if it might be known.

Anyone with the server can do this, so the server login is what really protects admin access. Keep SSH keys and the env files private.

For local development, put `ADMIN_2FA_FORCE_OFF="true"` in `.env.local` and restart `npm run dev`. On a local machine, codes for `.test` addresses are also printed in the dev server's log, since no email goes out for them.
