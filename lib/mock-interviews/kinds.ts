// What each choice on the booking form means for the questions (owner,
// December 12, 2026: questions follow the selections strictly). The kind of
// interview decides what type of question is asked, the topics its subject, the
// role, resume, job and industry make it specific, and the difficulty decides
// how hard it is. Fixed here rather than in the admin prompts, so editing a
// prompt can't loosen it. Plain text for the AI; docs/interview-prep/interviewer-plan.md.

export interface KindRules {
  /** The only things this round asks about. */
  asks: string;
  /** What belongs to another round. */
  never: string;
  /** How this round uses the resume and the job description. */
  uses: string;
  /** Question 1. */
  opens: string;
  /** What "technical knowledge" means in this round's report. */
  knowledge: string;
  /** Extra for the greeting. */
  greeting?: string;
  /** This round doesn't go through the job's requirements one by one (puzzles, the offer). */
  notByRequirement?: true;
}

const KINDS: Record<string, KindRules> = {
  "HR interview": {
    asks: "motivation for this role and company, fit with the team and its way of working, strengths and weaknesses, career choices and job changes, how they handle feedback, pressure and disagreement, what they want next, and practical things such as joining date",
    never: "how they ran, planned or would manage the work, project deep dives, technical or domain knowledge, case problems",
    uses: "From the resume take career moves, time in each job and what they're proud of as a person. From the job description take what it asks of a person: responsibility, pace, team, location. If the job needs something they haven't done, ask how they feel about taking it on, not how they'd do it.",
    opens: "Invite them to introduce themselves.",
    knowledge: "how well they know themselves, this role and the company's field",
  },
  "Recruiter screen": {
    asks: "a quick background check: current role and main duties, why they're looking, why this job, years with the main things the job requires, notice period, location and working pattern, and pay expectations",
    never: "long scenarios, deep project or technical questions, case problems",
    uses: "Check the job's basic requirements against the resume one by one, quickly: do they have it, and for how long. For a missing one, ask plainly whether they have it.",
    opens: "Ask for a one-minute summary of who they are and what they do now.",
    knowledge: "whether they meet the job's basic requirements and can explain what they do simply",
  },
  "Behavioral interview": {
    asks: 'real past situations only. Every question after the first asks for one true story: "Tell me about a time...", "Describe a situation where...", with what they did and how it ended',
    never: '"What would you do if...", opinions, how something works, knowledge questions',
    uses: "Pick the behaviors this job needs most (working under pressure, conflict, ownership, learning from failure, persuading others) and point to the job or project on the resume where it could have happened. For something the job needs and the resume doesn't show, ask for the closest real situation they've been in.",
    opens: "Ask them to introduce themselves briefly, with one moment at work that shaped them.",
    knowledge: "how well they understood their own situation, role and decisions in each story",
  },
  "Managerial interview": {
    asks: "what their future manager wants to know: how they plan and prioritize their work, take ownership, handle deadlines, work with and manage people, deal with conflict, delegate, give bad news and report progress",
    never: "project methods and tools, tracking schedules, risks or budgets, how a technology works, salary, general HR questions such as strengths and weaknesses",
    uses: "Take the duties in the job description and ask how they've handled the same in the jobs on their resume, and how they'd handle the ones they haven't had.",
    opens: "Ask them to describe their current responsibilities and who depends on their work.",
    knowledge: "how well they understand running the work and the people in this role",
  },
  "Technical concepts": {
    asks: "how things work in the field of this role: concepts, methods, tools, design choices and trade-offs, how they'd find the cause of a problem, and explaining it simply. For a manager of technical work, this means the technology their teams build with, at the depth their job needs",
    never: 'planning, budgets, reporting, team management, motivation, "tell me about a time" stories, writing code or drawing',
    uses: "Take the technologies, methods and tools named in the job description and the resume, and ask how they work, when to choose one, what goes wrong and why. For one the job needs and the resume doesn't show, ask what they understand about it.",
    opens: "Ask which technical area of their work they know best and have them explain it simply.",
    knowledge: "accuracy and depth of technical understanding for this role",
  },
  "Product management": {
    asks: "product work: understanding users, choosing what to build, prioritizing, roadmaps, metrics, launches, pricing, trade-offs with engineering and design, judging a product",
    never: "project scheduling, general HR questions, how a technology works inside",
    uses: "Question the product decisions behind the resume's achievements, and the product duties in the job description.",
    opens: "Ask them to introduce themselves through a product they've worked on.",
    knowledge: "product sense: users, priorities, metrics and trade-offs",
  },
  "Project management": {
    asks: "running projects: planning, estimation, scope, schedule, budget, risks, dependencies, delivery methods such as Agile, vendors, status reporting, and recovering a project in trouble",
    never: "product strategy, how a technology works inside, general HR questions",
    uses: "Question how the projects on the resume were planned and controlled, and the project duties in the job description.",
    opens: "Ask them to introduce themselves through the kind of projects they run.",
    knowledge: "project management methods and judgment",
  },
  Leadership: {
    asks: "leading people: setting direction, motivating a team, influencing without authority, developing people, dealing with poor performance, hard decisions that affect people, leading through change and failure, building trust and culture",
    never: "plans, schedules, budgets, metrics, tools, technology or delivery details, except as the background to leading people",
    uses: "Take the teams and changes on the resume and ask about the people side of them. From the job description take who they'd lead or influence and what would be hard about it.",
    opens: "Ask them to introduce themselves and describe themselves as a leader.",
    knowledge: "how well they understand leading people in this role",
  },
  "Stakeholder and client communication": {
    asks: "communicating with stakeholders and clients: setting expectations, saying no, giving bad news, handling an escalation or a difficult person, adapting a message to the listener, negotiating between sides. At least two questions ask what they'd actually say, in their own words",
    never: "planning methods, how a technology works, general HR questions",
    uses: "Take the stakeholders and clients on the resume and in the job description (executives, customers, vendors, other teams) and build the conversations around them.",
    opens: "Ask them to introduce themselves and who they deal with most at work.",
    knowledge: "how well they understand what each listener needs to hear",
  },
  "Sales and account management": {
    asks: "selling and growing accounts: finding customers, discovery, pitching, objections, negotiating, closing, targets and pipeline, keeping and growing accounts, losing a deal. At least two questions are short role plays in which they answer a customer",
    never: "general HR questions, project planning, how a technology works inside",
    uses: "Question the targets, deals and accounts on the resume, and selling what this company sells to the customers in the job description.",
    opens: "Ask them to introduce themselves through what they've sold and to whom.",
    knowledge: "sales method, and knowledge of the product and customers",
  },
  "Customer success and support": {
    asks: "helping and keeping customers: an upset customer, finding the real problem, onboarding, adoption, renewals, escalations, working with product and engineering for a customer, customer measures. At least two questions put them in front of a customer and ask what they'd say",
    never: "new-business selling, project planning, general HR questions",
    uses: "Take the customers and results on the resume, and the product and customers in the job description.",
    opens: "Ask them to introduce themselves and the customers they've looked after.",
    knowledge: "understanding of customers, the product and how to keep customers successful",
  },
  "Guesstimates and problem-solving": {
    asks: 'estimates of something nobody has counted ("Roughly how many card payments does this city make in a day?") and open problems solved aloud: breaking a problem down, assumptions, rough numbers, finding a root cause, choosing between options. Half estimates, half problems. Give the numbers they need or ask them to assume',
    never: "their own past projects, anything missing from their resume, how they'd plan or run a project, motivation, knowledge of tools or methods",
    uses: "Set every puzzle in the world of this industry and the kind of company in the job description: its customers, transactions, sites, staff. Don't mention the resume.",
    opens: "Ask for a short introduction and one problem they enjoyed working out.",
    knowledge: "sound assumptions, logic and arithmetic",
    notByRequirement: true,
  },
  "Salary and offer discussion": {
    asks: "pay and the offer: current and expected pay and how they arrived at it, what they'd bring that justifies it, fixed and variable pay, benefits, notice period and joining date, competing offers, reacting to an offer below what they asked, what else matters to them, and deciding. At least half the questions are the negotiation itself, with you as the company making or holding an offer",
    never: "how they did or would do the work, explaining a project's delays or results, technical or case questions, general HR questions",
    uses: "Use the resume's experience and achievements, and the job's requirements, as reasons for and against the number, never a project's delays or problems. If the job needs something they don't have, one question may use it politely as a reason for a lower offer and let them answer. Don't invent a salary range as the company's real one: say \"suppose we offered...\".",
    opens: "Say they've done well to reach this stage, and ask what matters most to them in an offer.",
    knowledge: "how well they know their own value, the market and the parts of an offer",
    greeting: "This is the talk about the offer, after the interviews.",
    notByRequirement: true,
  },
  "Final round": {
    asks: "what a senior leader decides on after the earlier rounds: why this company and why now, judgment in big decisions, how they'd spend their first months, how they'd fit and grow here, values, what they learned about the company so far, and the doubts still open about them",
    never: "an introduction or a walk through the resume, basic knowledge checks, the details of how they did a task, or how they'd handle a release, an integration or a technical problem: the earlier rounds covered those",
    uses: "Take the biggest doubt a leader would still have after comparing the resume with the job description (a missing requirement, a change of industry, a job change) and ask about it openly and kindly. Use the job's largest responsibilities for the questions about judgment and first months.",
    opens: "Don't ask for an introduction. Mention that they've met the team in the earlier rounds and ask what makes them want this job now.",
    knowledge: "understanding of the role's bigger picture and the company's field",
    greeting: "You're a senior leader at the company and this is the last round: congratulate them on getting this far.",
  },
  // Earlier kinds, for older bookings and admins who add them back. Discussion only (D12).
  "System design": {
    asks: "designing systems, discussed aloud: requirements, main parts, data, scale, failure, trade-offs",
    never: "motivation, project planning, writing code or drawing",
    uses: "Choose systems close to the ones in the job description and the resume.",
    opens: "Ask which system they've worked on they know best, and to describe its main parts.",
    knowledge: "system design understanding",
  },
  Coding: {
    asks: "how they'd solve programming problems, discussed aloud: approach, data structures, complexity, edge cases, testing",
    never: "motivation, project planning, asking them to write or read out code",
    uses: "Choose problems close to the languages and work in the job description and the resume.",
    opens: "Ask which language they know best and what they've built with it.",
    knowledge: "programming and algorithm understanding",
  },
};
KINDS["Technical interview"] = KINDS["Technical concepts"];

