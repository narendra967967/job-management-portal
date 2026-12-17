# Pricing page: copy for approval

Draft 1, December 17, 2026. Nothing is built yet. It replaces today's `/pricing` page.

**How to read it:** `{curly braces}` come from live settings (plans, Billing, Interview settings), so they're always true. *Italics in brackets* are notes for you, not words on the page.

**What the page has to do:** someone who already likes the idea needs to see that starting costs nothing, what each plan adds, and that nothing will surprise them later. Then they start the free trial or pick a plan. It says what they get, never how it works inside.

**What comes out compared with today's page:** Razorpay, the API key line, AI tokens and "AI actions", the daily and monthly allowance resets, "email forwarding" and "Inbound email log, lead export and reset". "Leads" becomes "jobs" and "résumés" becomes "resumes", as on the other public pages.

---

## 1. Top of the page

**Headline:**
> Start free. Pay when it's working for you.

**Under it:**
> Try everything on {Free} for {14} days, no card needed. When your search picks up, pick the plan that fits how hard you're looking.

**Monthly / Yearly switch** above the cards, with a note on Yearly:
> Save about {25%} *(worked out from each plan's monthly and yearly prices; shows the smallest saving across plans so it's never overstated)*

---

## 2. The plan cards

One card per plan, as today, with the badge on {Premium} ("Most popular"). The bullets come from each plan's settings, in public words:

| Today | On the new page |
|---|---|
| Up to 50 active leads | Up to {50} jobs |
| Unlimited active leads | Unlimited jobs |
| 1 résumé / Up to 3 résumés | {1} resume / Up to {3} resumes |
| About N AI actions a month | *(removed, see note 1)* |
| AI outreach drafts | AI-written messages to recruiters |
| AI reading of alerts from more job sites | Job alerts from many more job sites |
| Personal notes | A private notepad |
| Salary insight for every job | Salary estimate for every job |
| 10 ATS reports a day | {10} resume checks a day |
| Custom AI prompts | Set how the AI writes for you |
| Priority support | Priority support |
| AI mock interviews included | {1} practice interview a month, {15} with yearly *(only on plans that include them)* |

Card buttons: `Start free trial` on {Free}, `Choose {Premium}` on paid plans. Signed in, it's `Your plan` on the current one and `Upgrade` on the others.

*(The app and the reminder emails keep their own wording; only the public page changes.)*

---

## 3. Compare plans

The comparison table stays, with the same public wording as the cards. Rows: Jobs · Resumes · AI-written messages to recruiters · Job alerts from many more job sites · A private notepad · Salary estimate · Resume checks · Set how the AI writes for you · Priority support · Practice interviews included.

---

## 4. In every plan

**Heading:**
> Every plan comes with

- Your job alerts, turned into one list of jobs
- Any other job, added from a post or a screenshot
- Every stage from New to Offer, as a board or a list
- Follow-up reminders, to-dos and recruiter contacts
- A short summary and a fit score for each job
- A career profile that shapes every AI suggestion

---

## 5. Practice interviews

*(Only while AI mock interviews are open. Redesigned December 17, 2026 at the owner's request.)*

**Heading:**
> Practice interviews, paid by the minute

> Book an AI mock interview only when you need one, for the round you're facing. Make your mistakes there, not in the real one.

Button: `See AI mock interviews`

Beside it, a price ticket: **Starts at {₹2.10} a minute** · **Shortest interview: {15} min · {₹32}** · **Included in {Pro}: {1} a month** (or how many days a booking lasts, when no plan includes interviews) · and, while packages are on sale, "Practicing for several? Packages cost less than booking one by one."

---

## 6. Nothing hidden

The four promises now sit in a card beside the questions, above a "Question not here?" card with the support email:

- **No card to start.** The free trial needs nothing from you but an email.
- **Nothing renews by itself.** You pay for a month or a year, and we remind you before it ends.
- **An invoice for every payment.** It comes to your email {with GST shown}.
- **Pay the way you like.** UPI, cards and the other usual ways.

---

## 7. Questions

**Do I need a card for the free trial?**
> No. Every new account starts with a {14-day free trial}, and you don't enter any payment details to begin.

**What happens when my free trial or plan ends?**
> Your jobs, contacts and notes stay exactly as they are, but the job tracker is locked until you pick a plan. Job alerts that arrive in the meantime aren't added, so if you don't want a gap, renew before it runs out. We remind you each day in the last week.

**Does my plan renew automatically?**
> No. We never charge you automatically. Your plan runs for the month or year you paid for, and you renew when you're ready. Renewing early doesn't cost you any days: the new term starts when the current one ends.

**How do I pay?**
> Pick a plan and a monthly or yearly term in your settings, and pay online with UPI, a card or another usual method. Your plan changes as soon as the payment goes through, and the invoice comes to your email. Got a coupon code? Add it before you pay.

*(If online payment is switched off: "Choose the plan and term in your settings and send the request. We'll get back to you to complete the payment.")*

**Can I change plans later?**
> Yes. Upgrade any time, and the unused part of your current plan becomes extra days on the new one. Switching between monthly and yearly starts when your current term ends. To move to a smaller plan, choose it once your current plan has ended.

**Can I get a refund?**
> Plans can't be refunded once they've started, so check the plan and total before you pay. If a payment goes wrong, say you're charged twice or your plan doesn't change, write to us and we'll refund the extra payment in full once we've checked it. The details are in our refund policy.

**Is AI included in the price?**
> Yes. AI is built in, with nothing to set up and nothing extra to pay. Your plan decides which AI features you get, as the table shows. Practice interviews are the one thing charged on their own, unless your plan includes them.

**What if I reach {50} jobs on {Free}?**
> The jobs you have stay as they are. New jobs from your alerts wait until you close a few or upgrade. We'll let you know when you're at the limit.

**Which currency are prices in, and is GST included?**
> Prices are in Indian rupees (₹) {and already include GST / GST at 18% is added at checkout, and you see the full total before you pay}.

---

## 8. Last call

**Heading:**
> Your next job search can start today

> Try it free for {14} days. If it isn't helping, you've spent nothing.

Button: `Start free trial`

---

## Notes for you

1. **AI limits.** Today every plan has unlimited AI, so the "AI actions" row would say Unlimited everywhere and tell nobody anything. I've taken it off the public page. If you later set a limit on a plan, I'd add it back in plain words ("AI help: about 300 uses a month") rather than tokens or actions. OK?
2. **Premium shows 0 resume checks.** In local data, Premium includes no ATS reports while Free has 2 and Pro has 10 a day. That reads oddly on a pricing page (Free gets something Premium doesn't). Please set Premium's number in admin Plans before launch.
3. **"Custom AI prompts"** becomes "Set how the AI writes for you". It's a Pro feature that edits instructions, so it needs a plain name. Happy with that wording?
4. **UPI and cards** are named because buyers in India look for them. The payment company isn't named.
5. **"Save about 25%"** is worked out from your prices: Premium saves {₹589} a year (25%), Pro saves {₹1,289} (27%). The label shows the smaller one.
6. **Left out on purpose:** the payment company, allowance resets, the email log, lead export and reset, and how forwarding works.
