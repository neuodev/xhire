import {
	type CallBrief,
	CallPlanSchema,
	type CallSection,
	type Check,
	check,
	type FailedCheck,
	failedChecks,
	type Model,
	QUESTION_PRIORITIES,
	SCREENING_MINUTES,
	type Tokens,
} from "@xhire/common";
import type { NewInterviewSection } from "@xhire/db/schemas";
import { z } from "zod";

import { FIXED_MUST_MINUTES, FIXED_SECTIONS, FIXED_TOPICS_TEXT } from "@/interview/fixed";

/**
 * The screening interview's plan: what Sonnet writes before the call, from the job, the
 * candidate's sources and what the analysis found. Sonnet plans the sections that depend on the
 * candidate (the walkthrough, technical skills, AI at work); our own fixed sections follow
 * (fixed.ts: culture fit, past situations), and together they are the call (`callPlan`), which
 * our voice agent holds.
 *
 * The schema follows ARQ (@xhire/common, arq.ts): its fields are asked in the order a careful
 * interviewer would prepare, and each field's description is the question. The model restates
 * the job and the candidate first, then lists the evidence (roles, projects, claims to check),
 * then writes each section's questions, one required key per section, and last checks its own
 * rules. `review` reads those checks back and measures what the model cannot be trusted to: the
 * minutes, and how the walkthrough opens. What the schema itself can enforce, it does: every
 * section is a required key, and holds at least one question (`section`).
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

/** Minutes kept for greeting the candidate and closing the call, out of SCREENING_MINUTES. */
const GREETING_AND_CLOSING_MINUTES = 2;

/**
 * The minutes the call's `must` questions may take together: the interview (SCREENING_MINUTES,
 * as the cost model plans it in web/src/cost/call.ts) less the greeting and the closing,
 * 15 − 2 = 13.
 */
export const MUST_MINUTES = SCREENING_MINUTES - GREETING_AND_CLOSING_MINUTES;

/**
 * The minutes Sonnet's must questions may take: what our fixed sections' leave of the call's,
 * 13 − 7 = 6.
 */
export const PLAN_MUST_MINUTES = MUST_MINUTES - FIXED_MUST_MINUTES;

/** The most minutes one question may take, so no question eats the call: 5 of 13. */
export const MAX_QUESTION_MINUTES = 5;

/** One question: grounded in this candidate, and how to dig into its answer. */
const QuestionSchema = z.strictObject({
	groundedIn: z
		.string()
		.describe(
			"What in this candidate's sources the question builds on: a role, a project, a claim. Write 'nothing specific' when it asks what it would ask anyone. Write this first.",
		),
	question: z
		.string()
		.describe(
			"The question, as the interviewer will say it: one plain, spoken English sentence, open-ended, naming the role or project it builds on.",
		),
	followUps: z
		.array(z.string())
		.min(1)
		.describe(
			"Two or three follow-up questions that dig into the answer: how exactly, why that way, what they would change, what the result was.",
		),
	listenFor: z
		.array(z.string())
		.min(1)
		.describe(
			"What a strong answer shows, and what a weak one does, for judging the call later. Never said aloud.",
		),
	minutes: z
		.number()
		.int()
		.describe(`Whole minutes to spend on it, from 1 to ${MAX_QUESTION_MINUTES}.`),
	priority: z
		.enum(QUESTION_PRIORITIES)
		.describe(
			`must: always asked. if-time: asked only while time is left. Your must questions together take at most ${PLAN_MUST_MINUTES} minutes.`,
		),
});

export type PlanQuestion = z.infer<typeof QuestionSchema>;

/**
 * A section, described by what it is for and which questions it holds: the model reads it.
 *
 * At least one question, enforced as Sonnet writes, not checked after: structured outputs keep a
 * `minItems` of 1 as a constraint on decoding (Anthropic's SDK keeps 0 and 1, and moves any other
 * count into the description), so an empty section cannot be generated. So too a question's
 * follow-ups and what to listen for.
 */
function section(purpose: string) {
	return z.strictObject({ questions: z.array(QuestionSchema).min(1) }).describe(purpose);
}

/**
 * The sections Sonnet plans for this candidate, each a required key, so it writes them all, in
 * the order the call holds them; our own fixed sections follow (fixed.ts).
 */
const SectionsSchema = z.strictObject({
	"resume-walkthrough": section(
		"Resume walkthrough: their past roles, the responsibilities they held and what they achieved. One question per role worth asking about (roles above), the latest first; the first is must.",
	),
	"technical-skills": section(
		"Technical skills: the tools and technologies they used, on a specific project of theirs, and a challenge they overcame there. One or two questions, each on a project or a skill the job needs.",
	),
	"ai-in-daily-work": section(
		"AI in their everyday work: which tools, for what, and where they stop trusting it. One question.",
	),
});

