# Public guides: copy for approval

Draft 1, December 18, 2026. Nothing is built yet.

**Today:** the How-to guides live at `/guides` inside the app, so only signed-in users can read them. You manage them in admin Operations → How-to guides. There are {12} active guides.

**The plan:** a public **Guides** section, so visitors (and search engines) can see how easy each step is before they sign up. Each guide you choose also gets its own public page. The in-app `/guides` stays exactly as it is.

**How to read it:** `{curly braces}` come from live settings or the guides themselves. *Italics in brackets* are notes for you.

---

## 1. Where it lives

- **Index:** `/help`
- **Each guide:** `/help/<guide-slug>`, for example `/help/email-forwarding`
- **Footer:** "Guides" under Company. Home's FAQ "Talk to us" card gets a `Browse the guides` button.

*(`/guides` can't be used: it's the in-app address and needs a login.)*

---

## 2. Which guides go public

A new switch per guide in admin: **Show on the public site** (off by default), next to Active. Only guides that are both Active and switched on appear publicly. Signed-in users still see every active guide in the app.

My suggestion for launch:

| Guide | Public? | Why |
|---|---|---|
| Getting started | Yes | Shows how quick setup is |
| Set up email forwarding | Yes | The step people worry about; seeing it's simple sells it |
| Build your career profile | Yes | |
| Résumés & fit score | Yes | *(retitle "Resumes and fit score")* |
| Check your résumé for ATS | Yes | Pairs with the public checker *(retitle "Check your resume for ATS")* |
| Add a job yourself | Yes | |
| Work your leads | Yes | |
| Inside a lead: contacts, outreach & follow-ups | Yes | |
| Practice with AI mock interviews | Yes, while AI interviews are open | |
| Your account & data | Yes | Builds trust: export, reset, delete |
| Why didn't my job alert become a lead? | No | Troubleshooting that explains how alerts are checked inside |
| Write your own AI prompts | No | About AI instructions; for users only |

*(Guides keep the app's own words, like "leads", because they describe the screens people will see. The two titles with "résumé" should change to "resume" to match the site.)*

---

## 3. The guides index (`/help`)

**Label:** Guides

**Headline:**
> Step-by-step help for every part of {Jobtiva}

**Under it:**
> Short guides with the exact buttons to press. Read them before you sign up, or come back whenever you're stuck.

**Search box:** placeholder `Search the guides`. *(Filters the cards by title and summary as you type.)*

**Guide cards:** one per public guide, in your admin order: its icon, title and summary *(all from admin)*, with a `Read the guide` button.

**If a search finds nothing:**
> No guide matches that. Try another word, or write to us.

**Beside or under the cards, a contact card:**
> **Can't find what you need?** Write to us at {support@jobtiva.in}, and we'll help.

**Last call:**
> **Ready to try it?** Start free for {14} days. No card needed.

Buttons: `Start free trial` · `See pricing`

---

## 4. A guide's own page (`/help/<slug>`)

- **Back link:** `← All guides`
- **Title and summary** from admin, with "Updated {December 18, 2026}" *(the guide's last edit date)*
- **The guide itself,** exactly as written in admin, with its pictures and videos
- **At the end, two buttons:** `Next guide: {title}` and `All guides`
- **A small box:** *Try it yourself. Start free for {14} days, no card needed.* `Start free trial` *(hidden for signed-in visitors, who get `Open in {Jobtiva}` instead)*

---

## 5. For search engines

- **Index title:** How-to Guides: Step-by-Step Help | {Jobtiva}
- **Index description:** Short, step-by-step guides for {Jobtiva}: setting up job alerts, tracking jobs, checking your resume and practicing interviews.
- **Each guide:** title "{Guide title} | {Jobtiva} Guides", description from its summary.
- Both listed in the sitemap. A guide that's switched off or inactive drops out and shows "page not found".

---

## Notes for you

1. **This needs one small database change:** a "Show on the public site" column on the guides table (one table). OK?
2. **Pictures in the guides** become public. Please make sure none shows a real person's email, name or job data before switching a guide on. I can't check the images for you, but I'll list which guides have images.
3. **The two troubleshooting and AI guides stay in-app,** under the rule that public pages don't explain how things work inside.
4. **No guide text changes** apart from the two titles; the guides keep their current wording. If you'd like a guide rewritten for a public reader, that's a separate job.