/** The kinds with rules of their own. */
export const RULED_KINDS = Object.keys(KINDS);

/** The rules for a kind. One an admin added goes by what its name means. */
export function kindRules(kind: string): KindRules {
  return (
    KINDS[kind] ?? {
      asks: `only what a real interviewer asks in a round called "${kind}"`,
      never: "questions that belong to another kind of round",
      uses: "Take what the job description requires and the resume shows or doesn't show, but only the parts this round would ask about.",
      opens: "Ask for a short introduction that suits this round.",
      knowledge: `the knowledge a "${kind}" round looks for in this role`,
    }
  );
}

const LEVELS: Record<string, string> = {
  Easy: "every question is simple and direct: one clear thing, about the basics or something they've done themselves, answerable without preparation, in under 25 words. No dilemmas, no problems with several things going wrong.",
  Medium: "moderate: a realistic situation, choice or example with one complication, where they have to give reasons. Not basic, and no pile-up of problems.",
  Hard: "moderate to hard: about a third are moderate and the rest are hard. Hard means it takes real thought: goals that conflict, information that's missing, a decision with a cost either way, or a result they have to defend. Hard never means long, so keep to one clear question, and a friendly tone.",
};
export const levelRules = (difficulty: string) => LEVELS[difficulty] ?? LEVELS.Medium;

