---
title: AI mock interviews (Interview settings, sessions and giving one back)
category: AI
summary: Admin → Mock interviews holds the module's settings and every AI interview session. A booking keeps the settings it was made under, so changes only affect new ones. The Availability switch alone decides what candidates see.
keywords: job brief, resume fit, fit score interview, job description first, generic questions, question flow, transition, bridge, conversation mode, interview words, characters used, interview report admin, read transcript, interview profit, sarvam bill, spoken interview, voice provider, voice service, voice order, voice priority, murf, gnani, sarvam, zarina, shubh, anisha, woman or man interviewer, voice api key, voice cost, interviewer voice, pace, loudness, pitch, sample rate, codec, bitrate, talk or type, mock interview, ai interview packages, package credits, compare interview prompt, interview prompt test, sample interview, interview prep, practice interview, credit, refund interview, give back, allowance, interview price, coming soon, module settings, module settings, interview settings, ai interview sessions
---

AI mock interviews live under **Admin → Mock interviews**. There are two screens today: **Interview settings** and **AI interview sessions**. Expert interviewers, Expert bookings and Expert payouts are for the expert interview release and show "soon".

## What candidates see right now

The **AI interviews** switch in Interview settings → Availability decides whether candidates get the feature or a Coming soon page, in every environment. It starts on Coming soon, so a new environment stays closed until you open it there. Leave prod on Coming soon until the roadmap's rollout step.

The same switch controls the public side. While it's open, the landing page at `/ai-mock-interviews` is live and linked from the homepage (the "Make your mistakes here" section), the header (Mock interviews), the footer, the pricing page (a plan row and a price question), the sitemap and `/llms.txt`. On Coming soon the page is a 404 and every one of those links disappears. Its kinds of interview, lengths and per-minute prices come straight from Interview settings, so changing a price changes the page. While Conversation mode is on, the page also has a Hear the interviewer section with a short recorded sample (public/home/interviewer-sample.mp3, made once, so playing it costs nothing) and names the voices switched on there; with it off, that section and the button disappear and the page talks about questions one at a time instead of out loud. The page says what students get, never how it works inside (no speech service, AI keys or allowances). Signed-out visitors who press Book a practice interview go to the login page and land on the booking form after signing in. The page's sample report is made up, and its skill bars show words (Strong, Solid, Work on) rather than scores, so it never reveals how Interview settings → Scoring weights the overall score.

The Privacy Policy covers AI interviews while they're open, and permanently once anyone has booked one: what an interview stores, what goes to the module's AI service, that spoken answers are turned into text by the browser's own speech service (the app never gets audio), and how long the event logs are kept (Settings → Data retention).

When it's open, the AI mock interviews page starts with a **Get ready** checklist while anything is missing:

| Item | Ready when | If not |
|---|---|---|
| An interview to use | The plan has included interviews left, or online payment is available | Needed to book. Links to the plan page |
| Resume | A saved resume with readable text (300+ characters) | Recommended. They can still paste one while booking |
| Career profile | The profile is complete | Recommended. The interviewer reads target roles, skills, experience and seniority |
| A real interview coming up | A lead is at the Interview stage | Optional. Offers "Prepare for it" for that lead |

Once everything is ready and they have bookings, it folds into one line. When everything is ready it also has a close (✕) button, so someone who hasn't booked yet can fold it too; that browser remembers, and the full list comes back if something stops being ready. Finished items show just their title; only the ones still to do explain why and how.

Below the counts, **Interviews coming up** lists the user's Interview-stage leads with where each one's practice stands. The **How it works** steps at the bottom of the page show only until the user's first booking.

## AI interview packages

A package lets a candidate buy several AI mock interviews at once for less than booking them one by one. They're for AI mock interviews only, never Expert interviews or Lead management. The full rules are in `docs/interview-packs/spec.md`.

