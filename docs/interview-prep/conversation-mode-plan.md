# Conversation mode: plan for step 1

Status: **approved by the owner, December 12, 2026**, with all five recommendations in section 7. It changes
decision D8 in [spec.md](spec.md). Phases 0 (the microphone header), 1 (the screens, approved
by the owner) and 2 (talking and listening) are done. Behind the switch in Interview settings, off by default.

**Changed by the owner the same day, after a full practice interview by voice:** there's no Talk or Type
choice. Every interview is spoken, and a box to type in is always there. The room has a moving stage above
the conversation, so it feels like someone is talking (section 2).

The interviewer asks out loud and the person answers by talking, without touching the keyboard.
Where the browser can't do it (phones for now, and Firefox), the interview is typed, exactly as before.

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

A short **Check your sound** card, with nothing to choose:

1. **Play a sample** to hear the voice, and pick another if they like. The voice is remembered on that browser.
2. **Test the microphone** with a sentence. Their words appear, so they know it works.

If either fails, it says what's wrong before the clock starts. The card isn't shown where the browser can't
do it.

### In the interview

The top part is the **stage**: an orb that moves with the voice, with the state in words under it. The
conversation and the answer box sit below, and the stage stays in view while they scroll. The side panel is
quieter than in a typed interview: time, pace in two words, progress, topics, and a tip only when they ask.

| State | The stage | What they can do |
|---|---|---|
| Interviewer speaking | Blue and violet, moving with each word | **Skip to my answer** |
| Listening | Teal, moving with their own voice | Talk, pause, or tap the box to type |
| About to send | A ring closes around the orb, "Sending in 3…" | Keep talking (cancels it), **Send now**, or **Wait** |
| Thinking | Soft violet, slow | Nothing needed |
| Typing, or mic off | Gray and still, with the reason | Type and **Send**, or **Turn the microphone on** |
| Over | Stays for the spoken goodbye, then makes way for the end card | See the report |

```
┌──────────────────────────────────┐
│ Technical Manager ● Live  29:44 End│
│             ~~~( ◉ )~~~          │
│          Listening to you        │
├──────────────────────────────────┤
│ Question 1                  ↻    │   ↻ = hear it again
│ Please walk me through your      │
│ career so far…                   │
├──────────────────────────────────┤
│ I started as a support engineer  │
│ ☑ Send when I pause   [🎤] [Send]│
└──────────────────────────────────┘
```

- **The interviewer's movement is the real loudness of the voice.** Only when the browser's own voice has to take
  over does it follow the words instead, because browsers don't share that sound.
- **The person's movement is their real volume** in Chrome and Edge, measured on their computer and thrown
  away. Safari follows the words as they arrive, because a second use of the mic there can cut off speech to
  text.
- **Light**, approved by the owner on December 12, 2026: it goes with the rest of the site. Dark colors exist but
  haven't been checked on screen (`THEME` in `talk-stage.tsx`).
- People who ask their device for less motion get a still orb that only changes color.

---

## 3. Rules

| # | Rule |
|---|---|
| V1 | The question is always on screen in full. Nothing is only spoken. |
| V2 | The mic is off while the interviewer speaks, so it doesn't hear itself. |
| V3 | An answer sends itself after **4 seconds of silence plus a 3-second countdown**. Talking again cancels the countdown. An answer of three words or fewer waits 8 seconds first, since it may only be a start. |
| V4 | Silence before they've said anything never sends. After 20 seconds it shows "Take your time", and that's all. |
| V5 | Tapping the box turns the mic off for that answer. Changing the words turns automatic sending off too, so they press Send. If the question is still being read, it finishes first. The next question is spoken as usual. |
| V6 | Automatic sending can be switched off in the room, for people who pause a lot. It's remembered. |
| V7 | They can speak part of an answer and type the rest, in any order, without losing words or time. |
| V8 | Leaving the tab turns the mic off, and it doesn't come back on by itself: they press **Turn the microphone on**. The existing pause and time-away rules still apply. |
| V9 | If speech fails mid-interview, what they said stays in the box and they carry on by typing. |
| V10 | The clock runs the same way as today, including while the interviewer speaks. |
| V11 | Questions are written to be heard: about 45 words at most, one thing at a time. Typed interviews too, since December 12, 2026. |
| V12 | Nobody is marked down for a word the browser misheard or for missing punctuation. Each answer remembers if it was spoken; before scoring, a separate AI call puts misheard words and punctuation right and changes nothing else. Measured on December 13, 2026: the same answers scored 1.3 points lower out of 10 as heard than typed, and telling the report to allow for it barely helped. With the correction the difference is about 0.3, and weak answers score the same. |
| V13 | We never receive audio, and measuring their volume for the stage records nothing. The server gets the same text it gets today. |
| V14 | Voices that run on the person's own device are preferred. Online voices send the question to the browser's maker, and questions can mention someone's resume, so they're used only when there's no other, and the Privacy Policy says so. A paid voice service gets the interviewer's words too, only when admin picks it, and never the candidate's answers. |

