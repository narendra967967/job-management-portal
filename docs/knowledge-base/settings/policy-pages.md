---
title: The public policy pages (Terms, Privacy, Refunds, Cancellation, Delivery) and the site map
category: Settings and data
summary: Five policy pages, a site map page, sitemap.xml and robots.txt. Parts of the policies follow live settings by themselves; the wording lives in code, and each page's "Last updated" date is in lib/legal-dates.ts.
keywords: terms, terms and conditions, privacy policy, refund policy, return policy, cancellation policy, shipping and delivery, delivery policy, site map, sitemap, robots.txt, grievance officer, last updated, legal pages, razorpay policy pages
---

The public site has five policy pages, linked from every footer's bottom row:

| Page | Link | What it covers |
|---|---|---|
| Terms & conditions | /terms | Using the Service, plans and payments, discount codes, packages, practice interviews, acceptable use, Indian law |
| Privacy policy | /privacy | What we collect, AI processing, who can read an interview, cookies, sharing, rights, the grievance officer, retention |
| Refund & return policy | /refunds | Nothing to return (all digital), no refunds once started, payment errors refunded in full |
| Cancellation policy | /cancellation | Plans never renew, so nothing to cancel; interviews and packages; cancelling a deletion request |
| Shipping & delivery policy | /delivery | Everything is delivered online, in the account, once the payment is confirmed |

Payment providers such as Razorpay ask for the refund, cancellation, delivery and contact pages when they review an account. The footer's **Contact** opens the About page's contact section.

## What changes by itself

- Sections about AI mock interviews appear while they're open, and for good once anyone has booked one.
- The resume checker lines appear while the public check is open; the reCAPTCHA lines while the security check is on; the Gmail section while Connect Gmail is on.
- Retention periods come from Settings → Data retention, and booking validity from Interview settings.
- The support email and the business details come from admin settings (Branding, Billing). The **grievance officer** contact is the support email.

Changing the wording means a code change. When you do, update that page's date in `lib/legal-dates.ts`: the page shows it as "Last updated", and `sitemap.xml` tells search engines the same date.

## Owner decisions (December 18, 2026)

- No minimum age is stated anywhere.
- Disputes: "governed by Indian law and the applicable state law", with no city or court named.
- AI providers aren't named; Razorpay is, because its terms apply to buyers.
- No advertising or tracking cookies today. If ad tracking is added for campaigns, the Cookies section has to change first.
- AI training isn't mentioned for interviews or for the AI features, neither yes nor no (December 20, 2026). The one line about it is in the Google user data section, about Gmail data only. Google's Limited Use rules ask for it, so keep it.

## Site map, sitemap.xml and robots.txt

**/site-map** is a plain list of every public page for people, grouped, with each public guide under Guides; closed pages drop out by themselves. **sitemap.xml** lists the same pages for search engines. **robots.txt** lets crawlers in everywhere except /api/ on the live site and points to the sitemap; on preprod and local copies it keeps every crawler out. Private areas aren't listed in robots.txt on purpose, because listing them would make them public.
