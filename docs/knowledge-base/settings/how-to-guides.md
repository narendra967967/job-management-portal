---
title: How-to guides and moving them to production with Excel
category: Settings and data
summary: Masters → How-to guides is where the guides on /guides are written. Export and Import carry them from one site to another (say, preprod to production) in an Excel file, with a preview of every change before anything is saved.
keywords: guides, how-to guide, help pages, export guides, import guides, excel, xlsx, copy guides to production, move guides, preprod to prod, bulk edit guides, old versions, undo import, missing picture
---

Each site has its own guides in its own database. Publishing a new version of the app doesn't touch them, so a guide you improve on preprod stays there until you carry it over. That's what **Export** and **Import** are for.

## Moving guides from one site to another

1. On the site with the good versions, open **Masters → How-to guides** and choose **Export**. You get one Excel file with every guide. To take only a few, tick them first and use the **Export** button in the bar that appears.
2. On the other site, open the same page and choose **Import**, then pick the file.
3. Read the list. Every guide is marked **New**, **Changes** or **Same**, with what would change. Nothing has been saved yet.
4. Choose **Import**. It goes in all at once, or not at all.

When it replaces guides, the last screen has **Download old versions**. Keep that file for a day or two: importing it puts those guides back as they were.

## What an import does

| In the file | What happens |
|---|---|
| A URL id this site already has | That guide is updated: title, summary, icon, status, progress badge and content |
| A URL id it doesn't have | A new guide is added |
| Nothing for a guide this site has | That guide is left exactly as it is. An import never deletes |
| Every guide this site has | The menu follows the order of the rows |
| Only some of them | The order stays, and new guides go at the end |

The status travels too. A guide that's **Active** in the file is live on the other site the moment it's imported, so the list says "users will see it" beside those.

## Editing in Excel

You can change titles, summaries, icons or statuses right in the file, which is quicker than opening guides one by one. A few rules:

- Leave the headings in the first row as they are.
- The **URL id** is how a guide is recognized. Change it and you'll add a second guide instead of updating the first.
- Status is **Active** or **Inactive**, and In progress is **Yes** or **No**.
- Content is the guide's HTML. Small wording fixes are fine in Excel, but use the editor here for anything bigger, because one missing bracket can break a guide. Very long guides go on in **Content 2**, **Content 3** and so on.
- Save it as an Excel workbook (.xlsx). Google Sheets and LibreOffice work as well.

A row with a mistake shows as **Problem**, with its row number and what's wrong, and nothing can be imported until it's fixed.

## Pictures

The file has the text, not the pictures. Pictures that start with `/guides/` come with the app itself, so a new one reaches the other site only when that version is deployed. If one isn't there yet, the preview says which. Deploy first, then import. Pictures from other websites (https links) work everywhere.

## If something looks wrong

Scripts and other unsafe code are removed from imported content, the same as when you save a guide in the editor. If a guide looks different after an import, open it here and check the **Code** tab.
