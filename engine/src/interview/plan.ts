import {
	type Check,
	check,
	type FailedCheck,
	failedChecks,
	type Model,
	type Tokens,
} from "@xhire/common";
import { z } from "zod";

/**
 * The screening interview's plan: what Sonnet writes before the call, from the job, the
 * candidate's sources and what the analysis found, and what our voice agent runs the call by.
 *
 * The schema follows ARQ (@xhire/common, arq.ts): its fields are asked in the order a careful
 * interviewer would prepare, and each field's description is the question. The model restates
 * the job and the candidate first, then lists the evidence (roles, projects, claims to check),
 * then writes one section per required key, the order to hold them in, and last checks its own
 * rules. `review` reads those checks back and measures what the model cannot be trusted to:
 * the minutes and the order.
 */

/** The version of the plan's schema and prompt, saved with each plan. */
export const PLAN_VERSION = 1;

/** The model that writes the plan. */
export const PLAN_MODEL: Model = "claude-sonnet-5-5";

/**
 * Where an interview's plan is kept in the bucket, for the agent to read during the call:
 *   planKey("0b6f…", "7c1e…") → interviews/0b6f…/7c1e…/plan.json
 */
export function planKey(applicationId: string, interviewId: string): string {
	return `interviews/${applicationId}/${interviewId}/plan.json`;
}

/** The interview's length, in minutes, as the cost model plans it (web/src/cost/call.ts). */
export const INTERVIEW_MINUTES = 15;

/** Minutes kept for greeting the candidate and closing the call, out of INTERVIEW_MINUTES. */
const GREETING_AND_CLOSING_MINUTES = 2;

/**
 * The minutes the `must` sections may take together: the interview less the greeting and the
 * closing, 15 − 2 = 13.
 */
export const MUST_MINUTES = INTERVIEW_MINUTES - GREETING_AND_CLOSING_MINUTES;

/** The most minutes one section may take, so no section eats the call: 5 of 13. */
export const MAX_SECTION_MINUTES = 5;

/** Whether the agent always holds a section, or only while time is left. */
const PRIORITIES = ["must", "if-time"] as const;

/** One section of the interview: a question grounded in this candidate, and how to dig. */
const SectionSchema = z.strictObject({
	groundedIn: z
		.string()
		.describe(
			"What in this candidate's sources the section builds on: a role, a project, a claim. Write 'nothing specific' when the section asks what it would ask anyone. Write this first.",
		),
	question: z
		.string()
		.describe(
			"The opening question, as the interviewer will say it: one plain, spoken English sentence, open-ended, naming the role or project it builds on.",
		),
	followUps: z
		.array(z.string())
		.describe(
			"Two or three follow-up questions that dig into the answer: how exactly, why that way, what they would change, what the result was.",
		),
	listenFor: z
		.array(z.string())
		.describe(
			"What a strong answer shows, and what a weak one does, for judging the call later. Never said aloud.",
		),
	minutes: z
		.number()
		.int()
		.describe(`Whole minutes to spend on the section, from 1 to ${MAX_SECTION_MINUTES}.`),
	priority: z
		.enum(PRIORITIES)
		.describe(
			`must: always held. if-time: held only while time is left. The must sections together take at most ${MUST_MINUTES} minutes.`,
		),
});

export type PlanSection = z.infer<typeof SectionSchema>;

/** A section, described by what it is for: the description guides the model. */
function section(purpose: string) {
	return SectionSchema.describe(purpose);
}

/**
 * The sections, in the order the interview usually holds them; each is a required key, so the
 * model writes them all. The last three are the behavioural questions Mathew Lodge (ex-VP of
 * Anaconda) asks, as he asks them.
 */