/** The sections Sonnet plans, in the order the call holds them. */
export const PLANNED_SECTIONS = SectionsSchema.keyof().options;

export type PlannedSection = (typeof PLANNED_SECTIONS)[number];

/** The section the interview always opens with. */
const FIRST_SECTION: PlannedSection = "resume-walkthrough";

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
					.describe("Whether the walkthrough should ask about it, for this job."),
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
				section: z.enum(PLANNED_SECTIONS).describe("The section to raise it in."),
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
	checks: z.strictObject({
		open: check("Is every question and follow-up open-ended, not answerable with a yes or a no?"),
		discreet: check(
			"Does no question reveal the analysis: no mention of flags, scores, checks or a system that read their profile?",
		),
		grounded: check(
			"Does every question that can build on this candidate's sources name a role, a project or a claim of theirs, rather than ask what it would ask anyone?",
		),
		fair: check(
			"Is every claim to check one the sources really raise, put as curiosity rather than accusation?",
		),
		lawful: check(
			"Does no question touch on age, family, marriage, religion, health, nationality or anything else unrelated to the work?",
		),
		leavesOurs: check(
			`Does no question or follow-up ask about what our own sections ask after yours: ${FIXED_TOPICS_TEXT}? Name any that comes close.`,
		),
		timed: check(
			`Do your must questions fit in ${PLAN_MUST_MINUTES} minutes together, with each question within 1 to ${MAX_QUESTION_MINUTES} minutes?`,
		),
	}),
});

export type Plan = z.infer<typeof PlanSchema>;

/**
 * What Sonnet is asked again with, when its plan broke a rule: that plan, and the rules it broke
 * with the reason for each (`review`). Null on the first attempt.
 *
 *   { plan: <the last plan>, failed: [{ key: "grounded", rationale: "The AI question is generic." }] }
 */
export type Feedback = { plan: Plan; failed: FailedCheck[] } | null;

/**
 * How Sonnet resolved one rule its last plan broke, written before the new plan (ARQ): what was
 * wrong, then how the new version fixes it.
 */
export type Fix = { whatWasWrong: string; howThisVersionFixesIt: string };

/**
 * The schema of a plan written again: one required fix per rule the last plan broke, first, so
 * Sonnet reasons about each before it rewrites, then the plan as PlanSchema asks it. Each fix is
 * a fresh object, its rule and reason as its description (see @xhire/common's `check` for why).
 *
 *   revisionSchema([{ key: "grounded", rationale: "The AI question is generic." }])
 *   → { fixes: { grounded: { whatWasWrong, howThisVersionFixesIt } }, jobInMyOwnWords, … }
 */
export function revisionSchema(failed: readonly FailedCheck[]) {
	const fixes = Object.fromEntries(
		failed.map(({ key, rationale }) => [
			key,
			z
				.strictObject({
					whatWasWrong: z
						.string()
						.describe("In your own words, what the last plan did that broke the rule."),
					howThisVersionFixesIt: z
						.string()
						.describe("What you change in this version so that it holds, naming the question."),
				})
				.describe(`The rule "${key}", which the last plan broke: ${rationale}`),
		]),
	);
	return z.strictObject({
		fixes: z
			.strictObject(fixes)
			.describe("Before writing the plan again: for each rule the last plan broke, the fix."),
		...PlanSchema.shape,
	});
}

/**
 * Sonnet's answer, read: the plan, the rules it breaks (`review`; none for a plan to keep), how it
 * fixed the last plan's (empty on the first attempt), and the tokens it took.
 */
export type PlanAnswer = {
	plan: Plan;
	failed: FailedCheck[];
	fixes: Record<string, Fix>;
	tokens: Tokens;
};

/**
 * How many times Sonnet is asked for the plan before the candidate is not invited: once, then
 * once more with feedback (`afterAttempt`).
 */
export const MAX_PLAN_ATTEMPTS = 2;

/** What follows an attempt at the plan: keep its plan, ask again with this feedback, or give up. */
export type NextStep =
	| { kind: "keep"; plan: Plan }
	| { kind: "ask-again"; feedback: Feedback }
	| { kind: "give-up" };

/**
 * What follows attempt number `attempt`, asked with `feedback`, which `answer`ed (null when its
 * batch ended unanswered):
 *
 *   attempt 1, a plan breaking no rule              → keep it
 *   attempt 1, a plan breaking "grounded"           → ask again, with that plan and that rule
 *   attempt 1, unanswered                           → ask again, with the same feedback (none)
 *   attempt 2, asked with feedback, unanswered      → give up: no attempt left
 *   attempt 2, a plan breaking a rule again         → give up
 *   attempt 2, a plan breaking no rule              → keep it
 */
