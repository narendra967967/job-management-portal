# Privacy Policy: points to settle before release

The owner asked on December 13, 2026 to collect every privacy point in one place and go through them together when
the front end is worked on, after the features are done. Add to this list as features change. **Nothing here is live
in the policy yet unless it says so.**

**When it has to be done:** before AI interviews are opened to real candidates in prod. Until then the only
interviews are the owner's own.

## What we say today that no longer fits

| # | Where | What it says | What changed |
|---|---|---|---|
| 1 | Privacy Policy, AI mock interviews | Nothing. "We never use your interviews to train AI models" was removed on December 20, 2026 | The owner doesn't want AI training mentioned, yes or no. Interviews still aren't used that way (rules below), and the policy has to say so before they are: see point 3 and decisions A to C. |
| 2 | Privacy Policy, AI mock interviews | Says the interview goes to our AI provider, and nothing about people | Admins can read finished interviews: the conversation, the report, the resume text and the job description. |
| 3 | AI mock interviews page, question about what happens to answers | The interview and report stay in the candidate's account | Same as 2. |
| 4 | Privacy Policy, How we store and protect your data | "We restrict who can reach your data" | Still true, but it should say who: our admins, with each look recorded. |

## What the policy needs to say

1. **Who can read an interview.** Our admins can read a finished interview, its report, and the resume and job
   description used for it, to support candidates and improve the service. Employers never can.
2. **Each look is recorded.** Already built: the interview's event log says which admin opened it and when.
3. **Research and improving the AI.** What we use (conversation, scores, report), what for, and whether names, emails,
   phone numbers and employers are taken out first.
4. **Exports.** Interviews may be exported in groups later. Say who can, what's left out, where the files are kept and
   when they're deleted.
5. **The interviewer's voice.** The interviewer's words go to a company that turns them into speech, never the
   candidate's answers. *Already in the policy; it shows by itself while such a voice is in use.* Since December 20,
   2026 that can be up to three companies: Murf, Sarvam and Gnani. Only Sarvam has confirmed it doesn't train on what we
   send. Murf and Gnani are switched off until an admin turns them on, so settle this before doing that in production.
6. **Speech to text.** The browser's maker does it, and we never receive audio. *Already in the policy.*
7. **How long we keep interviews,** and that deleting the account deletes them. The policy should cover exported copies
   and anything used for research too.

## Decisions for the owner

| # | Question | Recommendation |
|---|---|---|
| A | Is research use part of the terms, or does each candidate choose? | **They choose,** with a box on the booking form that starts unticked, and can change it later in Settings. People say more when they trust it, and consent given on purpose holds up better. |
| B | Do names and contact details stay in research copies? | **No.** Take out names, emails, phone numbers, employers and links before anything is exported or used for AI. |
| C | What about interviews given before the policy changes? | **Leave them out,** unless those candidates agree. They were promised otherwise. |
| D | Who can export? | Only named admins, with each export recorded like each look. |
| E | Should a lawyer read it? | **Yes, once, before prod.** Using personal data for a new purpose is what India's Digital Personal Data Protection Act is about, and a resume holds a lot of it. |

## Rules the code follows until this is settled

- Admins can read an interview only once it's over, and each look is recorded.
- No interview is exported or used to train or tune any AI. The CSV export has numbers only: no answers, reports or
  resumes.
- The optional equal-opportunity answers in a career profile (gender, disability and so on) are never shown on
  interview pages. The policy promises they stay private to the account.
