---
title: Résumé uploads: which files are accepted and why one is refused
category: Users and support
summary: Users can upload PDF or Word (.docx) résumés up to 5 MB. The file's contents must really be that format, not just its name. Older .doc files and renamed files are refused with a message saying how to fix it.
keywords: resume upload, résumé upload, file refused, isn't a real pdf, docx, doc, file type, 5 mb, upload failed, wrong format
---

Users add résumés in **Settings → Resumes**. Two formats are accepted: **PDF** and **Word (.docx)**, up to **5 MB** each. How many they can keep at once depends on their plan (see the plan limits article). The old Word format, **.doc**, isn't accepted; saving the file again as .docx fixes that.

Since December 5, 2026, the server also checks the **contents**, not just the name. A PDF has to start like a PDF and a .docx has to be a real Word package. If it isn't, the user sees:

> That file isn't a real PDF file, even though its name ends in .pdf. Save or export it again as a PDF and upload that.

The usual causes are a file renamed by hand (a .doc or .pages file renamed to .docx, an image renamed to .pdf) or a download that saved a web page instead of the document. Opening it in Word, Google Docs or a PDF viewer and using **Save as** or **Export** to PDF or .docx always produces a file that's accepted.

When someone downloads their résumé again, the file type is set from its format on our side, never from what their browser said at upload. That's a safety measure: a file can never come back labeled as a web page and run in the app.

If the text couldn't be read from an accepted file (scanned PDFs are the usual case), the file is still kept, and the user can paste the text in by hand for AI features that need it.