const SectionsSchema = z.strictObject({
	"resume-walkthrough": section(
		"Resume walkthrough: their past roles, the responsibilities they held and what they achieved, walked through from the latest. Always must, and always first.",
	),
	"technical-skills": section(
		"Technical skills: the tools and technologies they used, on a specific project of theirs, and a challenge they overcame there. Build it on the job's skills and the projects listed above.",
	),
	"ai-in-daily-work": section(
		"How they use AI in their everyday work: which tools, for what, and where they stop trusting it.",
	),
	feedback: section("Culture fit: how they handle feedback, given and received."),
	"working-environment": section(
		"Culture fit: the working environment they thrive in, against the job's (team, pace, remote or on-site, autonomy).",
	),
	"unexpected-challenge": section(
		"Unexpected technical challenges: 'Describe a time when a seemingly straightforward task revealed unexpected technical complexities. What made the situation difficult, and how did you resolve it?' Ask it as written, or tie it to one of their projects when one fits.",
	),
	"architectural-decision": section(
		"Long-term architectural decisions: 'Share an example of an architectural decision you made, such as choosing a data structure, designing a module, or optimizing performance, that had a long-term impact. What trade-offs did you consider, and would you change anything in retrospect?' Ask it as written, or tie it to one of their projects when one fits.",
	),
	"reusable-abstraction": section(
		"From a specific use case to a reusable abstraction: 'Describe a time you transformed a specific use case into a reusable abstraction, library, or internal tool. What motivated this decision, and how did you ensure the result remained simple and effective?' Ask it as written, or tie it to one of their projects when one fits.",
	),
});

/** The interview's sections, by the keys the plan writes them under. */
export const INTERVIEW_SECTIONS = SectionsSchema.keyof().options;

export type InterviewSection = (typeof INTERVIEW_SECTIONS)[number];

/** The section the interview always opens with. */
const FIRST_SECTION: InterviewSection = "resume-walkthrough";

/** What makes a claim worth checking: the analysis's flags, and what reading finds. */
const CONCERNS = ["conflict", "gap", "job-hopping", "experience-mismatch", "unsupported"] as const;

export const PlanSchema = z.strictObject({
	jobInMyOwnWords: z
		.string()
		.describe(
			"What this job needs day to day, and at what level, in two or three sentences of your own.",
		),
	candidateInMyOwnWords: z
		.string()
		.describe(
			"Who the candidate is, from the sources only: their path, their strongest experience, and what the job needs that the sources do not show. Two or three sentences.",
		),
	roles: z
		.array(
			z.strictObject({
				title: z.string(),
				company: z.string(),
				period: z.string().describe("As the source gives it, such as 'Apr 2021 to Jan 2023'."),
				responsibilities: z.string().describe("What they say they were responsible for."),
				achievements: z
					.string()
					.describe("What they say they achieved, in their words; 'none stated' when none."),
				source: z.enum(["cv", "linkedin", "both"]),
				worthAsking: z
					.boolean()
					.describe("Whether the walkthrough should dwell on it, for this job."),
			}),
		)
		.describe("Their roles, the latest first, as the CV and LinkedIn tell them."),
	projects: z
		.array(
			z.strictObject({
				name: z.string(),
				source: z.enum(["cv", "linkedin", "github"]),
				whatTheyBuilt: z.string(),
				angle: z
					.string()
					.describe(
						"The technical question it opens for this job: a design choice, a trade-off, a scale or reliability problem.",
					),
			}),
		)
		.describe("One or two projects to ask about, the most relevant to the job first."),
	claimsToCheck: z
		.array(
			z.strictObject({
				claim: z.string().describe("What the candidate claims, in one sentence."),
				evidence: z
					.string()
					.describe(
						"What in the sources or the analysis bears on it, quoting the sources where you can.",
					),
				concern: z
					.enum(CONCERNS)
					.describe(
						"conflict: the sources disagree (CV against LinkedIn). gap, job-hopping, experience-mismatch: as the analysis found. unsupported: nothing in the sources backs it.",
					),
				section: z.enum(INTERVIEW_SECTIONS).describe("The section to raise it in."),
				question: z
					.string()
					.describe(
						"How to raise it as a curious interviewer would, never as an accusation, and never naming the analysis.",
					),
			}),
		)
		.describe(
			"What the call should clear up: where the sources disagree, and what the analysis found. Empty when there is nothing.",
		),
	sections: SectionsSchema,
	order: z
		.array(z.enum(INTERVIEW_SECTIONS))
		.describe(
			"Every section once, in the order to hold them: the walkthrough first, the must sections before the if-time ones, and the three behavioural ones (unexpected-challenge, architectural-decision, reusable-abstraction) by how much each would tell about this candidate for this job.",
		),
	checks: z.strictObject({
		open: check("Is every question and follow-up open-ended, not answerable with a yes or a no?"),
		discreet: check(
			"Does no question reveal the analysis: no mention of flags, scores, checks or a system that read their profile?",
		),
		grounded: check(
			"Does every section that can build on this candidate's sources name a role, a project or a claim of theirs, rather than ask what it would ask anyone?",
		),
		fair: check(
			"Is every claim to check one the sources really raise, put as curiosity rather than accusation?",
		),
		lawful: check(
			"Does no question touch on age, family, marriage, religion, health, nationality or anything else unrelated to the work?",
		),
		timed: check(
			`Do the must sections fit in ${MUST_MINUTES} minutes together, with each section within 1 to ${MAX_SECTION_MINUTES} minutes?`,
		),
	}),
});

