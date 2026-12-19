# Career advice section: plan for approval

Draft 1, December 19, 2026. **Approved December 19, 2026, with every recommendation.** Articles 1, 2 and 3 are drafted in `docs/career-advice/` (the owner asked for these three first, in place of 1 and 4). The admin page and public pages are built (December 19, 2026); articles 4 to 10 are approved and published locally too, and 11 and 12 wait in admin as drafts. Each topic has one fixed box wording at the end of an article, so article 2 uses the same box as article 1.

**Why:** people search for help with a resume or an interview long before they search for an app. A good answer brings them to the site for free, and the page that answers them can point to the part of {Jobtiva} that helps.

**How this differs from Guides:** Guides (`/help`) explain our screens. These articles help with the job search itself, and should be useful even to someone who never signs up.

---

## 1. What I found

I searched a few of the obvious topics. "ATS friendly resume for freshers" and "HR interview questions for freshers" are full of results from Naukri, Coursera, Unstop and similar sites. A new site is unlikely to outrank them soon.

So I suggest narrower questions, where a direct answer with a worked example can stand out. For example, I searched for following up together with a notice period, and no result had a sample that covered both.

*(I can't see how many people search for each topic. Google Search Console will show that once articles are live.)*

Google doesn't ban writing with AI. It does act against large numbers of pages that add little for the reader. That's a good reason to publish a few strong articles and not fifty thin ones.

---

## 2. Where it lives

- **Name:** Career advice
- **List page:** `/career-advice`
- **Each article:** `/career-advice/<article>`, such as `/career-advice/answer-notice-period-question`
- **Links to it:** the footer, the site map page, and one row of three articles on Home. Not the top menu, which should keep selling.

Articles are grouped under four topics: **Resume**, **Applying**, **Interviews**, **Offers**.

---

## 3. The first articles

Six to launch with, then the rest one at a time.

| # | Working title | Topic | What makes ours worth reading | Leads to |
|---|---|---|---|---|
| 1 | Why your resume gets no calls, and what to fix first | Resume | Fixes in order of effect, with before and after lines | Resume checker |
| 2 | A resume with no work experience: what to put on it | Resume | Turns a college project into three real resume lines | Resume checker |
| 3 | How to follow up on a job application without sounding desperate | Applying | Three short messages, for a recruiter, a referral and a portal application | Job tracker |
| 4 | "What is your notice period?" How to answer it | Interviews | Answers for 0, 30, 60 and 90 days, and for a buyout | Mock interviews |
| 5 | "Tell me about yourself": build your answer in four lines | Interviews | One answer built step by step for a student and for someone with 5 years | Mock interviews |
| 6 | The night before an interview: a one-hour plan | Interviews | Minute by minute, including what to skip | Mock interviews |

**Next in line:**

| # | Working title | Topic | Leads to |
|---|---|---|---|
| 7 | How to ask for a referral from someone you don't know | Applying | Job tracker |
| 8 | Do you need a different resume for every job? | Resume | Resume checker |
| 9 | How to explain a career gap | Interviews | Mock interviews |
| 10 | "What is your expected salary?" What to say first | Offers | Mock interviews |
| 11 | How to keep track of 50 job applications | Applying | Job tracker |
| 12 | Spotting a fake job offer | Offers | Job tracker |

Number 12 doesn't sell anything. I'd still write it, because students are often the target and it earns trust.

*(Mock interviews are on Coming soon on the live site. Until they open, articles 4, 5 and 6 point to the Job tracker, and switch by themselves afterward.)*

---

## 4. What an article looks like

1. The question as the headline, and the answer in the first few lines. No long build-up.
2. The detail, with an example the reader can copy and change.
3. The mistake to avoid.
4. One box near the end with a single button to the matching page. No pop-ups, and no banners in the middle.
5. Two related articles.

About 700 to 1,200 words, and shorter when the answer is short.

**Rules for the writing**

- Same voice as the rest of the site, American English, for anyone looking for a job and students most of all.
- No invented numbers, customers or success stories. You'll see "75% of resumes are rejected by ATS" all over the web. We won't repeat a figure unless we can link to who measured it.
- Examples are clearly examples, with made-up names and companies.
- Nothing about how {Jobtiva} works inside.

---

## 5. Who the author is

I suggest **"By the {Jobtiva} team"**, with the date it was last updated. We shouldn't invent a writer with a made-up name and photo. Google counts that as deception, and readers do too.

Your own experience would make these much stronger. Two or three honest lines from you per article, such as how you answered the notice period question, are something no other site has. I'd mark where they'd help.

---

## 6. How you'll manage it

A new page in admin, **Masters → Career advice**, that works like How-to guides: the same editor, draft and publish, multi-select, and Excel export and import to move articles to production.

Each article also has a topic, the page its button leads to, and a title and description for search results.

*(This needs one new database table. Nothing that exists changes. I'd keep articles apart from guides because users inside the app shouldn't see them mixed into help.)*

For search engines, each article gets its own title, description and article details, and goes into the sitemap and `llms.txt` when it's published.

---

## 7. How we'll know it works

**Google Search Console** is free, needs no cookies, and shows which searches bring people in and which articles they open. If it isn't set up for the live site yet, that's one for you to do, and I'll guide you through it.

Expect this to be slow. Search traffic to a new site usually builds over months, so ads will bring the first visitors. Articles help there too: they're a softer page to send students to than a sign-up form.

Once there's data, we improve the articles people already find before writing new ones.

---

## 8. Steps

| Step | What | You do |
|---|---|---|
| 1 | Write articles 1 and 4 in full, as drafts | Approve the tone, add your lines |
| 2 | Build the admin page and the public pages | Look at them locally |
| 3 | Write the other four launch articles | Approve each |
| 4 | Links from the footer, Home and site map | Deploy |
| 5 | Articles 7 to 12, one at a time | Approve each |

I put two articles before the build on purpose. If the tone is wrong, it's cheaper to find out on two.

---

## 9. Decisions for you

1. **Name and address:** "Career advice" at `/career-advice`? *(I recommend yes.)*
2. **The six launch articles:** keep, swap or drop any?
3. **Author:** "By the {Jobtiva} team"? *(Yes. Your own name is also fine if you'd like to be the face of it.)*
4. **Your experience:** will you add a few real lines per article? *(Optional, but it would help most.)*
5. **The new table and admin page:** OK to build? *(Yes.)*
6. **Home:** a row of three articles above the FAQ? *(Yes, once six are live.)*
