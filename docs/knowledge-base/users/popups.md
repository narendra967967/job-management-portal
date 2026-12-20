---
title: Popups on the website and dashboard, and why one isn't showing
category: Users and support
summary: Engagement → Popups builds offers and notices for the public site or the dashboard. If one isn't showing, check its status, its discount code, the limit per visit and whether you've already seen it.
keywords: pop up, popup maker, modal, banner, top bar, slide in, offer, announcement, exit intent, popup not showing, popup not working, popup missing, countdown, coupon popup, preview popup, turn off popups, frequency
---

**Engagement → Popups** lists every popup. **New popup** opens the editor, with four tabs on the left and a live preview on the right. Nothing shows to anyone until you press **Make it live**.

## Making one

Start from a ready-made design and change what you like. Phones have their own settings under **On phones**, and start with a small bottom sheet. Keep it that way on public pages: Google may rank a page lower when a popup covers it on a phone.

On the **Content** tab you write in the editor, or paste your own HTML and CSS. Pasted designs run in a closed frame, so their styles can't touch the page around them, and JavaScript is always removed. The **Add** row puts in the person's first name, their plan, a discount code with a Copy button, or a countdown to the end of the offer. Someone who isn't logged in is greeted as "there".

A button can open a page or apply the discount code first, so it's filled in at checkout. That needs discount links switched on in Settings → Coupons & discounts.

The sentence at the top of the **Rules** tab says what your rules add up to. Read it before going live. If the popup can't work, such as when its end date has passed or nobody could match, **Make it live** refuses and says why.

Times and dates are India time.

## See it on the real page

**On the site**, above the preview, opens the saved popup on a real page. It works for drafts, ignores the rules, and never counts in the results. Anyone with that link can see the popup for a week, so you can send it to someone for a second opinion. For a dashboard popup you need to be logged in to a user account as well.

## It's live but I can't see it

Go through these in order. The first three explain most cases.

| Check | Where |
|---|---|
| You've seen it before. "How often" counts for you too, and most popups stop for anyone who clicked them | Open it with **On the site**, or try a private window while logged out |
| Another popup already opened in this visit. The limit starts at one, and a visit ends after half an hour away | **Popups per visit**, above the list |
| The status isn't Active. A popup stops when its discount code is paused, ended or used up, and the list says so under the status | The list, then Sales → Coupons & discounts |
| Every popup is off | A yellow bar above the list |
| You don't match **Who**, or it's outside the days and hours you set | Rules tab |
| The page can't have popups (see below) | |

A popup also waits while a window or menu is open, someone is typing, a payment is open, or the browser tab is in the background. "When leaving" needs a mouse, so it never opens on phones and tablets. "After scrolling" needs a page long enough to scroll.

## Where popups never show

Log in, sign-up and password pages, the policy pages, the renewal page, a live AI interview and the screen that prepares it, the admin panel and the partner area. New users finish the first-time tour before any popup opens by itself.

## Opening one from a link

Choose **On a click** under "When it opens" and save. The editor gives you a link that starts with `#popup-`. Use it in a guide, an article or another popup. These ignore "how often" and the limit per visit, because the person asked for it. Such a link does nothing in an email.

## Pausing, ending and deleting

**Pause** can be undone. **End** can't: duplicate the popup to run it again. A popup that finished on its end date can run again. Set a later date and press **Make it live**, because saving the new date doesn't start it. Only drafts can be deleted, since anything that has run keeps its results.

When two popups could open at the same moment, the lower priority number wins. Use **Move up** and **Move down** in the row menu.

To stop everything at once, use **Turn all off**. Each popup keeps its own status for when you turn them back on. People already on a page may still see a popup that had loaded.

## Reading the results

Shown, closed and clicked are counts, by day and page. Copying the code isn't a click, and neither is closing. With a discount code you also get the paid orders that used it and what they brought in before GST. Those include people who got the code somewhere else, so don't credit all of them to the popup.

We keep totals only for people who aren't logged in. For people who are, we also remember which popups they've seen and clicked, so closing one on the phone counts on the computer. Deleting the account deletes that.

## Preprod and prod have their own popups

One built on preprod isn't on prod, and there's no export, so build it again there.
