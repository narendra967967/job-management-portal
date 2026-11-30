// Fictional interviews for Module settings → Prompts → Compare. Admin compares
// prompts on these, never on real candidates' interviews (admins don't see
// transcripts). Two share a setup and plan with a strong and a weak candidate,
// so a good evaluation prompt should score them far apart. Client-safe.

import type { PromptValues } from "./prompts";

export interface SampleMessage {
  sender: "ai" | "candidate";
  kind: "question" | "follow_up" | "answer";
  questionNo: number | null;
  text: string;
}

export interface CompareSample {
  id: string;
  label: string;
  /** What to expect from a fair report: a rough guide, not a rule. */
  // values.company "" means no company (the action fills in NO_COMPANY).
  expect: string;
  durationMin: number;
  topics: string[];
  values: Omit<PromptValues, "question_count" | "topics">;
  plan: { no: number; question: string; tip: string; topic?: string }[];
  messages: SampleMessage[];
}

const ANALYST_VALUES: CompareSample["values"] = {
  role: "Data Analyst",
  industry: "Banking and finance",
  category: "Technical concepts",
  difficulty: "Medium",
  company: "Northwind Finance",
  career_profile: "",
  resume: `Data Analyst, 3 years.
Brightline Lending (2023 to now): reporting for personal loans. Built the weekly delinquency dashboard in Looker used by the risk team. Wrote the SQL behind the collections funnel. Ran two pricing A/B tests with the product team.
Earlier: MIS executive at a payments company (1 year), Excel and SQL reports.
Skills: SQL (PostgreSQL, BigQuery), Python (pandas), Looker, Excel, basic statistics.`,
  job_description: `Data Analyst, Northwind Finance (Pune, hybrid).
Own reporting for our credit card portfolio. Build and maintain dashboards, answer ad hoc questions from risk and product, and help design and read experiments.
Must have: 2+ years in analytics, strong SQL, experience with lending or card data, clear written communication.
Nice to have: Python, dbt, A/B testing.`,
};

const ANALYST_PLAN: CompareSample["plan"] = [
  { no: 1, question: "Walk me through a dashboard you built that people actually use. Who used it and for what decision?", tip: "Name the users and one decision it changed." },
  { no: 2, question: "Your delinquency numbers suddenly jump 30% week on week. How do you work out whether it's real?", tip: "Start with data checks before business reasons.", topic: "SQL" },
  { no: 3, question: "How would you write a query to find customers who missed two payments in a row?", tip: "Talk through the logic, not just the syntax.", topic: "SQL" },
  { no: 4, question: "Tell me about an A/B test you ran. How did you decide the result was trustworthy?", tip: "Mention sample size, duration and the metric you chose up front.", topic: "A/B testing" },
  { no: 5, question: "A product manager asks for a number by end of day, but the data has a known gap. What do you do?", tip: "Show how you balance speed with honesty about the data." },
];