/**
 * Which of the candidate's topics each question is about: index 0 is question 1.
 * With topics chosen, every question after the opening belongs to one, in turn,
 * so a slower interview has still touched each. More topics than questions: some
 * questions take two.
 */
export function topicSlots(count: number, topics: string[]): string[][] {
  const slots: string[][] = Array.from({ length: count }, () => []);
  if (!topics.length) return slots;
  const first = count > 1 ? 1 : 0;
  const room = count - first;
  for (let n = 0; n < Math.max(room, topics.length); n++) {
    const topic = topics[n % topics.length];
    const slot = slots[first + (n % room)];
    if (!slot.includes(topic)) slot.push(topic);
  }
  return slots;
}

/** The candidate's choices as rules, shared by the plan, the check on it and every turn. */
export function choiceRules(v: { role: string; industry: string; category: string; difficulty: string }): string {
  const k = kindRules(v.category);
  return [
    `KIND OF INTERVIEW: ${v.category}. This decides what type of question is asked, above everything else.`,
    `  Ask about: ${k.asks}.`,
    `  Never ask about: ${k.never}. Those belong to other rounds.`,
    `  Resume and job description: ${k.uses}`,
    `ROLE: ${v.role}. Every question fits this role and its seniority.`,
    `INDUSTRY: ${v.industry}. Situations and examples happen in this industry and turn on what really matters there: its customers, rules, risks and ways of working. Saying the industry's name isn't enough. Don't state laws or figures you're not sure of.`,
    `DIFFICULTY: ${v.difficulty}: ${levelRules(v.difficulty)}`,
  ].join("\n");
}