**Building one.** Mock interviews → AI interview packages → New AI interview package. A package is a list of interview types (a level and a length) with a count each, a discount off the list price, a validity in days, and an optional Popular badge. The editor shows three prices (list, booking them one by one at today's level discounts, and the package price) and, under Price and profit comparison, the profit on each price at worst case (every interview runs its full length). The cost covers the AI and the interviewer's voice, with the voice's GST. Cost per minute comes from the last 30 days of completed interviews of that level, and only spoken ones count while Conversation mode is on. Until a level has enough of them (Interview settings → AI interview packages), the estimate you set there is used, or what interviews of any level have really cost so far when that's higher.

**Codes can turn a profit into a loss.** A referral code takes its discount off and then pays the partner a commission, and the voice still has to be paid for. When a live code would sell a package at a loss, the list shows the loss in red with the code's name, the package counts under **Needs a look**, and the editor says what to change. It's a warning only: the code keeps working until you change it.

**Putting it on sale.** Save and make active, or Make active from the list. The server checks again: a price below the cost of the AI and the voice plus the gateway fee is refused, and a margin under your minimum asks you to confirm. Once a package has been on sale its interview types and discount are locked; duplicate it to sell a different mix. Name, description, Popular, display order and validity can still change. Archive takes it off sale without touching credits already sold. A draft that never went on sale can be deleted. Packages are only on sale while AI interviews are Open.

**Buying.** Candidates buy inside the app, on Mock interviews → AI interview packages (the public AI mock interviews page shows up to three active packages, the biggest saving first and the lower price on a tie, whether or not they're marked Popular; it calls them mock interview packages with an "about ₹X each" price per interview, and sends Buy there, through sign-in). Billing details are asked for first, as for every payment. The price is worked out on the server and frozen on the order, so a later edit never changes what someone bought. When Razorpay confirms the payment, the buyer gets one credit per interview, an invoice with one line per interview type, and the "AI interview package bought" email (Masters → Email templates). The purchase shows in their Orders & payments.

**Using credits.** When booking, the plan's own interviews are used first, then a credit of exactly that level and length (the one expiring soonest), then paying. A credit can't be used for a different level or length. Credits of the same type from different purchases are counted together on the booking form and the AI mock interviews page ("Easy · 30 min (2)"); a booking takes the one from whichever purchase expires first. The booking says "Package credit" in the candidate's list and in AI interview sessions. If an interview booked with a credit fails on our side, Give back works as for any interview: a new booking of the same interview at no charge.

**Expiry.** Credits expire after the package's validity, counted from the payment. Seven days before, if any are still unused, the daily mock interviews job sends "AI interview credits expire soon" once per purchase. Expired credits stay on record. There are no refunds for unused credits.

**Sales and support.** Sales → AI interview package sales lists every purchase with credits used, left and expired, what was paid, the invoice, and "Owed in service": the value, before GST, of credits that are unused and not expired. Give credits adds the interviews of any package that has been on sale to a user's account by hand, free, with a reason of at least 10 characters; they show as "From support" to the user. Purchases and credits are never deleted, by the database itself.

## Practice on leads

The same switch hides everything practice-related on the lead side: the practice panel on each lead, the Practiced chip and filter, the Practice interview menu item and the prompt when a lead moves to Interview. The article on interview practice on leads covers those.

## Interview settings

Each section has its own **Save changes** button and only saves that section.

| Section | What it sets |
|---|---|
| Availability | Open or Coming soon for AI interviews and for expert interviews. Changing the AI switch asks you to confirm. Interviewer applications and Pause new bookings are for the expert interview release |
| AI service | The Mock interviews AI keys (primary and backup, with a model each), the same card as in Settings → AI, and below it the price of each key's model, read from Settings → AI model prices (read only here, with the same **Update now**). See the AI keys article for how the backup takes over and what **Test key** shows |
| Interview rules | Kinds of interview, the lengths candidates can pick (15, 30, 45, 60 minutes), minutes per question (sets the most questions an interview can have), wrap-up extension, **Time away allowed** (in total, across every disconnection) and the pace grace period |
| Conversation mode | Whether interviews are spoken or typed, and for spoken ones the voice services and their order, who interviews for each kind, and the timing (below) |
| Pricing | A rate per minute for Easy, Medium and Hard, each with its own discount switch and percentage. Under each length: what candidates pay, the most it can cost us (AI and voice, with the voice's GST) and what's left after the gateway fee |
| Bookings | How many days a booking stays valid, and how many days before expiry the reminder goes out (0 sends none) |
| Scoring | The weight of each of the five skills in the overall score. They must add up to 100% |
| Prompts | The question plan, interviewer and evaluation prompts. They set the interviewer's tone and what it looks for. What each kind of interview, difficulty and topic choice means, the order of the interview, the follow-up limit and the reply format are fixed in the app, so no wording can switch them off. **Reset to default** puts the built-in wording back, and **Compare** tries the wording in the box against the built-in one (below) |

**Kinds of interview** should all be rounds that work as a spoken one-on-one conversation, because that's what the interviewer does: no code editor, whiteboard or uploads during the interview. Coding, System design, Data analytics and Case study were taken out on November 24, 2026 for that reason. The list for new environments is HR interview, Recruiter screen, Behavioral interview, Managerial interview, Technical concepts, Product management, Project management, Leadership, Stakeholder and client communication, Sales and account management, Customer success and support, Guesstimates and problem-solving, Salary and offer discussion, and Final round. The name is passed to the interviewer as written, so a descriptive name gets better questions. Each kind shows with an icon on the booking form and the public page. Tap a kind's icon in Interview rules to choose another from the picker, and pick one with the button beside **Add a kind of interview** when adding a new kind, then **Save changes**. A kind without a chosen icon uses its built-in default, or a speech bubble for one you added. The built-in kinds also come with suggested topics; a kind you add gets the general topics.

### Conversation mode

**On**, the interviewer speaks and the candidate answers out loud, with a box to type in as well. **Off**, questions are shown and answers are typed, with the mic button for dictation. It starts off in a new environment. Phones, Firefox and other browsers that can't do it are always typed. An interview already under way changes the next time its page opens.

| Setting | What it does |
|---|---|
| Voice services | Murf, Sarvam and Gnani, in the order they're tried. The arrows change the order, **On** and **Off** decide who takes part, and **Set up** opens a service's key, sound and voices |
| Interviewer for each kind | **Either**, **Woman** or **Man** for each kind of interview. Every kind starts on Either |
| Pause before the countdown | How long the candidate is quiet before their answer starts to send (2 to 10 seconds, 4 to start). Too short cuts off people who stop to think. A very short answer waits twice as long |
| Countdown | The last seconds before it sends (0 to 5). Talking again cancels it |

**How an interview gets its voice.** Candidates don't choose. The kind of interview says woman, man or either, and for either we toss a coin. Then one of the ticked voices is picked at random from the first service that works, and not the one that person had last time when there's another. The sound check, the greeting and every question use that voice. On **Check your sound**, before the interview, candidates hear it and test their microphone.

**When a service stops during an interview,** the next one in the order takes over in the middle of the conversation, a woman's voice for a woman's and a man's for a man's, and it stays to the end. The interviewer keeps the name from the greeting. If every service fails, the candidate's own browser speaks, and that voice may not match. The event log has a line for each change, such as "Zarina (Sarvam) took over from Anisha".

| Service | Voices ticked to begin with | Price before GST | Worth knowing |
|---|---|---|---|
| Murf | Anisha, Kavya, Nimisha, Samar, Pranav | About ₹0.93 for 1,000 characters | The cheapest and the quickest to start. It charges in dollars, so check the price when the rate moves. Answers 5 requests at the same time, and the app keeps to that |
| Sarvam | Zarina, Shubh | ₹2 for 1,000 characters | 14 voices to choose from |
| Gnani | Priya, Sunaina, Shlok | ₹1.80 for 1,000 characters | Answers one request at a time for the whole account, so keep it last. When it's busy the next service speaks |

Only Sarvam is on in a new environment. Each service that's on needs a key and at least one woman and one man ticked. Candidates never see a service's name.

**Setting up a service.** Choose **Set up**, paste the key from your account there, check the price per 1,000 characters and choose **Save key and price**. The key is tried first, so a wrong one is never stored, and afterwards you only see its last four characters. Then **Listen** to the voices, switch the service **On** and **Save changes**. To remove a key, switch that service off and save first.

**Voice settings.** Each service has its own, and they apply to every candidate. **Listen** plays the settings on screen, saved or not, so you can try things freely. **Reset to default** puts them all back.

| Setting | Service | What it changes |
|---|---|---|
| Pace | Sarvam | 0.5 to 2 times the normal speed. Around 1 suits an interview; much faster is hard to follow |
| Speed | Murf, Gnani | -50 to 50 for Murf. Gnani only has slower, normal and faster |
| Loudness | All | 0.1 to 2.5, on the same scale for all three, so give them the same number and a change of voice isn't a change of volume. Candidates still have their own volume |
| Pitch | Sarvam, Murf | Below 0 is deeper, above 0 is sharper |
| Sample rate | Sarvam | How much detail the sound has. 24k is the starting value, 48k is the clearest, and 8k sounds like a phone call |
| Audio codec | Sarvam | The file type. Stay on MP3 unless you have a reason: it plays in every browser. Opus works only at 8k, 16k, 24k and 48k |
| Audio bitrate | Sarvam | Less saves the candidate data and sounds rougher. It applies to MP3, AAC and Opus up to 24k |

None of these changes the cost. If a voice doesn't play after a change, go back to the defaults first.

**What it costs.** Each thing the interviewer says is added to that interview's AI cost, and it's listed under Monitoring → AI usage as **Interviewer's voice** with the service that said it. Those lines have no tokens, because voices are charged by the character, and the price is the one saved beside the key, not the one in AI model prices. Samples count too, though each is made only once until the server restarts. An interview can use at most 500 characters per booked minute, more than twice what one needs. After that the candidate hears their browser's own voice and the interview carries on.

**When a service stops.** If it refuses the key, runs out of credit, or fails three times in a row, every admin gets an email ("Interviewer's voice not working", at most once every 6 hours for each service) saying who speaks instead, and the dashboard's Needs attention shows it until the service works again. New interviews leave it alone and try it again every 5 minutes. Messages the browser had to say show **Voice failed** in the list. To fix it, top up the account or save a new key, then press **Listen** beside one of its voices: the first sound clears the warning.

This month's characters and cost, for interviews and for samples, are in the box under the key, with what a spoken interview costs a minute.

**Before you switch Murf or Gnani on in production.** The interviewer's words go to the service, and a question can mention someone's resume. Candidates' answers are never sent. Our Sarvam account is opted out of training, and Sarvam has confirmed that Bulbul v4 Flash may be used in a paid product (December 13, 2026); keep that confirmation on file, and opt out any other Sarvam account before saving its key. Murf and Gnani haven't confirmed in writing whether they train on what's sent, and neither says if free credit may be used in a paid product. Murf's terms do allow its voices for commercial use, and both sell them for live voice agents (read on December 20, 2026). While a service is on and AI interviews are open, the Privacy Policy says by itself that the interviewer's words go to a company that turns them into speech.

### Comparing an interview prompt with the built-in one

Each prompt in Interview settings → Prompts has a **Compare** link (grayed out under 20 characters). It runs the built-in prompt and whatever is in the box, saved or not, side by side, on a **sample interview**. Both get exactly what a real interview would send, built by the same code, on the Mock interviews key, so the only difference is the prompt. Nothing is saved, and no real interview is touched.

The samples are made up, never real candidates' interviews. There are three: a data analyst with strong answers, the same job and questions with weak answers, and a customer success manager with mixed answers.

- **Question plan** shows each side's opening and planned questions, with topics and tips.
- **Interviewer** replays one moment: pick an answer in **Reply to** and see what each prompt says next (Follow-up, Next question, Asks for their questions or Ends the interview). The candidate's answer is shown above the results.
- **Evaluation** shows each side's overall score (with the current Scoring weights), the five scores, the strengths and what to improve (tap one for the full text) and how many questions it marked missed. Each sample says roughly where a fair report should land. Run both data analyst samples: a good evaluation prompt scores them far apart.

**Run again** adds runs, up to three, and evaluations show each side's average and spread. Each run is two AI calls on the Mock interviews key, listed in AI usage as **Interview prompt comparison**, and a report run costs about as much as a real report.

**Changes never touch existing bookings.** When a candidate books, the booking keeps a copy of the timing rules, its level's price and the weights in force at that moment. So raising a price or changing the wrap-up time only affects bookings made after you save.

The Mock interviews AI keys are separate from the App AI keys, so mock interview usage and cost are tracked on their own, and interviews don't count toward users' AI tokens.

## Plans and the allowance

The plan editor has **AI mock interviews included**. A paid plan has two numbers: one **on monthly billing** and one **on yearly billing**. Someone who pays monthly gets the first for that month, someone who pays yearly gets the second for the whole year. Either way they can be used any time in that term, and unused ones end with it. On the Free plan there's one number, once ever. A renewal or upgrade starts a fresh count.

Which number applies comes from how the user's current term was paid for (`user.plan_period`, saved when the payment is confirmed). A plan an admin assigns runs a month, so it uses the monthly number, and so does any term from before this existed. The AI mock interviews page says "(yearly)" after the plan name for a yearly subscriber. Anything beyond the allowance is paid per minute at the level's rate, through the same Razorpay checkout as plans. The price includes GST. The booking only counts once the payment is confirmed with Razorpay, its validity starts at payment, and the "AI interview payment received" email carries the invoice. Paying needs complete billing details, asked for before anything is booked. A booking whose payment never goes through disappears after a day; its order stays in Orders & payments as cancelled or failed. A paid interview isn't refundable, even if it's never started before its booking expires; only payment errors (a double charge, the wrong amount, or a payment that went through without a booking) are refunded, by hand in Razorpay. The booking form says so above the Pay button, and so do the Refund & return policy and the invoice.

## How an interview runs

Picking **Other** as the industry on the booking form asks which one. The AI and the candidate's screens use what they typed, and admins see every typed industry in Customers → “Other” answers.

1. **Job brief, right after booking.** Before any question is written, the AI reads the job description the way a hiring manager would: what the job needs, most important first, each marked must-have or nice to have, with the line it comes from, plus real situations from that job and the tools it names. It then checks the resume against each requirement: shown, in part, or missing. The resume's fit (0 to 100) is worked out by the app from those, not guessed by the AI: a must-have counts twice, "in part" counts half. It runs in the background as soon as the booking is made, so starting isn't slower. A paid booking, or one whose brief failed, gets it at the start instead. **Edit setup** that changes the role, company, industry, job description or resume clears the brief, and the start makes the new one (so edits never cost AI calls); a brief still being written when the booking is edited is dropped ("Job brief dropped: the booking was edited while it was being written"), so the questions and fit are always for the job as it is now. A long AI reply is cut to size rather than thrown away: the first 12 requirements are kept. AI usage lists it as **Interview job brief and fit**, and the event log shows "Job brief: 5 requirements, resume fit 50". With no job description (General preparation, or fewer than 100 characters) it's built from what the role usually needs and there's no fit score; the booking form tells the candidate to paste the job description for questions about that exact job.
2. The candidate presses **Start interview** on the briefing page. The AI writes a question plan sized to the length (length ÷ minutes per question). Topics start on **Cover all topics**, so the questions spread across the role, the job description and the resume. **Choose topics** lets the candidate add up to 10 (their own or from suggestions), and every one is covered. Choosing topics but adding none counts as Cover all topics. The bookings list shows those as "Whole role". It reads the job brief, the resume, the job description and the candidate's career profile (the report uses the profile too). **The job description decides what is asked; the resume only decides how** (which of their own examples to ask about, and how to raise what's missing). Every question after the opening tests one requirement from the brief, must-haves first, and at most about one in five is about a resume point. The fit changes the balance: below 50 it builds most questions on this job's real situations and says something isn't on the resume in at most two questions, kindly; from 75 it goes deeper into specifics and trade-offs. Questions ask what they'd do in a moment from the job, never how they feel about part of it or what interests them (one motivation question is allowed where the kind of interview asks about motivation), and no two prepared links start the same way. A question that could be asked for any job with that title isn't allowed: each one is built on a line of the job description or a situation from the brief. Without topics, the questions are ordered so each follows from the one before, and every question gets a prepared sentence leading into it from the last one's subject. Kinds not planned by requirement (Guesstimates and problem-solving, Salary and offer discussion) only use the brief to set the scene. If they've practiced for the same role before, it avoids the questions from their last three interviews for it. The questions follow the booking form strictly:

   | Choice | What it does |
   |---|---|
   | Kind of interview | Decides the type of question. An HR interview asks about motivation, fit and career choices, never how to run a project; Salary and offer discussion is the negotiation; Final round assumes the earlier rounds went well. Each built-in kind has its own rules, and one you add goes by its name |
   | Topics | Every question after the opening is about one of the chosen topics, shared evenly. Cover all topics draws on the job description and resume |
   | Difficulty | Easy asks one simple thing at a time, Medium has one complication, Hard mixes medium and hard |
   | Role and industry | Situations fit the role and happen in that industry |

   A second AI call then checks every question against these choices, and that it's specific to this job, and replaces the ones that don't fit. The app also lists what the plan got wrong against the brief (a question testing no requirement, a must-have not asked, too many about the resume, more than two pointing out what's missing, more than one about feelings, interest or motivation (read with curly apostrophes too), links that start alike) for that check to fix. Its replacements are used one at a time, and one that adds a problem (for example drops a must-have) isn't used. If the interview is started twice at once (two tabs), only one start writes the plan and the other waits for it; the start writing the questions shows a sign of life every 10 seconds, so if it stops (a crash or restart), the next start takes over after 30 seconds. A tab that waits answers within 45 seconds ("Your questions are still being prepared. Try again in a moment."), under the server's 60-second limit. A booking left with no questions written goes back to ready once its start has shown no sign of life for 30 seconds, and is never closed as time away used up, so a paid or package booking isn't spent. The event log shows it ("Plan checked against the choices; 1 of 6 questions replaced; 1 replacements not used, they added a problem; job brief problems 2 before, 0 after"). It adds 2 to 3 seconds to the start. If the plan fails, the booking stays ready and nothing is used up.
3. The interview has three stages:

   | Stage | What the candidate hears |
   |---|---|
   | Welcome | A greeting and one easy question, such as how they're doing. Not scored |
   | Questions | The planned questions. The interviewer first acknowledges something specific they said, then asks a follow-up (two at most, often none) or moves on. Moving on is always acknowledgement, a linking sentence from their answer (or the subject so far) to the next subject, then the question, so the topic never changes out of nowhere |
   | Close | "Do you have any questions for me?", answered only from the job description, then a goodbye. Not scored |

   It never says how an answer went; that's for the report. The planned number is the most it asks. A quick candidate gets every question and can finish early. A slow one gets fewer follow-ups and may not reach the last questions, which are the least important ones. If the AI doesn't reply, or leaves out the linking sentence, the plan's prepared one is used before the next planned question, so the interview carries on without a sudden jump.
4. **The clock only counts connected time.** The screen checks in every 15 seconds. Leaving the interview screen (another page in the app, a reload or closing the tab) pauses the interview at once. If the screen just stops checking in, as with a crash or a lost connection, the candidate shows as away after 20 seconds and counts as disconnected after 45, with the time away dated from the last check-in. Either way the clock stops where it was.
5. Time away is one allowance for the whole interview: **Time away allowed**, 15 minutes by default. Every disconnection spends from it, and the next one only gets what's left, so a candidate can't close the tab after each question to look things up. A shaky connection that drops for half a minute a few times barely touches it. When it runs out, the interview closes with the answers so far and is scored on those. The clock itself never restarts; it always picks up from where it stopped.

   While it's paused, the candidate's bookings list shows it as **Paused**, with a countdown ("7:56 left to resume") and the time to be back by. The countdown runs to a fixed deadline, so the browser's Back and Forward buttons don't restart it, and the bookings list and the prep page read themselves again when shown from history, when the tab comes back into view, and for a short while after an interview was running. That last one catches the pause sent on leaving, which is now sent the moment the candidate clicks away or presses Back. The same goes for a finished interview whose report is still being written: the bookings list, Interview history and the report page check again every 10 seconds for three minutes, then once a minute, and switch to the report when it lands. If the tab stays open but goes offline, the screen shows the time away left counting down, and the gap is taken from the allowance when it reconnects. A reply the AI was still writing when the candidate left is kept, so the next question is waiting when they come back.
6. The close starts with about 2 minutes left. If the time runs out before that, the wrap-up begins: no new questions, just the close, and the interview ends with the goodbye or when the wrap-up time runs out.
7. The report is written right after. Answers given out loud are corrected for misheard words first, because the browser hears "forecast" as "four cast" and a report would mark that down. Only wrong words and punctuation are put right: nothing is added, and an answer that comes back changed too much is scored as it was heard. The event log says how many were corrected. What the candidate sent isn't changed. If the AI reply doesn't fit the report format it's retried; if it still fails, the upkeep job tries again (up to six times) and the interview shows as waiting for its report. The candidate gets an "Interview report ready" email. Below the score, the report has **How your resume fits this job**: the fit score and its band (the same bands as a lead's fit score), two sentences on what they bring and what to prepare, then what their resume shows and what to prepare, must-haves marked. Without a job description it says the questions were about the role in general instead. Admins see the same card at the top of the session's Report tab (**Resume fit for this job**), even before the report is written. Interviews from before December 24, 2026 have no job brief, so no card.

An interview that ends with no real answers (ended straight away, never resumed, or only the greeting answered) has nothing to score and no report. Here it shows as **Failed**, so you can give it back. The candidate sees it as **Ended before answering**, with a Book again button. An interview stopped by a problem on our side (the AI not answering) shows to the candidate as **Stopped by a problem**, with a link to support.

Every AI call adds its tokens to the interview, and its cost comes from Settings → AI model prices for the model that call ran on, at that moment. That's the same price AI usage logs the call at. A model with no price adds no cost, and Interview settings → AI service warns about it. (Before November 30, 2026 the cost used three token prices typed into Interview settings.)

## The upkeep job

Every 5 minutes the server runs **Mock interview upkeep** (job "interviews"). It closes interviews whose time away has run out, retries reports that failed, marks unstarted bookings as expired once their date passes, sends the "booking expires soon" email (Interview settings → Bookings; 0 turns it off) and clears unpaid bookings older than a day.

## The AI interviews screen

It lists interviews that have started, from the last 7 days by default. The boxes along the top filter by status. Under them are the totals for the interviews shown: income, voice cost, AI cost, profit, average score, minutes used, cost per minute used and voice characters. Besides status, level and payment you can filter spoken or typed, and order the list by cost, profit, score or voice characters.

Each row shows the score, the time used against the time booked, what each side said (characters and words), the cost with the voice and the AI apart, the income and the profit. Select rows to export them as CSV with every number. The export never has answers, reports or resumes in it.

**Charts and costs** is the second tab. It has sessions, cost and average score over the dates, then two tables:

| Table | What it's for |
|---|---|
| By level and length | What an average Easy 15-minute or Hard 60-minute interview costs and earns, so you can see whether its price is right |
| Voice services | Every character we asked each service for in the dates, for interviews and for samples, with the cost and GST. Compare it with the usage page in your account there. Anything made on a service's own site isn't in it |

**Archived by user** under a status means the user cleared it from their own screens. It's still here, and in every total. The interview archive article covers restoring one for them.

### One interview's page

Choose an interview's role, or **Open interview** in its Action menu.

- **Words and cost** counts the words and characters of the interviewer and the candidate, shows the sum for each voice service (characters ÷ 1,000 × price, plus GST) and splits the cost into the question plan, the replies, the report and the voice.
- **Report** is the report the candidate got.
- **Conversation** is everything said, with the time and the characters of each message.
- **Resume and job** is the resume text and job description the AI was given.
- **Event log** shows what happened: when it started, each question, disconnections, errors and the end. Read it before deciding on a give-back. Logs are trimmed by Settings → Data retention (AI interview event logs); the interview and its report stay.

The report, conversation, resume and job description open only once the interview is over. Each admin who opens them is written in the event log, at most once an hour. Don't copy them anywhere else: candidates haven't agreed to that yet (`docs/privacy-policy-points.md` has what must be settled first).

### How the money is worked out

| Number | How |
|---|---|
| Voice cost | The characters each service spoke, at the price saved beside its key, and 18% GST on top. Every character counts, spaces too, but nothing is rounded up to the next 1,000: at Sarvam's ₹2, 2,734 characters cost ₹5.47, or ₹6.45 with GST |
| AI cost | The tokens of every AI call at the prices in Settings → AI model prices |
| Income | Before GST: what was paid for the interview, or the package credit's share of its package. Free ones count as 0. Plan interviews show **Plan** and no profit, because the plan's price covers them with everything else |
| Profit | Income less the voice (with GST) and the AI. Razorpay's fees and voice samples aren't taken off |

Characters charged can be a few fewer than the interviewer's characters: the space between the two parts of a message isn't sent, and a part the voice missed isn't charged. They can also be more, when a question is made again after a reload. The cost of each step is known for interviews since December 13, 2026, while their AI usage log is kept; older ones show the AI and the voice as one line each.

## Giving an interview back

For an interview that **stopped early** or **failed**, the row menu has **Give interview back**. It creates a new booking with the same setup (role, kind, level, length, resume and job description) at no charge, valid for the current booking validity. No money moves; it isn't a refund.

You must write a reason of at least 10 characters. It's kept on the new booking along with who gave it back. Each interview can be given back once; a second attempt is refused, even from a double click.

## What's enforced on the server

None of these rely on the screens hiding a button:

- **Coming soon closes everything.** With AI interviews on Coming soon, every AI interview page shows the Coming soon panel, and booking, editing a booking, starting, answering and ending are all refused, even for bookings made while it was open. Invoices for interviews already paid can still be downloaded and emailed.
- **Each candidate sees only their own.** Every booking, interview, report and invoice is looked up with the signed-in account, so someone else's link shows nothing.
- **The allowance is counted under a lock.** Two bookings made at the same moment can't both take the last included interview. The price comes from Interview settings on the server; the browser can't send a price, a discount or "covered by my plan".
- **A paid booking is charged once.** Razorpay's confirmation and the webhook can both arrive. The first one books the interview, issues the invoice and sends the payment email; later ones change nothing. A payment for the wrong amount or another order is refused.
- **A report is saved only in the report's format.** If the AI's reply has a score outside 1 to 10, a missing part or no JSON, it's tried again, and after three failures the interview waits for the upkeep job to retry rather than getting a broken report.
- **The module key stays on the server.** Interview settings shows only its last four characters.

`scripts/security/mock-interviews-checks.mts` tests all of this. Run it before deploying Mock interviews changes (see the deploy runbook).