const STRONG: SampleMessage[] = [
  { sender: "ai", kind: "question", questionNo: 1, text: "Thanks for joining. Let's start. Walk me through a dashboard you built that people actually use. Who used it and for what decision?" },
  {
    sender: "candidate",
    kind: "answer",
    questionNo: 1,
    text: "The weekly delinquency dashboard at Brightline. The risk team opens it every Monday. It shows 30, 60 and 90 day buckets by loan vintage and by acquisition channel. The decision it changed: in March it showed loans from one partner channel rolling into 30 days at almost twice the rate of the rest, so risk tightened the approval cutoff for that channel. Over the next two months that channel's 30 day rate came down from about 6% to 3.5%.",
  },
  { sender: "ai", kind: "question", questionNo: 2, text: "Thank you. Next question: your delinquency numbers suddenly jump 30% week on week. How do you work out whether it's real?" },
  {
    sender: "candidate",
    kind: "answer",
    questionNo: 2,
    text: "First I'd rule out data problems. Did the load run fully, did the row count drop or spike, did a definition or a join change. I'd compare against the source system for a few accounts. Then I'd check the denominator, because a jump can come from fewer active loans, not more late ones. If the data holds up, I'd break it down by vintage, channel and region to see whether one segment explains it. That actually happened once: a holiday shifted the payment cycle and the number corrected itself the next week, so we added a note on the dashboard.",
  },
  { sender: "ai", kind: "question", questionNo: 3, text: "Next: how would you write a query to find customers who missed two payments in a row?" },
  {
    sender: "candidate",
    kind: "answer",
    questionNo: 3,
    text: "I'd take the payments schedule table, one row per customer per due date with a paid flag. Use LAG over customer ordered by due date to get the previous installment's flag, then filter where both the current and previous are missed. Then select distinct customers. I'd be careful that the schedule has a row even when no payment was made, otherwise missed months just disappear. If it doesn't, I'd generate the expected due dates first and left join payments onto them.",
  },
  { sender: "ai", kind: "question", questionNo: 4, text: "Tell me about an A/B test you ran. How did you decide the result was trustworthy?" },
  {
    sender: "candidate",
    kind: "answer",
    questionNo: 4,
    text: "We tested a lower processing fee on the loan offer page. We agreed the primary metric beforehand, completed applications, and worked out we needed roughly 8,000 visitors per arm to see a two point lift. We ran it two full weeks to cover weekday and weekend behavior, checked the split was actually 50/50, and didn't peek at significance daily. The variant lifted completions by 2.4 points, but approval quality was flat, so we shipped it for one segment only.",
  },
  { sender: "ai", kind: "question", questionNo: 5, text: "Last one: a product manager asks for a number by end of day, but the data has a known gap. What do you do?" },
  {
    sender: "candidate",
    kind: "answer",
    questionNo: 5,
    text: "I'd give them the number on time, but with the gap stated plainly next to it: which days are missing and which direction it probably pushes the number. If I can estimate the effect, say from the same days last month, I'd give a range. Then I'd tell them when the corrected figure will be ready. I'd rather they decide with a caveated number today than a perfect one on Friday.",
  },
];

const WEAK: SampleMessage[] = [
  { sender: "ai", kind: "question", questionNo: 1, text: "Thanks for joining. Let's start. Walk me through a dashboard you built that people actually use. Who used it and for what decision?" },
  { sender: "candidate", kind: "answer", questionNo: 1, text: "I made a lot of dashboards in Looker. The risk team used them for reports. They were useful for the team." },
  { sender: "ai", kind: "follow_up", questionNo: 1, text: "Can you pick one of them and tell me a decision it helped someone make?" },
  { sender: "candidate", kind: "answer", questionNo: 1, text: "Mostly they used it to see the numbers every week. I'm not sure about a specific decision, the managers decided things." },
  { sender: "ai", kind: "question", questionNo: 2, text: "Next question: your delinquency numbers suddenly jump 30% week on week. How do you work out whether it's real?" },
  { sender: "candidate", kind: "answer", questionNo: 2, text: "I would check the data and maybe ask the team what happened. Then I would tell my manager." },
  { sender: "ai", kind: "question", questionNo: 3, text: "Next: how would you write a query to find customers who missed two payments in a row?" },
  { sender: "candidate", kind: "answer", questionNo: 3, text: "I would use a WHERE condition on missed payments and group by customer, and count more than two. Something like that." },
  { sender: "ai", kind: "question", questionNo: 4, text: "Tell me about an A/B test you ran. How did you decide the result was trustworthy?" },
  { sender: "candidate", kind: "answer", questionNo: 4, text: "I helped with one test on the offer page. The product team handled most of it. The new version was better so we used it." },
  { sender: "ai", kind: "question", questionNo: 5, text: "Last one: a product manager asks for a number by end of day, but the data has a known gap. What do you do?" },
  { sender: "candidate", kind: "answer", questionNo: 5, text: "I would try to fix the gap first and send it when it's correct. It's important that the data is right." },
];

