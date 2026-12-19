---
title: The public website, its pages and why one is missing
category: Settings and data
summary: Every public page, when it shows, and which admin setting feeds it. Most "the page or link has disappeared" questions come down to one switch, because a page that isn't open is hidden everywhere at once.
keywords: public site, website, landing page, homepage, pricing page, about page, job tracker page, resume checker page, page not found, link missing, header, footer, menu, seo, sitemap, search engines, google, noindex, llms.txt, share link, link preview, preview picture, whatsapp preview, linkedin preview, og image, marketing copy, page text
---

Most of the website builds itself from admin settings: plans, prices, trial days, job sites, interview lengths and voices. Changing one of those changes the pages right away, with no deploy. The sentences around them are in the code, so rewording a page does need one.

## The pages

| Page | When it shows | What feeds it |
|---|---|---|
| Home, / | Always | Plans, trial days, job sites. Parts about the resume checker and AI interviews show only while those are open |
| Job tracker, /job-tracker | Always | Plans and job sites |
| Resume ATS checker, /resume-ats-checker | While self sign-up is on and the default plan includes ATS reports | Each plan's ATS reports number |
| AI mock interviews, /ai-mock-interviews | While AI interviews are Open in Interview settings | Kinds, lengths, prices, voices, and up to three packages on sale |
| Expert interviews, /expert-interviews | Always, with a waitlist while it's on Coming soon | Interview settings |
| Pricing, /pricing | Always | Active plans with **Show on the public pricing page** on |
| Guides, /help | Always | Guides marked Public in Masters → How-to guides |
| Career advice, /career-advice | Once an article is published | Masters → Career advice |
| About, /about | Always | Support email and the business details in Settings → Billing |
| Policies and the site map | Always | See the article on policy pages |
| Sign up, /signup | While self sign-up is on and there's a default plan. Otherwise it sends people to log in | The default plan's trial days |

## "The link has disappeared"

When a page closes, it becomes "page not found" and its links leave the header, footer, Home, site map, sitemap.xml and llms.txt together. Nothing is broken, and everything comes back when the switch does. Check the middle column above first.

The header has Job tracker, Resume checker, Mock interviews and Pricing. The rest are in the footer.

## The contact details

The support email comes from Settings → General. The business name and where it's based come from Settings → Billing, and show on Home, About, Terms, Privacy, Refunds, Cancellation and Delivery. Leave them empty and those lines don't appear.

## Search engines

Only the live site can be listed. Preprod and local copies ask every crawler to stay out, so a page missing from Google on preprod is expected. On the live site, sitemap.xml and llms.txt are built from the pages that are open at that moment.

## When someone shares a link

WhatsApp, LinkedIn and others show the page's title, description and a picture with its headline. Each page has its own picture, made when it's asked for, so a new guide or article gets one by itself. Those apps keep their own copy for a while: after changing a title, an old preview can still show, and LinkedIn's Post Inspector fetches a fresh one.

## House rules for the text

- Say what people get, never how it works inside. No AI keys, allowances, processing steps or hosting. The one exception is the Gmail filter people set up themselves.
- Don't overshare. The heading carries the section, and a line under it stays only if a reader would miss it.
- "Resume", "log in" and "Expert interviews" (never "human"). Job sites are named only as examples.
- The referral partner program is never mentioned.
