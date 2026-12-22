---
title: How accounts are created, verified and blocked
category: Users and support
summary: Users sign up themselves only while Allow self sign-up is on and a default plan exists; otherwise admins create them. They sign in with a password or an OTP emailed to them. Admins sign in with a password and then an emailed code.
keywords: role filter, customer or admin, admin rows, user roles, sign up, signup, register, verify email, verification link, deactivated, maintenance mode, create user, password policy, cannot sign in, otp, sign in with otp, sign-in code, one-time code, no password, admin code, two-factor, 2fa
---

## Who can sign up

Self sign-up works only while **Allow self sign-up** is on in admin Settings → General **and** a default plan exists. If either is missing, the sign-up page and buttons disappear and `/signup` sends people to sign in. Admins can always create users in admin **Users**, as long as a default plan exists.

New users get the default plan, with an expiry from its access days. The sign-up form says "Free for N days. No card needed." from that plan, and its button reads Start free trial (or Create free account when the plan has no end date). Under the button it says that creating an account means agreeing to the Terms and Privacy Policy, linked; there's no tick box. After submitting, the screen asks them to open the link within 24 hours and says a new link can be requested at log in. The public screens say "Log in", never "Sign in"; the admin login is separate. Sign-up is limited to 5 attempts an hour from one address, and passwords must meet the password policy in admin Settings → Security.

## Verifying the email

No account can sign in until its email is verified, and how that happens depends on who created it.

- **Self sign-up:** we email a confirmation link right away. It works for 24 hours, and clicking it verifies the account, signs the user in and opens Leads.
- **Created by an admin:** the user gets a welcome email with a **Set your password** link instead. Setting a password through it verifies them. If the admin typed a password for them, their first sign-in sends a confirmation link.
- **A new admin account:** gets its own email, "New admin: set your password", linking to `/jmp-admin/set-password`. The link works for 1 hour. Until December 5, 2026 no email went out for new admins at all, because the user sign-in never emails admin accounts.

If a welcome link runs out before someone uses it, open admin **Users**, the row's **⋯** menu, and choose **Send set-password email**. It only appears for accounts that have never signed in. For anyone who has, use **Reset password** to type one for them.

Anyone who lost or let a link run out only has to sign in again. With the right password, they're told their email isn't confirmed and a fresh link goes out, at most one every few minutes. Setting a new password through **Forgot password** verifies them too, since that link also proves they own the address. It also signs them out everywhere else, in case someone else had got in (since December 21, 2026). The same goes for admins and partners.

Nobody signs in with Google. Google is only for connecting Gmail from Settings, and it can never create an account: accounts come from the sign-up page or from an admin.

An account made on the sign-up page that is never confirmed and never used is deleted automatically after 30 days (admin **Settings → Data retention → Unconfirmed sign-ups**; full rules in the Data retention article). Plan reminder emails skip unconfirmed addresses.

Admin **Users** marks anyone still unconfirmed with *not verified* next to their email. If the email never arrives, check admin Settings → Email delivery first, since nothing sends without it.

## Two ways for users to sign in

The sign-in page asks **Sign in with**: **Password** or **OTP on email**. The email box is shared, so switching keeps what they typed, and the page remembers the last way used on that device.

With **OTP on email** they enter their email and tap **Send OTP**. We email a 6-digit code (template: Sign-in code) that works once, for 5 minutes. Typing the sixth digit signs them in, no button needed. After 30 seconds they can ask for a new code; the newest one is the one that works. Five wrong tries on one code use it up.

A few rules keep this safe:

- An address with no customer account is told so on the email step ("There's no account with …"), with a link to create an account while sign-up is open, and gets no code. This was a deliberate change on December 5, 2026: sign-up already says when an email is taken, so hiding it here only left people waiting for a code that never came. reCAPTCHA and the per-connection limit still slow down anyone checking addresses in bulk.
- A code never creates an account; sign-up still goes through the sign-up page.
- Admin addresses get the same "no account" answer here (they aren't customer accounts), and never get a code.
- Password sign-in still answers "Invalid email or password" for both a wrong email and a wrong password, so it never helps someone guessing passwords.
- Sending a code is behind reCAPTCHA (when it's on) and limited to 3 a minute from one connection, so nobody can use the form to flood someone's inbox.
- Codes are stored hashed, never as the digits.
- A code proves the person owns the inbox, so it also confirms an unconfirmed email. If that account was never confirmed, Better Auth removes any password set on it, because whoever set it hadn't proved they owned the address. The person can set a new one with **Forgot password** whenever they like.

"Keep me signed in" applies to password sign-in only; signing in with a code always keeps them signed in for the full session length.

## When a user can't get in

| What they see | Cause |
|---|---|
| Your email isn't confirmed yet | They haven't used their link. That sign-in just sent a new one |
| Everything locked except Upgrade Plan ("Your plan has ended") | Their plan's expiry passed, so they're in limited mode. They can buy a plan there, or you renew it in admin Users |
| A deactivated notice | An admin deactivated them. They can ask to be reactivated from that page |
| The maintenance page | Maintenance mode is on in admin Settings → General, which blocks every user |
| A security check error | reCAPTCHA is failing. See the reCAPTCHA lockout runbook |
| There's no account with … | No customer account uses that email: a typo, a different address, or they never signed up |
| That code isn't right | A typo in the code, or an older code (only the newest works) |
| That code has expired / Too many wrong tries | Codes last 5 minutes and allow 5 tries. They tap **send a new code** |
| Too many wrong passwords for this email | 10 wrong passwords for that address in 15 minutes paused password log-in for 15 minutes. They can log in with an emailed code meanwhile, and the account's owner was emailed "Someone tried to log in" |
| No code arrives | Check spam, then admin **Sent emails** and Settings → Email delivery. They can always use their password instead |

Signing in has its own limit of 5 attempts a minute from one address. Each account also has one: after 10 wrong passwords in 15 minutes, from any number of connections, password log-in for that email pauses for 15 minutes, right password included, and the owner gets one email about it. An address with no account is treated the same, so the answer never shows whether one exists. Partners have the same limit, without the code option (since December 22, 2026). So do admins: after 10 wrong passwords their sign-in pauses for 15 minutes, and the message says to ask another admin to reset the password in Users, since admins have no Forgot password. The admin is emailed "Admin: someone tried to sign in".

## Admin accounts and user accounts stay apart

An admin account signs in only at the admin panel (`/jmp-admin`), and a user account only at the user sign-in page. Trying the wrong one gets "Invalid email or password", exactly as a wrong password would, so the form never reveals which emails belong to admins. The server refuses it, so it holds whichever way the sign-in is attempted. An admin session can't be used to open the user app either; it's treated as signed out. **Forgot password** on the user sign-in page sends nothing to an admin's email, although the page still says to check your inbox.

To use the product as a customer, an admin needs a separate user account with a different email address.

In admin **Users**, the **Role** column shows each account as **Customer** or **Admin**. Admin rows have a shield badge, a light tint and a colored edge on the left, so they stand out even when the table is scrolled sideways on a phone. The **All roles** dropdown above the table filters by role and shows how many of each there are; it's kept in the address bar (`?role=admin` or `?role=user`), which is also how dashboard links open the list showing customers only. The list leaves out the admin who's looking at it, so the counts don't include you. Roles come from one list in the code (`lib/admin/user-roles.ts`), so a future role such as Support or Manager appears in the column, the filter and the Add user form once it's added there and given its permissions.

## Admins sign in with a password and an emailed code

Every admin signs in at `/jmp-admin` with their password, then a 6-digit code emailed to them (template: Admin sign-in code). The code works once, for 5 minutes, and allows 5 tries; **Send a new code** appears after 30 seconds, and **Back** returns to the password. There's no "remember this device": the code is asked at every admin sign-in (owner decision, December 5, 2026).

An admin who has already signed in can't reset their password by email, on purpose: the sign-in code goes to that same inbox, so an emailed reset link would let anyone who got into it take the account. Another admin sets a new one with **Users → Reset password**.

It can't be skipped or turned off from the app. The switch is put back on for that admin just before every admin sign-in, so a newly created admin needs a code from their first sign-in, and the app has no route to turn it off, no authenticator app and no backup codes. If admins ever can't receive the code because email is down, see the runbook **Admins can't get the sign-in code**. Because the code goes to the admin's email, that email account should have its own two-step login.

## Links from emails when signed out

Buttons in our emails (Read my report, Start my interview, the invoice and plan emails) open pages inside the app. If the person isn't signed in, or their sign-in has expired, they get the sign-in page first and land on that exact page right after, not on the homepage. The same happens for any app page opened from a bookmark. Only addresses inside the app are followed after sign-in, so the link can't be bent to send someone elsewhere.