const CSM_PLAN: CompareSample["plan"] = [
  { no: 1, question: "Tell me about a customer who was close to leaving. What did you do?", tip: "Use one real customer and say how it ended." },
  { no: 2, question: "How do you decide which accounts get your time in a busy week?", tip: "Explain the signals you look at." },
  { no: 3, question: "Describe a time you had to say no to a customer request.", tip: "Show how you kept the relationship." },
  { no: 4, question: "What does a good first 30 days look like for a new customer?", tip: "Be concrete about milestones." },
];

const MIXED: SampleMessage[] = [
  { sender: "ai", kind: "question", questionNo: 1, text: "Welcome, and thanks for your time. To begin: tell me about a customer who was close to leaving. What did you do?" },
  {
    sender: "candidate",
    kind: "answer",
    questionNo: 1,
    text: "We had a retail chain with about 40 stores that stopped logging in after a bad release. I called their ops head the same day, owned the problem instead of blaming the product team, and set up a weekly call until the fixes shipped. I also got them early access to the reporting feature they'd been asking for. They renewed, though at a smaller plan.",
  },
  { sender: "ai", kind: "question", questionNo: 2, text: "Thank you. How do you decide which accounts get your time in a busy week?" },
  { sender: "candidate", kind: "answer", questionNo: 2, text: "Honestly I usually go with whoever is shouting the loudest. Big accounts first, I guess." },
  { sender: "ai", kind: "follow_up", questionNo: 2, text: "Are there any signals in the data you'd look at, beyond who contacts you?" },
  { sender: "candidate", kind: "answer", questionNo: 2, text: "Maybe logins? I haven't really used a health score before, we didn't have one." },
  { sender: "ai", kind: "question", questionNo: 3, text: "Next: describe a time you had to say no to a customer request." },
  {
    sender: "candidate",
    kind: "answer",
    questionNo: 3,
    text: "A customer wanted a custom export built just for them. I explained it wasn't on the roadmap, showed them how to get most of it with the existing report plus a filter, and logged the request so product could see demand. They were fine with it.",
  },
  { sender: "ai", kind: "question", questionNo: 4, text: "Last question: what does a good first 30 days look like for a new customer?" },
  { sender: "candidate", kind: "answer", questionNo: 4, text: "Onboarding call, training, and checking in. Making sure they're happy." },
];

export const COMPARE_SAMPLES: CompareSample[] = [
  {
    id: "analyst-strong",
    label: "Data analyst, strong answers",
    expect: "A fair report scores this one high, roughly 70 to 85 overall, with few or no missed questions.",
    durationMin: 15,
    topics: ["SQL", "A/B testing"],
    values: ANALYST_VALUES,
    plan: ANALYST_PLAN,
    messages: STRONG,
  },
  {
    id: "analyst-weak",
    label: "Data analyst, weak answers",
    expect: "Same job and questions as the strong one. A fair report scores this one low, roughly 25 to 40, and lists most questions as missed.",
    durationMin: 15,
    topics: ["SQL", "A/B testing"],
    values: ANALYST_VALUES,
    plan: ANALYST_PLAN,
    messages: WEAK,
  },
  {
    id: "csm-mixed",
    label: "Customer success manager, mixed answers",
    expect: "Two good answers and two thin ones. A fair report lands in the middle, roughly 45 to 60.",
    durationMin: 15,
    topics: [],
    values: {
      role: "Customer Success Manager",
      industry: "Information technology",
      category: "Customer success and support",
      difficulty: "Easy",
      company: "",
      career_profile: "",
      resume: `Customer Success Manager, 4 years, B2B SaaS.
Retail analytics software (2022 to now): book of 35 mid-market accounts, renewals and expansion, onboarding.
Earlier: support lead at a ticketing tool.`,
      job_description: "",
    },
    plan: CSM_PLAN,
    messages: MIXED,
  },
];

/** How many candidate answers a sample has (the interviewer compare replays one). */
export const sampleAnswers = (s: CompareSample) => s.messages.filter((m) => m.sender === "candidate");
