# Interview archive

Owner's direction, December 20, 2026. A user can clear their AI mock interviews from their own screens and bring
them back later. Nothing is deleted: payments, package credits, plan counts and AI costs all rest on these records.

## Decisions

| # | Decision |
|---|---|
| V1 | **Archive, never delete.** An archived interview keeps all its data. It only leaves the user's screens. |
| V2 | **One row per archive.** Each time a user archives, that group gets its own row with a date, an optional name and a Restore button. |
| V3 | **The whole group is restored at once.** Restoring single interviews can come later. |
| V4 | The user can look at what's in an archive (role, date, level, score). Opening a report needs a restore. |
| V5 | **What's left out of an archive:** interviews booked and not taken, under way, or waiting for their report. Unused package interviews aren't touched. |
| V6 | **Archiving gives nothing back.** Archived interviews still count toward free interviews, the plan and package credits. |
| V7 | It's undoable, so it needs a confirmation but no emailed code. |
| V8 | Interview history links to the archives, and an old report link says the interview is archived and offers to restore it. |
| V9 | New interviews still avoid questions from the last three for the same role, archived ones included. |
| V10 | **Admin always sees every interview,** archived or not, in every list, total and cost. Archived ones carry a label. |
| V11 | **Admin has an Interview archives page** (Mock interviews → Interview archives): every archive, by user. |
| V12 | **Admin can restore for a user, only with a support ticket.** The ticket ID is required and must be that user's own ticket. A note is optional, and only admins see it. |
| V13 | An archive's row stays after it's restored, with who restored it, when, the ticket and the note. The user sees only archives that are still archived. |
| V14 | Leads keep Reset leads as it is. They already have their own Archive page. |
| V15 | Deleting the account deletes the archives with it, as it does the interviews. |
| V16 | **Admin's page is on demand** (owner, December 20, 2026), so it stays fast with lakhs of users. It opens on the latest 100 archives. Entering a user's email or mobile number and pressing **Fetch** shows all of that user's archives. No stat boxes on top. |

## Data (migration 0104)

- Table `interview_archives`: the user, a name, when, and the interviews in it. For a restore: when, by whom (user
  or admin), and for an admin their name, the ticket and the note. The interview list stays on the row, so admin can
  still open an archive after it's restored. The database refuses an admin restore without a ticket.
- Column `ai_interviews.archive_id`: the archive it's in now, or empty. Nothing else on an interview changes.
- Indexes for how it's read (V16): newest archives first, by status, one user's archives, the interviews in an
  archive, users by the last 10 digits of their mobile number, and tickets by number and by user.

The code is in `lib/interview-archive/data.ts` (the user's side) and `admin-data.ts`. The admin page never loads the
whole table: 100 archives, or one user's. An archive's interviews load when it's opened.

When an admin restores an archive, its user gets a bell notification naming their ticket, never the note. Restoring
your own sends none.

## Steps

1. Screens on sample data (local only). **Done, approved December 20, 2026.**
2. Database, the archive and restore code, the bell notification. **Done.** Checks:
   `scripts/security/interview-archive-checks.mts`, part of the release check.
3. The screens on real data, every user screen leaving archived interviews out, the admin label, the knowledge base.
   **Done.**
4. User guide (`docs/guides/interview-progress.html`, `account.html`) and Privacy Policy. **Written, waiting for the
   owner's approval.**