export function afterAttempt({
	attempt,
	feedback,
	answer,
}: {
	attempt: number;
	feedback: Feedback;
	answer: PlanAnswer | null;
}): NextStep {
	if (answer !== null && answer.failed.length === 0) return { kind: "keep", plan: answer.plan };
	if (attempt >= MAX_PLAN_ATTEMPTS) return { kind: "give-up" };
	if (answer === null) return { kind: "ask-again", feedback };
	return { kind: "ask-again", feedback: { plan: answer.plan, failed: answer.failed } };
}

/**
 * A plan as it is kept in the bucket, under planKey, for the agent to hold the call by: the
 * call's brief (`callBrief`) and sections (`callPlan`: Sonnet's, then ours), Sonnet's whole
 * answer, and how it was made. Web reads it as @xhire/common's CallPlanSchema, which leaves
 * Sonnet's answer unread.
 */
export const StoredPlanSchema = CallPlanSchema.extend({ plan: PlanSchema });

export type StoredPlan = z.infer<typeof StoredPlanSchema>;

/**
 * Every rule the plan breaks: those the model said it breaks (its checks), then those our code
 * measures. None means the plan is kept.
 *
 *   a plan whose must questions take 3 + 2 + 2 = 7 minutes
 *   → [{ key: "must-minutes", rationale: "Your must questions take 7 minutes, of at most 6." }]
 */
export function review(plan: Plan): FailedCheck[] {
	return [...failedChecks(plan.checks), ...failedChecks(measured(plan))];
}

/** The rules our code measures, as checks, so they read as the model's do. */
function measured(plan: Plan): Record<string, Check> {
	const sections = PLANNED_SECTIONS.map((name) => ({ name, ...plan.sections[name] }));
	const questions = sections.flatMap(({ questions }) => questions);
	const mustMinutes = questions
		.filter(({ priority }) => priority === "must")
		.reduce((sum, { minutes }) => sum + minutes, 0);
	const outOfRange = questions.filter(
		({ minutes }) => minutes < 1 || minutes > MAX_QUESTION_MINUTES,
	);
	const opening = plan.sections[FIRST_SECTION].questions.at(0);
	return {
		"must-minutes": {
			rationale: `Your must questions take ${mustMinutes} minutes, of at most ${PLAN_MUST_MINUTES}.`,
			isSatisfied: mustMinutes <= PLAN_MUST_MINUTES,
		},
		"question-minutes": {
			rationale: `${outOfRange.length} questions are outside 1 to ${MAX_QUESTION_MINUTES} minutes.`,
			isSatisfied: outOfRange.length === 0,
		},
		"walkthrough-opens": {
			rationale: "The interview opens with the walkthrough's first question, which must be must.",
			isSatisfied: opening?.priority === "must",
		},
	};
}

/**
 * What the agent knows before the call, in Sonnet's words: the job, and the candidate. The
 * evidence behind them (roles, projects, claims to check) is already in the questions.
 */
export function callBrief(plan: Plan): CallBrief {
	return { job: plan.jobInMyOwnWords, candidate: plan.candidateInMyOwnWords };
}

/**
 * The call's sections, in order: Sonnet's, as PLANNED_SECTIONS orders them, then our own
 * (fixed.ts). What the agent holds the call by, and D1 follows (`callSections`).
 *
 *   → [resume-walkthrough, technical-skills, ai-in-daily-work, culture-fit, past-situations]
 */
export function callPlan(plan: Plan): CallSection[] {
	const planned = PLANNED_SECTIONS.map((name) => ({
		name,
		questions: plan.sections[name].questions.map(
			({ question, followUps, listenFor, minutes, priority }) => ({
				question,
				followUps,
				listenFor,
				minutes,
				priority,
			}),
		),
	}));
	return [...planned, ...FIXED_SECTIONS];
}

/**
 * The call's sections and questions as D1 keeps them (interview_sections, interview_questions):
 * each section at its position, each question at its position in its section. `id` names each
 * row, with the workflow's uuid4, so a retried write writes the same rows.
 *
 *   [{ name: "culture-fit", questions: [feedback, environment] }]
 *   → [{ id, name: "culture-fit", position: 0,
 *        questions: [{ id, position: 0, … }, { id, position: 1, … }] }]
 */
export function callSections(
	sections: readonly CallSection[],
	id: () => string,
): NewInterviewSection[] {
	return sections.map(({ name, questions }, position) => ({
		id: id(),
		name,
		position,
		questions: questions.map(({ question, priority, minutes }, questionPosition) => ({
			id: id(),
			position: questionPosition,
			question,
			priority,
			minutes,
		})),
	}));
}