export type Plan = z.infer<typeof PlanSchema>;

/**
 * Sonnet's answer, read: the plan, the rules it breaks (`review`; none for a plan to keep), and
 * the tokens it took.
 */
export type PlanAnswer = { plan: Plan; failed: FailedCheck[]; tokens: Tokens };

/** A plan as it is kept in the bucket, under planKey: the plan, and how it was made. */
export const StoredPlanSchema = z.strictObject({
	version: z.number().int().positive(),
	model: z.string(),
	/** The key of the text the model read: prompts/<application id>/interviews/<id>/plan.txt. */
	prompt: z.string(),
	/** When it was written, in ms since the epoch: the workflow's clock. */
	createdAt: z.number().int(),
	plan: PlanSchema,
});

export type StoredPlan = z.infer<typeof StoredPlanSchema>;

/**
 * Every rule the plan breaks: those the model said it breaks (its checks), then those our code
 * measures. None means the plan is kept.
 *
 *   a plan whose must sections take 4 + 4 + 3 + 3 = 14 minutes
 *   → [{ key: "must-minutes", rationale: "The must sections take 14 minutes, more than 13." }]
 */
export function review(plan: Plan): FailedCheck[] {
	return [...failedChecks(plan.checks), ...failedChecks(measured(plan))];
}

/** The rules our code measures, as checks, so they read as the model's do. */
function measured(plan: Plan): Record<string, Check> {
	const sections = INTERVIEW_SECTIONS.map((key) => ({ key, ...plan.sections[key] }));
	const mustMinutes = sections
		.filter(({ priority }) => priority === "must")
		.reduce((sum, { minutes }) => sum + minutes, 0);
	const outOfRange = sections.filter(({ minutes }) => minutes < 1 || minutes > MAX_SECTION_MINUTES);
	const [first] = plan.order;
	const ordered = new Set(plan.order);
	return {
		"must-minutes": {
			rationale: `The must sections take ${mustMinutes} minutes, of at most ${MUST_MINUTES}.`,
			isSatisfied: mustMinutes <= MUST_MINUTES,
		},
		"section-minutes": {
			rationale: `Outside 1 to ${MAX_SECTION_MINUTES} minutes: ${names(outOfRange)}.`,
			isSatisfied: outOfRange.length === 0,
		},
		"walkthrough-first": {
			rationale: `The order opens with ${first ?? "nothing"}; the walkthrough must open it, as a must.`,
			isSatisfied: first === FIRST_SECTION && plan.sections[FIRST_SECTION].priority === "must",
		},
		"every-section-once": {
			rationale: `The order lists ${plan.order.length} sections, ${ordered.size} different, of ${INTERVIEW_SECTIONS.length}.`,
			isSatisfied:
				plan.order.length === INTERVIEW_SECTIONS.length &&
				ordered.size === INTERVIEW_SECTIONS.length,
		},
	};
}

/** The sections' keys, for a rationale: "feedback, ai-in-daily-work", or "none". */
function names(sections: readonly { key: InterviewSection }[]): string {
	if (sections.length === 0) return "none";
	return sections.map(({ key }) => key).join(", ");
}
