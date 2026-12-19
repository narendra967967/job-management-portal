---
title: Where each admin setting lives
category: Settings and data
summary: Admin Settings has sections for Profile, Password, General, Billing, Payments, Email delivery, Email intake, AI, Cron & schedule, Security and Data retention. This lists what each one holds.
keywords: admin settings, where is, branding, app name, logo, smtp, quiet hours, sign up, maintenance, billing, gst, gstin, pan, payments, razorpay, sections
---

| Section | What's there |
|---|---|
| Profile and Password | The signed-in admin's own details |
| General | App name, support email, tagline and whether to show it, logo, favicon, **Allow self sign-up**, **Maintenance mode** |
| Billing | **GST registered: Yes or No**, then the business details for that choice. Yes asks for business name and address, GSTIN, SAC code, GST rate and whether plan prices include GST. No asks for business name and address and PAN, and no GST is charged. Both need an invoice number prefix. The business name and address are also shown publicly, next to the support email, on Home, About and the policy pages. A **Ready** or **Incomplete** badge shows whether it's all there. Until it's complete, online payment stays off and users request plans through support |
| Payments | Each payment gateway (Razorpay for now): on or off, test or live, key ID, key secret, webhook secret, the webhook URL to copy into Razorpay, and **Test connection**. Users pay online only while a gateway is on and Billing is complete |
| Email delivery | Which service every email goes through (**SMTP** or **Amazon SES**), and a tab of settings for each, with tests |
| Email intake | Forwarding on or off for everyone, the maximum email size, the AI job cap, and the Connect Gmail switch |
| AI | The App AI and Mock interviews AI keys (primary and backup, with **Test key**), App AI's model per group of features, and default prompts for summaries, drafts and fit scores |
| Cron & schedule | Quiet hours for background Gmail syncs, and Lead retention |
| Security | Password rules, how long a sign-in lasts, and Google reCAPTCHA |
| Data retention | How many days each kind of log is kept |

Each section has its own address, like `/jmp-admin/settings?section=retention`.

Content isn't in Settings. Guides, Career advice articles and the wording of emails are under **Masters** in the sidebar, and everything about interviews is under **Mock interviews**.

Settings that are per user, such as follow-up timing and cleanup rules, are in each user's own Settings, not here. AI keys aren't: every AI feature runs on the keys in Settings → AI.
