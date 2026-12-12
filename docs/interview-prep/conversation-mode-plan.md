# Conversation mode: plan for step 1

Status: **approved by the owner, December 12, 2026**, with all five recommendations in section 7. It changes
decision D8 in [spec.md](spec.md). Phases 0 (the microphone header), 1 (the screens, approved
by the owner) and 2 (talking and listening) are done. Development only until phase 3's admin switch.

The interviewer asks out loud and the person answers by talking, without touching the keyboard.
Typing stays exactly as it is today, as the other choice.

**Not in this step:** speaking feedback in the report (step 2), the camera view and moving interviewer
(step 3), and live voice AI that can interrupt.

---

## 1. Fix first: the microphone header

Every page sends a security header that turns the microphone off (`Permissions-Policy: microphone=()`,
since October 20, before the mic button existed). It's on jobtiva.in and preprod too. A
[documented case](https://tech.rebounder.jp/en/posts/permissions-policy-microphone-self-blocks-web-speech/)
shows the same header blocking speech to text on a site's own pages, with no permission prompt.

**Confirmed in the owner's Chrome 159 on December 12.** Two test pages that differed only in this header:
with it, speech to text failed at once with `not-allowed`; without it, Chrome asked, and it started
listening. So the mic button fails there today with "Microphone blocked", and changing browser settings
doesn't help. It worked in the owner's earlier tests, so older versions may not have applied the header to
speech.

**Fix:** allow the microphone for our own site only (`microphone=(self)`), on every page. It has to be every
page because the browser keeps the rule of the first page opened, and people reach the interview from
anywhere in the app. The browser still asks each person, and embedded sites stay blocked. The camera rule
doesn't change.

This is small and useful without the rest, so it can go out on its own.

---

## 2. How it works for the person

### Before the interview (the prep page, where the clock hasn't started)

A choice above **Start interview**, with Talk picked unless they chose Type last time (owner, December 12,
2026):

```
 How do you want to answer?
 (•) Talk    The interviewer speaks, you answer out loud
 ( ) Type    Read the question, type or dictate
```

Choosing **Talk** opens a quick check:

1. **Play a sample** to hear the voice, and pick another if they like.
2. **Say something.** Their words appear, so they know the mic works.

If either fails, it says what's wrong and offers Type. The choice and the voice are remembered on that
browser. Where speech to text doesn't exist, such as Firefox, Talk isn't offered and a line says which
browsers have it.

### In the interview

The room is always in one clear state:

| State | What they see | What they can do |
|---|---|---|
| Interviewer speaking | The question in full, "Speaking…" | **Skip** to answer right away |
| Listening | "Listening", their words appearing | Talk, pause, tap the text to edit |
| About to send | "Sending in 3…" | Keep talking (cancels it), **Send now**, or **Wait** |
| Interviewer thinking | "Reading your answer" | Nothing needed |
| Paused | "Microphone off" and why | **Continue talking**, or type |

```
┌──────────────────────────────────┐
│ Technical Manager   ● Live  29:44│
├──────────────────────────────────┤
│ Question 1                  ↻    │   ↻ = hear it again
│ Please walk me through your      │
│ career so far…                   │
├──────────────────────────────────┤
│  ● Listening                     │
│  "I started as a support engineer│
│   and moved into…"               │
│                                  │
│  [ Type instead ]   [ Send now ] │
└──────────────────────────────────┘
```

---

## 3. Rules

| # | Rule |
|---|---|
| V1 | The question is always on screen in full. Nothing is only spoken. |
| V2 | The mic is off while the interviewer speaks, so it doesn't hear itself. |
| V3 | An answer sends itself after **4 seconds of silence plus a 3-second countdown**. Talking again cancels the countdown. An answer of three words or fewer waits 8 seconds first, since it may only be a start. |
| V4 | Silence before they've said anything never sends. After 20 seconds it shows "Take your time", and that's all. |
| V5 | Touching the text turns the mic and automatic sending off for that answer. They press Send. |
| V6 | Automatic sending can be switched off in the room, for people who pause a lot. It's remembered. |
| V7 | They can switch between Talk and Type at any point, without losing words or time. |
| V8 | Leaving the tab turns the mic off, and it doesn't come back on by itself: they press **Continue talking**. The existing pause and time-away rules still apply. |
| V9 | If speech fails mid-interview, what they said stays in the box and they carry on by typing. |
| V10 | The clock runs the same way as today, including while the interviewer speaks. |
| V11 | In Talk, questions are written to be heard: about 45 words at most, one thing at a time. Type keeps today's limit of 90. |
| V12 | The report is told which answers were spoken, so nobody is marked down for a word the browser misheard or for missing punctuation. |
| V13 | We never receive audio. The server gets the same text it gets today. |
| V14 | Voices that run on the person's own device are preferred. Online voices send the question to the browser's maker, and questions can mention someone's resume, so they're used only when there's no other, and the Privacy Policy says so. |

Answers keep today's limit of 4,000 characters, which is several minutes of talking. Near the limit the room
says so and stops listening instead of cutting words off.

---

## 4. What could go wrong

| Risk | What we do |
|---|---|
| It sends while someone is thinking | V3 to V6. The pause length is an admin setting, so it can change without a release. |
| The free voice sounds robotic | Pick the best English voice on the device and let people choose. On the owner's Windows Chrome there are six, none with an Indian accent, and the three natural-sounding Google ones are online voices (V14). The real answer is the comparison in phase 5. |
| Chrome cuts off long speech | [A known limit of about 15 seconds](https://issues.chromium.org/issues/41346274). We speak one sentence at a time. |
| iPhone won't speak without a tap | The interview screen shows **Tap to begin** when it needs one. |
| Phones stop listening sooner than computers | [Reported for mobile browsers](https://textintoaudio.com/speech-recognition-browser-support). We restart quietly, and test on a real Android phone and iPhone before offering Talk there. |
| Accents and technical words are misheard | Their words are on screen before sending, and V12 covers the report. |
| A gap while the AI thinks feels long out loud | First measurement (phase 2, locally): about 2 seconds from sending to the next question starting. Keep an eye on it on preprod. |

---

## 5. What changes in the system

**Database** (one migration, only new columns):

- `ai_interviews`: whether it was started in Talk or Type.
- `ai_interview_messages`: whether an answer was spoken.
- `mock_interview_config`: Conversation mode on or off (**starts off**), the silence before sending
  (3 to 8 seconds, 4 to start) and the countdown.

**Admin:** Interview settings gets a Conversation mode switch and the two timings. AI interview sessions show
Talk or Type on each interview.

**No new package and no new service.** Speech in and out is the browser's own. The AI makes the same
calls as today. Spoken answers may run longer than typed ones, which adds a little to the cost of each
call, so phase 5 measures it.

**Wording to update with it:** the Privacy Policy, the prep page, the AI interview landing page and its FAQ,
the AI mock interviews guide, and the knowledge base article.

---

## 6. Build order

Each phase ends with a check by the owner.

| Phase | Size | What gets built | The owner checks |
|---|---|---|---|
| 0. Microphone fix | S | Section 1, with a check so it can't come back | The mic button still works |
| 1. Screens | M | Prep page choice, sound and mic check, every room state, with sample data, at 375 and 768 px | The look and the wording |
| 2. Talking and listening | L | Speaking by sentence, listening, pause and countdown, switching, errors | A full practice interview by voice |
| 3. Data and interviewer | M | Migration, shorter spoken questions, the report rule (V12), admin switch and timings | A real interview and its report |
| 4. Checks and wording | M | Check script, privacy, guide, landing page, knowledge base | The wording |
| 5. Voice choice | S | The free voice next to one or two natural AI voices, with the measured cost per 15, 30 and 60 minutes | Which voice goes live |

It stays switched off for everyone else until phase 5 is decided.

**Done when:** a 30-minute interview can be finished on a computer without touching the keyboard; nothing
said is lost in any failure in section 4; typed interviews behave exactly as before; and the existing mock
interview checks still pass.

---

## 7. The owner's decisions (December 12, 2026: all as recommended)

| # | Question | Decision |
|---|---|---|
| 1 | Release the microphone fix now, on its own? | **Yes.** It may be affecting people today. |
| 2 | Send answers automatically after a pause? | **Yes**, 4 seconds plus a 3-second countdown, with a way to turn it off. |
| 3 | Should the clock stop while the interviewer speaks? | **No.** A real interview doesn't stop, and shorter questions keep it fair. |
| 4 | Offer Talk on phones from the first release? | **Computers first**, phones once they pass on real devices. |
| 5 | Same price for Talk and Type? | **Yes for now.** Look again in phase 5 if a paid voice is chosen. |
