# Popups: what I found and the plan

**Approved December 20, 2026** with every recommendation in it ("go with your suggestions"). The four questions in section 8
are settled that way: no JavaScript, own HTML in a closed frame, one popup per visit, nothing from "Left for later" yet.

**What we're making:** a place in admin (Engagement → Popups) where you design a popup, write what it says, and set the
rules for where it shows, who sees it, when it opens, how often and when it closes. It works on the public site and in
the dashboard, for people who are logged in or not, with no developer needed for a new offer.

## 1. What I learned from Popup Maker

Popup Maker is the WordPress plugin you mentioned. I read its plugin page and its public documentation, not its code.

| Part | How Popup Maker does it | What we should take |
|---|---|---|
| **Triggers** (when it opens) | Time delay, a click on something, a form being sent. Scrolling and leaving the page are paid add-ons | All of these except forms, built in |
| **Cookies** (how often) | A cookie remembers the popup was closed or opened, for one month by default. A session-only cookie is an option | The same choices in plain words, and better memory for people who are logged in |
| **Targeting** (where and who) | Pages and posts for free. Logged in, device, link and where they came from are in a paid add-on. Any condition can be turned into "not" | Pages, login, plan, device and campaign link, with "not" |
| **Display** | Nine positions, sizes by percentage, fade and slide, background on or off | Ready-made types, plus the same controls |
| **Close** | Button, delay before the button shows, click outside, Esc. The last two are off until you turn them on | The same, with Esc always on |
| **Themes** | Background, box, title, text and close button are styled apart from the popup and reused | Ready-made designs to start from, all editable |
| **Schedule** | Paid: start and end date, date range, days and hours | Built in |
| **Results** | Paid: opened, clicked, conversion rate, by page and by day | Built in, with sales from the discount code |

**What goes wrong there, and what we'd do instead:**

| Problem in its help pages and change log | Our answer |
|---|---|
| A popup shows nothing until someone adds a trigger | Every popup starts with a working rule, and the editor says in one sentence what it will do |
| "It only opened once for me": the cookie is remembered while you test | Admin preview ignores the memory and never counts |
| Two popups opened at the same moment | One at a time, with a priority you set |
| Closing gives no animation, and Esc is off | Smooth close, Esc always works |
| Security fixes for code hidden in popup content | Content is cleaned, and no JavaScript is allowed (section 3) |

## 2. The admin screens

**The list** is a normal admin table: name, type, where it shows, status, dates, shown, clicked and click rate. You can
duplicate, pause, end, export and change priority. At the top is one switch that stops every popup at once.

**The editor** has four tabs on the left and a live preview on the right, with a computer and phone view.

### Tab 1: Design

Start from a ready-made design, then change anything:

| Setting | Choices |
|---|---|
| Type | Center box, corner slide-in, top bar, bottom bar, bottom sheet |
| Layout | Text only, picture on top, picture left or right, picture as the background |
| Size | Small, medium, large, or your own width and height |
| Position | Nine places for a box, or the corner for a slide-in |
| Box | Background color or gradient, border, rounded corners, shadow, spacing |
| Text | Size and color for the heading and the text |
| Button | Color, size, corners, full width or not. A second, quieter button if you want one |
| Close button | Place, style and size |
| Behind the popup | Dark, light, blurred or nothing |
| Movement | Fade, slide, zoom or none, with the speed. People who turn off animations on their device see none |
| Phone | Its own type and size. It starts as a small bottom sheet (section 5) |

Duplicating a popup carries its design over, which covers reuse. Saved themes can come later if you need them.

### Tab 2: Content

You choose one of two ways to write it:

1. **Editor:** the Visual and Code editor you already use for guides and broadcasts. It follows the popup's design.
2. **Your own HTML and CSS in a frame:** paste a complete design. It runs in a closed frame inside the popup, so its
   styles can't break our pages and our styles can't break it.

Ready-made pieces you can drop into either: a discount code with a Copy button, a countdown to the offer's end, a
button that applies the code, the person's first name and their plan's name.

### Tab 3: Rules

A sentence at the top always says what the rules add up to, for example: *"Shows on Pricing to people who aren't logged
in, 10 seconds after they arrive, once every 7 days, until December 31."*

| Question | Choices |
|---|---|
| **Where** | Public site, dashboard or both. Every page, chosen pages, or links that contain some text. Pages to leave out |
| **Who** | Everyone, logged in, not logged in. Plan (free, paid, a certain plan, ended). New or older accounts. Plan ending within so many days. Has or hasn't paid, taken an interview or used this code |
| **Device and source** | Computer, tablet, phone. Came from a certain campaign link or site |
| **When it opens** | Right away, after some seconds, after scrolling part of the page, when leaving (computers), after some time without activity, after so many pages, or on a click of a button or link you choose |
| **How often** | Every visit, once per visit, once every so many days, or once ever. A limit on the total. Stops after they click |
| **When it closes** | The close button (with a delay if you want), a click outside, after some seconds, or when they press the main button. Esc always works |
| **Schedule** | Start and end, days of the week and hours, in India time |
| **Offer** | Tie it to a discount code: the popup stops by itself when the code ends, is paused or is used up |

