---
title: The password in front of preprod, and giving someone access
category: Runbooks
summary: preprod.jobtiva.in asks for a name and password before anything loads, so strangers can't use it. Each person gets their own, made on the server with preprod-gate.sh as root.
keywords: preprod password, preprod access, preprod gate, locked out of preprod, 401, authorization required, username and password popup, basic auth, tester access, close preprod, open preprod, staging, aws waf, security layer, uptime monitor 401
---

Preprod runs on the same server as production, with sign-up, AI and email all switched on. So that strangers can't use any of it, nginx asks for a name and password before a request reaches the app. This is separate from a Jobtiva account: after it, you still log in as usual. Production has no such password.

## Giving and removing access

Connect with `ssh ubuntu@13.205.239.50`, then `sudo -i` and `cd /srv/jobtiva`. The deploy user can't do this.

| To | Run |
|---|---|
| Give someone access, or replace a lost password | `./preprod-gate.sh add priya` |
| Take it away | `./preprod-gate.sh remove priya` |
| See who has access | `./preprod-gate.sh list` |
| Close preprod, or apply a new version of the gate | `./preprod-gate.sh on` |
| Open it to everyone for a while | `./preprod-gate.sh off` |

The password is made for you and shown once, so save it in Bitwarden before closing the window. Give every person their own name. When a tester leaves, you remove one line and nobody else notices. Adding and removing work right away.

The script tests the nginx change before using it. If nginx refuses, every file goes back as it was. Copies from before each change are in `/root/nginx-backup-preprod-gate/`.

## What still gets through without the password

Razorpay's payment notices and the one-click unsubscribe button in mail apps come from other companies' servers, which can't type a password. Those three addresses accept only POST, have their own request limit, and the app checks a signature or signed token before doing anything.

Scheduled jobs, forwarded job alerts and the health check during a deploy talk to the app directly on the server, so the password never affects them.

## When something looks wrong

- **The uptime monitor says preprod is down.** Better Stack needs its own name and password (`uptime` on the list), entered in the preprod monitor's advanced settings under HTTP authentication. After running `add uptime` again, update it there.
- **The popup keeps coming back.** The name or password is wrong, or the person was removed. Make a new one with `add`.
- **"403 Forbidden" for everyone.** The password file `/etc/nginx/preprod-users` is missing or nginx can't read it. Run `add` again for each person.
- **No preview when sharing a preprod link on WhatsApp.** Expected: WhatsApp can't get in either. Check previews on the live site.

## Why not an AWS service

Checked in December 2026. AWS's web firewall (WAF) can't be attached to a single server; it needs a load balancer or CloudFront in front, and it filters attacks rather than keeping strangers out. A security group works by address and port, and production shares both with preprod, so closing one closes the other. AWS Verified Access does what we need but costs about $200 a month.