However it ends, the interviewer says goodbye once: after the last answer, or when time runs out between
answers. Pressing **End interview** ends it quietly.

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
| Phones stop listening sooner than computers | [Reported for mobile browsers](https://textintoaudio.com/speech-recognition-browser-support). We restart quietly, and test on a real Android phone and iPhone before offering it there. |
| Accents and technical words are misheard | Their words are on screen before sending, and V12 covers the report. |
| A gap while the AI thinks feels long out loud | First measurement (phase 2, locally): about 2 seconds from sending to the next question starting. Keep an eye on it on preprod. |

---

## 5. What changes in the system

**Database** (one migration, only new columns):

- `ai_interviews`: whether it was a spoken or a typed interview.
- `ai_interview_messages`: whether an answer was spoken.
- `mock_interview_config`: Conversation mode on or off (**starts off**), the silence before sending
  (3 to 8 seconds, 4 to start) and the countdown.

**Admin:** Interview settings gets a Conversation mode switch and the two timings. AI interview sessions show
whether each interview was spoken or typed.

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
| 2b. The stage | M | No Talk or Type choice, the moving stage, the quieter side panel, a spoken goodbye when time runs out (done) | The look (approved) and a full interview |
| 3a. The interviewer | M | A welcome, real reactions, questions from the job and the resume, time managed, a proper close ([how it runs](interviewer-plan.md)) (done) | A real interview |
| 3c. The voice | M | A natural Indian voice and no filler sounds. The first one, goonj, ran free on the candidate's own computer. Removed on December 13, 2026 in favor of Sarvam: its training data was a license risk (done) | The voices (chosen by ear) |
| 3b. The switch | M | Interview settings → Conversation mode: on or off, provider, voices, pace, timing. Off gives the typed interview as before. Migration 0092 (done) | The settings |
| 3d. Spoken answers in the report | S | Spoken answers are put right for misheard words before they're scored (V12). Migration 0093 (done) | A real interview and its report |
| 3e. A paid voice | M | Sarvam, now the only provider: its key in admin, Zarina and Shubh, the cost of each interview recorded, a limit per interview. Its own pace, loudness, pitch, sample rate, codec and bitrate in admin. Migrations 0094 to 0096 (done) | The voices (chosen by ear) |
| 4. Checks and wording | M | Check script, privacy, guide, landing page, knowledge base | The wording |
| 5. Voice choice | S | The free voice next to one or two natural AI voices, with the measured cost per 15, 30 and 60 minutes | Which voice goes live |

It stays switched off for everyone else until phase 5 is decided.

**Done when:** a 30-minute interview can be finished on a computer without touching the keyboard; nothing
said is lost in any failure in section 4; typed interviews still work everywhere; and the existing mock
interview checks still pass.

---

## 7. The owner's decisions (December 12, 2026: all as recommended)

| # | Question | Decision |
|---|---|---|
| 1 | Release the microphone fix now, on its own? | **Yes.** It may be affecting people today. |
| 2 | Send answers automatically after a pause? | **Yes**, 4 seconds plus a 3-second countdown, with a way to turn it off. |
| 3 | Should the clock stop while the interviewer speaks? | **No.** A real interview doesn't stop, and shorter questions keep it fair. |
| 4 | Offer spoken interviews on phones from the first release? | **Computers first**, phones once they pass on real devices. |
| 5 | Same price for spoken and typed interviews? | **Yes for now.** Look again in phase 5 if a paid voice is chosen. |
| 6 | Let people choose between Talk and Type? | **No** (after trying it). Always spoken, with the box to type in. |
| 8 | Which voice? | First Divya and Sameer (goonj, free), then **Sarvam's Zarina and Shubh** (see 10). Admin sets how they sound for everyone. Candidates only ever hear a first name. |
| 10 | A paid voice as well? | **Sarvam, with Zarina and Shubh**, at its normal pace (December 13, 2026). goonj was removed the same day. Opted out of training, and v4 Flash confirmed for a paid product, by the owner the same day. |
| 11 | More than one voice company? | **Yes: Murf, then Sarvam, then Gnani** (December 20, 2026), in an order admin can change, each taking over when the one before fails. Candidates no longer pick: the kind of interview can ask for a woman or a man (all start on either), and the voice is picked at random so every one gets used. Only Sarvam starts switched on. |
| 9 | "Hmm" and "um" to sound human? | **No.** Tried, and they sound wrong from a made voice. |
| 7 | What should the interview screen feel like? | **Someone talking**, like a phone assistant: a moving stage on top, the text below. Light, approved after seeing it. |
