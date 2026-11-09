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
 * then shares the must minutes out between the sections, writes each section's questions to fit,
 * one required key per section, and last checks its own rules. `review` reads those checks back
 * and measures what the model cannot be trusted to: the minutes, and how the walkthrough opens.
 * What the schema itself can enforce, it does: every section is a required key, and holds at
 * least one question (`section`).
 */
import {
	type Check,
	check,
	type FailedCheck,
	failedChecks,
	QUESTION_PRIORITIES,
	SCREENING_MINUTES,
} from "@xhire/common";
import type { NewInterviewSection } from "@xhire/db/schemas";
import { z } from "zod";

import {
	type CallSection,
	CallSectionSchema,
	FIXED_MUST_MINUTES,
	FIXED_SECTIONS,
	FIXED_TOPICS_TEXT,
} from "@/interview/screening/fixed";
import { type CallIds, MAX_QUESTION_MINUTES } from "@/interview/shared";
import type * as Attempts from "@/shared/attempts";

/**
 * The version of the plan's schema and prompt, saved with each plan. 2: the must minutes are
 * shared out before the questions (mustMinutes), and the minutes are only measured, no longer
 * a check of the model's.
 */
export const PLAN_VERSION = 2;

/** Minutes kept for greeting the candidate and closing the call, out of SCREENING_MINUTES. */
const GREETING_AND_CLOSING_MINUTES = 2;

/**
 * The minutes the call's `must` questions may take together: the interview (SCREENING_MINUTES,
 * as the cost model plans it in web/src/cost/call.ts, and the agent keeps to it) less the
 * greeting and the closing, 15 − 2 = 13.
 */
export const MUST_MINUTES = SCREENING_MINUTES - GREETING_AND_CLOSING_MINUTES;

/**
 * The minutes Sonnet's must questions may take: what our fixed sections' leave of the call's,
 * 13 − 7 = 6.
 */
export const PLAN_MUST_MINUTES = MUST_MINUTES - FIXED_MUST_MINUTES;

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
			`must: always asked. if-time: asked only while time is left. A section's must questions together take the minutes you gave it in mustMinutes.`,
		),
});

/** See QuestionSchema. */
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

/**
 * How the must minutes are shared between the sections, written before any question (ARQ), so
 * the questions are written to fit the budget rather than checked against it afterwards. A plan
 * that only checked at the end saw its must questions take 3 + 2 + 4 + 2 = 11 of 6 minutes, and
 * could no longer change them.
 *
 * Text rather than a number per section: the plan's schema sits at the size of grammar Claude
 * compiles, and three integer fields took it past (HTTP 400, "The compiled grammar is too large")
 * where one string did not. What counts is measured from the questions (`review`).
 */
const MustMinutesSchema = z
	.string()
	.describe(
		`Before writing any question: how many minutes each section's must questions will take, together at most ${PLAN_MUST_MINUTES}, such as "resume-walkthrough 3, technical-skills 2, ai-in-daily-work 1". Then write each section's must questions to fit its share, and mark the others if-time.`,
	);

/** The sections Sonnet plans, in the order the call holds them. */
export const PLANNED_SECTIONS = SectionsSchema.keyof().options;

/** One of the sections Sonnet plans. */
export type PlannedSection = (typeof PLANNED_SECTIONS)[number];

/** The section the interview always opens with. */
const FIRST_SECTION: PlannedSection = "resume-walkthrough";

/** What makes a claim worth checking: the analysis's flags, and what reading finds. */
const CONCERNS = ["conflict", "gap", "job-hopping", "experience-mismatch", "unsupported"] as const;

/**
 * The plan, whose fields Sonnet fills in this order: the job and the candidate in its own words, the
 * evidence, the must minutes, the sections, then its own checks.
 */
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
				/** The role's title. */
				title: z.string(),
				/** Where they held it. */
				company: z.string(),
				period: z.string().describe("As the source gives it, such as 'Apr 2021 to Jan 2023'."),
				responsibilities: z.string().describe("What they say they were responsible for."),
				achievements: z
					.string()
					.describe("What they say they achieved, in their words; 'none stated' when none."),
				/** Which source tells of it. */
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
				/** The project's name. */
				name: z.string(),
				/** Which source tells of it. */
				source: z.enum(["cv", "linkedin", "github"]),
				/** What they built there. */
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
	mustMinutes: MustMinutesSchema,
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
	}),
});

/** See PlanSchema. */
export type Plan = z.infer<typeof PlanSchema>;

/** What Sonnet is asked again with, when this plan broke a rule (`review`; shared/attempts.ts). */
export type Feedback = Attempts.Feedback<Plan>;

/** Sonnet's answer, read: this plan, the rules it breaks (`review`), and the tokens it took. */
export type PlanAnswer = Attempts.CheckedAnswer<Plan>;

/**
 * A plan as it is kept in the bucket (storage.applications.interviews.screening.plan, @xhire/common), for
 * the agent to hold the call by: the
 * call's sections (`callPlan`: Sonnet's, then ours), Sonnet's whole answer, and how it was made.
 */
export const StoredPlanSchema = z.strictObject({
	/** PLAN_VERSION as it was written. */
	version: z.number().int().positive(),
	/** The model that wrote it. */
	model: z.string(),
	/** The key of the text the model read: prompts/<application id>/interviews/<id>/plan.txt. */
	prompt: z.string(),
	/** When it was written, in ms since the epoch: the workflow's clock. */
	createdAt: z.number().int(),
	/** The call's sections: Sonnet's, then ours. */
	sections: z.array(CallSectionSchema),
	/** Sonnet's whole answer. */
	plan: PlanSchema,
});

/** See StoredPlanSchema. */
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
	/** Every question Sonnet planned, in order. */
	const sections = PLANNED_SECTIONS.map((name) => ({ name, ...plan.sections[name] }));
	const questions = sections.flatMap(({ questions }) => questions);

	/** What the must questions take: 3 + 2 + 1 = 6. */
	const mustMinutes = questions
		.filter(({ priority }) => priority === "must")
		.reduce((sum, { minutes }) => sum + minutes, 0);

	/** The questions outside 1 to 5 minutes. */
	const outOfRange = questions.filter(
		({ minutes }) => minutes < 1 || minutes > MAX_QUESTION_MINUTES,
	);

	/** The question the call opens with. */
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
 * The call's sections, in order: Sonnet's, as PLANNED_SECTIONS orders them, then our own
 * (fixed.ts). What the agent holds the call by, and D1 follows (`callSections`).
 *
 *   → [resume-walkthrough, technical-skills, ai-in-daily-work, culture-fit, past-situations]
 */
export function callPlan(plan: Plan): CallSection[] {
	/** Sonnet's sections, keeping only what the agent holds the call by. */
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
 * The call's sections and questions as D1 keeps them (interview_sections, interview_questions),
 * everything the agent holds the call by: each section at its position, each question at its
 * position in its section, with its follow-ups and what to listen for. `ids` names each row, so a
 * retried write writes the same rows.
 *
 *   [{ name: "culture-fit", questions: [feedback, environment] }]
 *   → [{ id, name: "culture-fit", position: 0,
 *        questions: [{ id, position: 0, … }, { id, position: 1, … }] }]
 */
export function callSections(
	sections: readonly CallSection[],
	ids: CallIds,
): NewInterviewSection[] {
	return sections.map(({ name, questions }, position) => ({
		id: ids.section(),
		name,
		position,
		questions: questions.map((question, questionPosition) => ({
			...question,
			id: ids.question(),
			position: questionPosition,
			code: null,
			truth: null,
		})),
	}));
}