Conditions work in groups. Everything in a group must be true, and one matching group is enough. Any condition can be
switched to "not".

### Tab 4: Results

Shown, closed, clicked and click rate, by day and by page. With a discount code, also the paid orders that used it and
what they brought in.

## 3. Decisions I've made in this plan

Each is a recommendation. Say so if you'd rather have it another way.

1. **No JavaScript in popups.** It would run in every visitor's browser, and in a logged-in person's dashboard, so one bad
   paste could expose accounts. The ready-made pieces cover what people usually need it for.
2. **Where we remember it.** You asked about cache or session. It's the browser's storage, plus our database for people who
   are logged in, so closing it on the phone also counts on the computer. A visit ends after half an hour away. (Changed
   while building step 4: the browser's session memory is separate for each tab, so "once per visit" would have shown the
   popup again in every new tab.)
3. **One popup at a time,** the highest priority first, and one per visit unless you raise the limit. Popups opened by a
   click don't count.
4. **The server decides who matches.** Plan, payments and account age never go to the browser just to choose a popup.
5. **Never shown:** while paying, in a live interview, on login, sign-up and password pages, on the policy pages, in
   admin and partner areas, or during the first-time tour.
6. **Results are counts.** For people who aren't logged in, we store totals only, nothing about who they are.
7. **It must not slow the site down.** Popups load after the page, and a page with none active does no extra work.

## 4. How it differs from Broadcasts

Broadcasts are messages sent to every user's bell and email. Popups appear on the screen while someone is using the
site, including visitors with no account. Both stay under Engagement.

## 5. Two outside rules

- **Google:** it recommends banners in place of popups that cover the whole page, and has said since 2016 that pages
  hiding their content this way on phones may rank lower. Banners that take a reasonable amount of space and close
  easily are fine ([guidance](https://developers.google.com/search/docs/appearance/avoid-intrusive-interstitials),
  [2016 post](https://developers.google.com/search/blog/2016/08/helping-users-easily-access-content-on)). With ads and
  SEO coming, public pages on phones start with the small bottom sheet, and the editor warns you if you change it.
- **Accessibility:** a popup must work from the keyboard. Focus moves into it, Esc closes it, and focus goes back where
  it was ([W3C pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)).

The Privacy Policy's Cookies section also needs a line saying the browser remembers which popups you've seen. I'd write
it in the last step, before anything goes live.

## 6. The steps

Design first, then database, then linking, as usual. You approve each one before the next starts.

| Step | What you get |
|---|---|
| **1. Design tab** (done, approved December 20, 2026) | Popups in the admin menu, the list, ready-made designs, every design setting and the live computer and phone preview, on sample data |
| **2. Content and Rules tabs** (done, approved December 20, 2026) | Both ways of writing content, the ready-made pieces, all the rules with the summary sentence, and the Results tab with sample numbers |
| **3. Database** (done, approved December 20, 2026) | Tables for popups, their pictures, what each logged-in person has seen, and daily counts. Saving, duplicating, pausing and scheduling work |
| **4. Linking** (built December 20, 2026, waiting for approval) | Popups really open on the public site and dashboard, following the rules, with discount codes, results and a private preview link |
| **5. Checks and help** | Tests for every rule, safety and speed, phone checks, the knowledge base and the Privacy Policy line |

## 7. Left for later

- A form in a popup that collects emails. It needs consent wording and somewhere to manage the list.
- Showing two versions to see which does better.
- Rules by city or country.
- Saved themes shared between popups.

## 8. Questions for you

1. **No JavaScript:** is that all right?
2. **Your own HTML in a closed frame:** is this what you meant by showing the HTML "in a frame"? If you meant a set of
   ready-made frame styles around the content, the Layout and Box settings cover that, and I can add more.
3. **One popup per visit** to begin with: good, or would you like more?
4. **Anything from "Left for later"** you need in the first version?

## Sources

[Plugin page](https://wordpress.org/plugins/popup-maker/) ·
[Settings](https://wppopupmaker.com/docs/the-popup-editor/popup-settings-box-initial-popup-settings/) ·
[Triggers](https://wppopupmaker.com/docs/triggering-popups/the-complete-list-of-popup-triggers/) ·
[Cookies](https://wppopupmaker.com/docs/controlling-popups/cookies-settings-and-features/) ·
[Targeting](https://wppopupmaker.com/docs/controlling-popups/standard-targeting-conditions/) ·
[Advanced targeting](https://wppopupmaker.com/docs/advanced-targeting-conditions/advanced-targeting-conditions/) ·
[Display](https://wppopupmaker.com/docs/the-popup-editor/popup-settings-box-display-option-settings/) ·
[Close](https://wppopupmaker.com/docs/the-popup-editor/popup-settings-box-close-option-settings/) ·
[Themes](https://wppopupmaker.com/docs/theming-popups/popup-theme-editor-introduction/) ·
[Scheduling](https://wppopupmaker.com/docs/scheduling/scheduling-introduction-option-settings/) ·
[Exit intent](https://wppopupmaker.com/docs/exit-intent-trigger/exit-intent-settings/) ·
[Results](https://wppopupmaker.com/docs/popup-analytics/introduction-3/)
