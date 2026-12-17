---
title: Expert interviews waitlist (the public page, joining, leaving, the open email)
category: AI
summary: While Expert interviews are Coming soon, /expert-interviews collects a waitlist (with an interviewer tick). Admins see it in Mock interviews → Expert waitlist and, once they're Open, send the open email once.
keywords: expert interviews, expert waitlist, waitlist, join the waitlist, notify me, coming soon, be an interviewer, open email, expert interviews are open, leave the waitlist, unsubscribe waitlist, expert-interviews page
---

Expert interviews (practice with a real professional) aren't built yet. Until they are, the public page **/expert-interviews** says what's coming and lets people join a waitlist. It's linked from Home's Expert interviews card (**Join the waitlist**), the footer and the sitemap.

## Joining

Signed out, someone enters their email, can tick **I'd also like to be an interviewer**, and presses **Tell me when it opens**. Signed in, there's no email box: the button adds their account email. Each email is on the list once. Joining again only adds the interviewer tick, never removes it.

Joining is open only while **Interview settings → Availability → Expert interviews** is on Coming soon. Signed-out joins pass reCAPTCHA, and each visitor can try 10 times an hour.

The page promises no date and says nothing about interviewer pay, commission or rules; those wait for the CA and lawyer (docs/interview-prep/spec.md).

## The list in admin

**Mock interviews → Expert waitlist** shows everyone, newest first: email, whether they have an account, practice only or practice and interview, when they joined and when the open email went. Stat boxes filter by everyone, people who want to interview and people not emailed yet. Rows can be exported to CSV or removed.

## Telling people it's open

When Expert interviews are switched to Open, the **Send "It's open" email** button on the waitlist page emails everyone not yet told, up to 500 a press. It asks first, and each person gets the email once: a row is marked before its email goes and unmarked if sending fails, so pressing again retries only the failures. The button is off while Expert interviews are on Coming soon. Switching to Open doesn't send anything by itself, so a mistaken click can't email the whole list.

The wording is **Expert interviews are open** in Engagement → Email templates. Its button goes to Mock interviews → Expert interviews in the app.

## Leaving

The open email carries one-click unsubscribe for mail apps, which removes the person straight away. Opening the link in a browser shows a **Leave the waitlist** button on the page instead, so email scanners that open links can't remove anyone. The link is signed for that one person. People can also write to support, and an admin removes them from the list.

## Privacy

The Privacy Policy lists the waitlist: the email and the interviewer tick, used only to tell them when Expert interviews open, kept until they leave or ask to be removed.
