# Sign up page: copy for approval

Draft 1, December 17, 2026. Nothing is built yet. It covers `/signup`, the panel it shares with log in and the password pages, and the few lines that change on `/login`.

**How to read it:** `{curly braces}` come from live settings, so they're always true. *Italics in brackets* are notes for you, not words on the page.

**What the page has to do:** someone has decided to try Jobtiva. Get them through four fields without doubt, tell them exactly what happens next, and don't lose them at the email step. No selling here beyond a reminder of why they came.

---

## 1. The panel beside the form

*(Shared by sign up, log in and the password pages. On computers it sits on the left; phones show only the logo and tagline above the form.)*

**Headline:** {the tagline from admin Branding}, or when it's off:
> Your job search, organized end to end

Three points, replacing today's ("tracked leads", "AI summaries & fit scoring", "Draft with AI"):

**Every job in one list**
> Your job alerts and any job you find, from New to Offer.

**Know which jobs fit**
> A short summary and a fit score against your resume for each one.

**Practice before the real one** *(while AI mock interviews are open)*
> Rehearse the interview with an AI interviewer and see what to fix.

*or, while they're closed:*

**Never miss a follow-up**
> Reminders tell you when to check in, and you send every message yourself.

**Bottom line:**
> Your data is never sold or used for ads

*(Today it says "Private by design · your data stays yours". The new line matches Home's promise word for word.)*

---

## 2. The sign-up form

**Title:**
> Create your account

**Under it:**
> Free for {14} days. No card needed.

*(When the visitor has just run the public resume check:)*
> Your resume is waiting. Create your account to see its ATS report.

**Fields:**

| Label | Placeholder | Hint |
|---|---|---|
| Name | Your name | |
| Email | you@example.com | We'll send a link to confirm it. |
| Password | | The rules tick green as you type: {At least 8 characters}, {An uppercase letter}… |
| Confirm password | | |

**Button:** `Start free trial` *(or `Create free account` when new accounts get no trial)*. While it works: `Creating your account…`

**Under the button:**
> By creating an account, you agree to our {Terms} and {Privacy Policy}.

**At the bottom:** "Already have an account?" with a `Log in` button *(a button, not a text link, under your link rule)*.

---

## 3. What can go wrong

| When | Today | New |
|---|---|---|
| Sign-up is closed | Registration is currently closed. | New accounts are paused right now. Please check back soon. |
| Email already used | An account with this email already exists. Try logging in. | There's already an account with this email. Log in instead, or reset your password if you've forgotten it. |
| Too many tries from one place | Too many sign-ups from here. Please try again later. | That's a lot of sign-ups from one place. Please try again a little later. |
| Form doesn't pass | Invalid details. | Check the form and try again. |
| Bad email | Enter a valid email. | Enter a valid email address. |

The rest stay as they are: "Enter your name.", "Enter your email.", "Passwords don't match." and the password rules.

---

## 4. After they press the button

**Heading:**
> Check your email

> We sent a link to {email}. Open it within 24 hours to confirm your email and start your free trial.

> Can't find it? Look in spam or promotions. You can ask for a new link when you log in.

*(When a resume check is waiting:)*
> Your resume is saved. We'll write your ATS report as soon as you confirm your email.

**Button:** `Back to log in`

---

## 5. Log in, the lines that change

**Title:** Welcome back

**Under it:**
> Log in to see your jobs.

*(Today: "Sign in to your workspace." The site says "Log in" everywhere else, so the page should too. The form's own messages stay.)*

---

## 6. For search engines

- **Title:** Start your free trial
- **Description:** Create your free account and keep every job you apply to in one list, with a fit score for each and a check of your resume.

*(Today's description says "résumé" and "write better applications".)*

---

## Notes for you

1. **Terms line.** The form never mentions the Terms or Privacy Policy today. Adding "By creating an account, you agree to…" is the usual way to make that agreement clear, and it costs nothing. I'd add it. A tick box is stricter but adds a step; I wouldn't, unless your lawyer prefers it.
2. **"Log in" or "Sign in".** The header and footer say "Log in", the log-in page says "Sign in". I've made everything "Log in".
3. **The email step.** It's where people drop off, so the success screen now says how long the link lasts, where to look, and how to get a new one.
4. **The panel's third point** changes with AI mock interviews, so it never promises something that's closed.
