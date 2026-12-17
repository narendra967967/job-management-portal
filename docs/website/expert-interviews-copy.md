# Expert interviews page: copy for approval

Draft 1, December 17, 2026. Nothing is built yet. A new public page at `/expert-interviews`, shown while Expert interviews are **Coming soon**, with a waitlist. When you switch them to Open, this page becomes the real landing page (a later job).

**How to read it:** `{curly braces}` come from live settings. *Italics in brackets* are notes for you, not words on the page.

**What the page has to do:** tell people what's coming, without promising a date or details that aren't settled, and collect two kinds of interest: people who want to practice with an expert, and professionals who'd like to be one.

**Kept off the page on purpose:** the video service, payouts, commission, strikes, no-show rules and the cancellation charge. Those come with the launch, once your CA and lawyer have signed off.

---

## 1. Top of the page

**Label:** Coming soon

**Headline:**
> Practice with someone who's done the job

**Under it:**
> A real practice interview with an experienced professional from your field, and their honest feedback afterwards. We're building it now.

**Waitlist form** *(right beside the headline on computers, under it on phones)*:

- **Email** (signed out) · placeholder `you@example.com`
- Tick box: **I'd also like to be an interviewer**
- Button: `Tell me when it opens`
- Small print: *We'll only email you about Expert interviews. Unsubscribe in one click.*

*(Signed in: no email field, just `Tell me when it opens` for their account email.)*

**After joining:**
> You're on the list. We'll email {email} when Expert interviews open.

---

## 2. What it will be like

**Heading:**
> One real interview, one honest review

Four short steps:

1. **Pick your interviewer.** Browse people by role, industry and experience, with their reviews.
2. **Book a time that suits you.** See the price and length before you book.
3. **Have the interview.** Face to face on a video call, like the real round.
4. **Get your feedback.** A written review on the same five skills as your AI interviews, with their own notes on what to fix.

---

## 3. AI and expert, side by side

**Heading:**
> Practice often with AI. Test yourself with an expert.

| | AI mock interviews | Expert interviews |
|---|---|---|
| Who asks | An AI interviewer | A professional from your field |
| When | Any time, right away | A time you book with them |
| Best for | Lots of practice, fixing your answers | A real-world view before the big one |
| Feedback | A report a minute after you finish | A written review from the expert |
| Price | From {₹2.10} a minute | Set by each expert, shown before you book |

**Under it** *(while AI interviews are open)*:
> Don't want to wait? Start with the AI interviewer today.

Button: `See AI mock interviews`

---

## 4. Be an interviewer

**Heading:**
> Hired or interviewed people in your field?

> Help job seekers get ready for the real thing, on your own schedule. Every interviewer is checked by us before they can take bookings. Join the waitlist and tick "I'd also like to be an interviewer", and we'll tell you first when applications open.

Button: `Join the waitlist` *(scrolls up to the form with the tick box already on)*

---

## 5. Questions

**When will Expert interviews open?**
> We don't have a date yet. Join the waitlist and we'll email you the day they open.

**Who will the interviewers be?**
> Professionals who have worked in the roles you're preparing for. Everyone who applies to interview is checked by us before they can take a booking.

**How much will it cost?**
> Each expert sets their own price, and you'll see it, with the length, before you book.

**What will the interviewer see about me?**
> Your resume, for that interview only. They never see your email address or phone number.

**I'm on the waitlist. What happens to my email?**
> We use it only to tell you about Expert interviews, and you can unsubscribe in one click.

---

## 6. Last call

**Heading:**
> Be the first to know

> Join the waitlist, and start practicing with the AI interviewer while you wait.

Buttons: `Join the waitlist` · `See AI mock interviews` *(the second only while AI interviews are open)*

---

## What building it involves (for you to approve)

1. **A waitlist list in the database:** email, an optional account, the "be an interviewer" tick, and the date. One new table, nothing else changed.
2. **Admin:** a waitlist table under Mock interviews (data table rule: search, filters, export), so you can see who joined and who wants to interview.
3. **The "it's open" email:** registered in Engagement → Email templates, like every automatic email, sent when you switch Expert interviews to Open. With the one-click unsubscribe from broadcasts.
4. **Protection:** reCAPTCHA and an hourly limit per visitor, like sign-up, so bots can't flood the list.
5. **Privacy Policy:** one line saying waitlist emails are used only for this, and how to leave.
6. **Links:** Home's Expert interviews card gets `Join the waitlist`, the footer lists it, and it's in the sitemap.

## Notes for you

1. **No date anywhere,** on purpose. "We're building it now" is true; a month would be a promise.
2. **Interviewers on the same waitlist** with a tick box, rather than a separate form. Simpler, and you'll know who's interested when applications open.
3. **The table's price row** says "Set by each expert", which matches the spec (each sets a price within your limits).
4. **Everything about money for interviewers** (payouts, commission, penalties) stays off until your CA and lawyer have finished, as the spec says.
