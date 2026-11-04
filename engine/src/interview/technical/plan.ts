import {
	ASSESSMENT_REVIEW_MINUTES,
	type Check,
	check,
	type FailedCheck,
	failedChecks,
	MAX_HIGHLIGHT_LINES,
	QUESTION_PRIORITIES,
	splitLines,
} from "@xhire/common";
import type { NewInterviewSection } from "@xhire/db/schemas";
import { z } from "zod";

import type { FileText } from "@/github/repository";
import type * as Attempts from "@/interview/attempts";
import { type CallIds, MAX_QUESTION_MINUTES } from "@/interview/shared";

/**
 * The assessment review's plan: what Sonnet writes before the technical interview, from the job,
 * the assessment's instructions and the repository alone, never Clef's evaluation, so that cannot
 * bias it. Every submission is built with AI, so the plan never asks who wrote the code: it tests
 * whether the candidate understands it, and stands behind the decisions in it.
 *
 * The schema follows ARQ (@xhire/common, arq.ts): the model restates what was asked and what was
 * built, lists the decisions and weak spots the code shows, shares the must minutes out, writes
 * each section's questions to fit, then checks its own rules. `findBrokenRules` reads those checks back and
 * measures what the model cannot be trusted to: the minutes, and that each question's lines are
 * there and say what the model copied from them.
 */

/** Minutes kept for greeting the candidate and explaining the editor. */
const GREETING_MINUTES = 2;

/** Minutes kept for handing over to the interview's second half. */
const HANDOVER_MINUTES = 1;

/**
 * The minutes the plan's `must` questions may take together: the review's, less the greeting and
 * the handover, 30 − 2 − 1 = 27.
 */
export const MUST_MINUTES = ASSESSMENT_REVIEW_MINUTES - GREETING_MINUTES - HANDOVER_MINUTES;

/**
 * The most lines a question may show, so they fit the editor's pane without scrolling: 30 × 20 px
 * = 600 px, on a laptop's screen.
 */
export const MAX_ANCHOR_LINES = MAX_HIGHLIGHT_LINES;

/**
 * One question: grounded in this repository, the lines it shows and what they really do, then what
 * the interviewer says and listens for.
 */
const QuestionSchema = z.strictObject({
	groundedIn: z
		.string()
		.describe(
			"What in this repository the question builds on: a file, a decision, a weakness. Write this first.",
		),
	anchor: z
		.string()
		.nullable()
		.describe(
			`The lines the editor highlights for this question, only those it is about, as path:from-to with the numbers the repository's text gives them, such as src/limiter.ts:42-67, at most ${MAX_ANCHOR_LINES} lines. Null when it shows none.`,
		),
	firstLine: z
		.string()
		.nullable()
		.describe(
			"The anchor's first line, copied from the repository without its number. Null without an anchor.",
		),
	truth: z
		.string()
		.nullable()
		.describe(
			"What the answer is judged against, read from the code, in a sentence or two: what these lines really do on the question's input, what is missing, or for a change, where it belongs and what breaks. Never said aloud. Null only for the walkthrough and ownership.",
		),
	question: z
		.string()
		.describe(
			"The question, as the interviewer will say it: one plain, spoken English sentence, open-ended. It may ask about a specific input, and never reads code aloud.",
		),
	followUps: z
		.array(z.string())
		.min(1)
		.describe(
			"Two or three follow-ups that dig into the answer: why this, what came closest, what it costs, what breaks.",
		),
	listenFor: z
		.array(z.string())
		.min(1)
		.describe(
			"What a strong answer shows, and what a weak one does, for judging the call later. Never said aloud. Saying an AI wrote it is neither strong nor weak: explaining why it was kept is strong, being unable to is weak.",
		),
	minutes: z
		.number()
		.int()
		.describe(`Whole minutes to spend on it, from 1 to ${MAX_QUESTION_MINUTES}.`),
	priority: z
		.enum(QUESTION_PRIORITIES)
		.describe(
			"must: always asked. if-time: asked only while time is left. A section's must questions together take the minutes you gave it in mustMinutes.",
		),
});

/** See QuestionSchema. */
export type PlanQuestion = z.infer<typeof QuestionSchema>;

/**
 * A section, described by what it is for and which questions it holds: the model reads it. At least
 * one question, enforced as Sonnet writes (interview/screening/plan.ts, `section`).
 */
function describeSection(purpose: string) {
	return z.strictObject({ questions: z.array(QuestionSchema).min(1) }).describe(purpose);
}

/**
 * The sections, each a required key, so it writes them all, in the order the call holds them.
 * Understanding is measured by the walkthrough and code reading, responsibility by weak spots and
 * ownership, and both by decisions and change.
 */
const SectionsSchema = z.strictObject({
	"assessment-walkthrough": describeSection(
		"Walkthrough: what they built and one request's path through it, in their own words, with them driving the editor. One question, with no anchor.",
	),
	"code-reading": describeSection(
		"Code reading: the task's core logic, highlighted. Ask what it does, and what happens on a specific input you pick, which is new to them: an empty list, a boundary, two calls at once. Two or three questions, each with an anchor.",
	),
	decisions: describeSection(
		"Decisions: a decision the code shows, highlighted. Ask why this, what came closest and what it costs. Two or three questions, each with an anchor.",
	),
	"weak-spots": describeSection(
		"Weak spots: the most serious weaknesses you listed: a requirement of the instructions not met, no error path, a README claim the code does not back, dead code. Ask what goes wrong here, as a curious colleague. One or two questions, each with an anchor, unless what is weak is that something is not there at all.",
	),
	change: describeSection(
		"Change: a new requirement, grounded in this code and new to them. Ask where they would start and what breaks, and have them find the place in the editor themselves: with no anchor, as highlighting the place would give the answer away. One or two questions.",
	),
	ownership: describeSection(
		"Ownership: what they reviewed closely, where they overruled their tools, and what they trust least in it. One question, built on this repository.",
	),
});

/** The sections that always show code: each of their questions has an anchor. */
const CODE_SECTIONS = ["code-reading", "decisions"] as const;

/**
 * The sections that never show code, as the candidate drives the editor: highlighting the place a
 * change belongs would give its answer away.
 */
const DRIVEN_SECTIONS = ["assessment-walkthrough", "change"] as const;

/**
 * How the must minutes are shared between the sections, before any question (ARQ), as text, as in
 * the screening plan (interview/screening/plan.ts, MustMinutesSchema): integers per section grow the grammar
 * Claude compiles past what it accepts.
 */
const MustMinutesSchema = z
	.string()
	.describe(
		`Before writing any question: how many minutes each section's must questions will take, together at most ${MUST_MINUTES}, such as "assessment-walkthrough 3, code-reading 6, decisions 7, weak-spots 4, change 4, ownership 3". Then write each section's must questions to fit its share, and mark the others if-time.`,
	);

/** The sections Sonnet plans, in the order the call holds them. */
export const PLANNED_SECTIONS = SectionsSchema.keyof().options;

/** One of the sections Sonnet plans. */
export type PlannedSection = (typeof PLANNED_SECTIONS)[number];

/**
 * The plan, whose fields Sonnet fills in this order: what was asked and built, the decisions and weak
 * spots the code shows, the must minutes, the sections, then its own checks.
 */
export const PlanSchema = z.strictObject({
	assessmentInMyOwnWords: z
		.string()
		.describe("What the assessment asked them to build, in two or three sentences of your own."),
	submissionInMyOwnWords: z
		.string()
		.describe(
			"What this repository actually does, and its main path through the code, in two or three sentences of your own, from the code rather than its README.",
		),
	decisions: z
		.array(
			z.strictObject({
				decision: z.string().describe("A technical decision the code shows, in one sentence."),
				alternative: z.string().describe("The alternative that came closest."),
				cost: z.string().describe("What the decision costs, or what it risks."),
				where: z.string().describe("Where the code shows it, as path:from-to."),
			}),
		)
		.describe("The decisions worth asking about, the most consequential for this job first."),
	weakSpots: z
		.array(
			z.strictObject({
				weakness: z.string().describe("What is weak or missing, in one sentence."),
				evidence: z
					.string()
					.describe("What in the code or the instructions shows it, quoting where you can."),
				where: z
					.string()
					.describe(
						"Where the code shows it, as path:from-to, or 'not there' for what is missing.",
					),
			}),
		)
		.describe(
			"First go through the instructions, requirement by requirement, tests and docs included, and list each one missing or not met. Then what would hurt in production.",
		),
	mustMinutes: MustMinutesSchema,
	sections: SectionsSchema,
	checks: z.strictObject({
		open: check("Is every question and follow-up open-ended, not answerable with a yes or a no?"),
		discreet: check(
			"Does no question or follow-up reveal a truth, or lead the candidate to the answer?",
		),
		blameless: check(
			"Does nothing ask or assume who wrote the code, or whether AI wrote it? Asking why they kept it is fine.",
		),
		core: check("Do the anchors point at the task's own logic, rather than boilerplate or config?"),
		lawful: check(
			"Does no question touch on age, family, marriage, religion, health, nationality or anything else unrelated to the work?",
		),
	}),
});

/** See PlanSchema. */
export type Plan = z.infer<typeof PlanSchema>;

/** The version of the plan's schema and prompt, saved with each plan. */
export const PLAN_VERSION = 1;

/** What Sonnet is asked again with, when this plan broke a rule (interview/attempts.ts). */
export type Feedback = Attempts.Feedback<Plan>;

/** Sonnet's answer, read: this plan, the rules it breaks, and the tokens it took. */
export type PlanAnswer = Attempts.PlanAnswer<Plan>;

/** A plan as it is kept in the bucket: Sonnet's whole answer, and how it was made. */
export type StoredPlan = {
	/** PLAN_VERSION as it was written. */
	version: number;
	/** The model that wrote it. */
	model: string;
	/** The key of the text the model read: prompts/<application id>/interviews/<id>/plan.txt. */
	prompt: string;
	/** When it was written, in ms since the epoch: the workflow's clock. */
	createdAt: number;
	/** Sonnet's whole answer. */
	plan: Plan;
};

/** A file's lines a question shows, from 1, both ends included. */
export type Anchor = {
	/** The file, from the repository's root. */
	path: string;
	/** Its first line. */
	from: number;
	/** Its last line. */
	to: number;
};

/**
 * The lines an anchor names; null when it is not path:from-to. The path is whatever comes before the
 * last colon, as a path may hold one:
 *   "src/limiter.ts:42-67" → { path: "src/limiter.ts", from: 42, to: 67 }
 *   "src/limiter.ts:42"    → null
 */
export function parseAnchor(anchor: string): Anchor | null {
	const match = /^(.+):(\d+)-(\d+)$/u.exec(anchor);
	const path = match?.at(1);
	const from = match?.at(2);
	const to = match?.at(3);
	if (path === undefined || from === undefined || to === undefined) return null;
	return { path, from: Number(from), to: Number(to) };
}

/**
 * What is wrong with the lines a question names, against what Sonnet read; null when they are there
 * and say what it copied, spaces around them aside, which catches a miscounted line:
 *
 *   a path it did not read              → "src/gone.ts is not in the repository"
 *   lines 42-67 of a 50-line file       → "src/limiter.ts has 50 lines, so 42-67 is not there"
 *   firstLine "refill() {", line 42 "}" → "Line 42 of src/limiter.ts is "}", not "refill() {""
 *   an anchor with no truth             → "src/limiter.ts:42-67 needs its firstLine and truth"
 */
function findAnchorProblem({
	question,
	files,
}: {
	/** The question whose lines to check. */
	question: PlanQuestion;
	/** What Sonnet read. */
	files: readonly FileText[];
}): string | null {
	/** The anchor itself: none needs no check, and one must read as lines, with what backs it. */
	if (question.anchor === null) return null;
	const anchor = parseAnchor(question.anchor);
	if (anchor === null) return `${question.anchor} is not path:from-to`;
	if (question.firstLine === null || question.truth === null)
		return `${question.anchor} needs its firstLine and truth`;

	/** The file, and whether it holds those lines. */
	const file = files.find(({ path }) => path === anchor.path);
	if (file === undefined) return `${anchor.path} is not in the repository`;
	const lines = splitLines(file.text);
	const outside = anchor.from < 1 || anchor.to < anchor.from || anchor.to > lines.length;
	if (outside)
		return `${anchor.path} has ${lines.length} lines, so ${anchor.from}-${anchor.to} is not there`;

	/** The line it names, which `outside` says is there, from 1 where `at` counts from 0. */
	const line = lines.at(anchor.from - 1);
	if (line?.trim() !== question.firstLine.trim())
		return `Line ${anchor.from} of ${anchor.path} is "${line}", not "${question.firstLine}"`;
	return null;
}

/**
 * The call's sections and questions as D1 keeps them (interview_sections, interview_questions), in
 * the order the call holds them, each anchor read into the lines the editor highlights. `ids` names
 * each row, so a retried write writes the same rows.
 *
 *   a question anchored at src/limiter.ts:42-67
 *   → { id, position: 0, code: { path: "src/limiter.ts", from: 42, to: 67 }, truth: "…", … }
 */
export function buildCallSections(plan: Plan, ids: CallIds): NewInterviewSection[] {
	return PLANNED_SECTIONS.map((name, position) => ({
		id: ids.section(),
		name,
		position,
		questions: plan.sections[name].questions.map((question, questionPosition) => ({
			id: ids.question(),
			position: questionPosition,
			question: question.question,
			priority: question.priority,
			minutes: question.minutes,
			followUps: question.followUps,
			listenFor: question.listenFor,
			code: readQuestionCode(question),
			truth: question.truth,
		})),
	}));
}

/** The lines a question shows; null for none, or an anchor `findBrokenRules` would have refused. */
function readQuestionCode(question: PlanQuestion): Anchor | null {
	if (question.anchor === null) return null;
	return parseAnchor(question.anchor);
}

/** How many lines an anchor shows, both ends included: 42-67 → 67 − 42 + 1 = 26; 0 for no anchor. */
function countAnchorLines(anchor: string | null): number {
	if (anchor === null) return 0;
	const parsed = parseAnchor(anchor);
	if (parsed === null) return 0;
	return parsed.to - parsed.from + 1;
}

/**
 * Every rule the plan breaks: those the model said it breaks (its checks), then those our code
 * measures. None means the plan is kept.
 *
 *   a plan whose must questions take 15 + 15 = 30 minutes
 *   → [{ key: "must-minutes", rationale: "Your must questions take 30 minutes, of at most 27." }]
 */
export function findBrokenRules(plan: Plan, files: readonly FileText[]): FailedCheck[] {
	return [...failedChecks(plan.checks), ...failedChecks(measureRules(plan, files))];
}

/** The rules our code measures, as checks, so they read as the model's do. */
function measureRules(plan: Plan, files: readonly FileText[]): Record<string, Check> {
	/** Every question of the plan, in order. */
	const questions = PLANNED_SECTIONS.flatMap((name) => plan.sections[name].questions);

	/** What the must questions take: 3 + 6 + 7 + 4 + 4 + 3 = 27. */
	const mustMinutes = questions
		.filter(({ priority }) => priority === "must")
		.reduce((sum, { minutes }) => sum + minutes, 0);

	/** The questions outside 1 to 5 minutes. */
	const outOfRange = questions.filter(
		({ minutes }) => minutes < 1 || minutes > MAX_QUESTION_MINUTES,
	);

	/** What is wrong with each question's lines. */
	const problems = questions.flatMap((question) => {
		const problem = findAnchorProblem({ question, files });
		if (problem === null) return [];
		return [problem];
	});

	/** The anchors showing more lines than the editor's pane holds. */
	const tooLong = questions.flatMap(({ anchor }) => {
		if (anchor === null || countAnchorLines(anchor) <= MAX_ANCHOR_LINES) return [];
		return [anchor];
	});

	/** The sections that must show code, and hold a question that shows none. */
	const unanchored = CODE_SECTIONS.filter((name) =>
		plan.sections[name].questions.some(({ anchor }) => anchor === null),
	);

	/** The sections the candidate drives, and hold a question that shows code. */
	const shown = DRIVEN_SECTIONS.filter((name) =>
		plan.sections[name].questions.some(({ anchor }) => anchor !== null),
	);

	/** A change's answer is judged against where it belongs, though no lines show it. */
	const untrue = plan.sections.change.questions.some(({ truth }) => truth === null);

	return {
		"must-minutes": {
			rationale: `Your must questions take ${mustMinutes} minutes, of at most ${MUST_MINUTES}.`,
			isSatisfied: mustMinutes <= MUST_MINUTES,
		},
		"question-minutes": {
			rationale: `${outOfRange.length} questions are outside 1 to ${MAX_QUESTION_MINUTES} minutes.`,
			isSatisfied: outOfRange.length === 0,
		},
		anchors: {
			rationale: `Copy each anchor from the repository's numbered text: ${problems.join("; ")}.`,
			isSatisfied: problems.length === 0,
		},
		"anchor-lines": {
			rationale: `These show more than ${MAX_ANCHOR_LINES} lines: ${tooLong.join(", ")}.`,
			isSatisfied: tooLong.length === 0,
		},
		"code-sections": {
			rationale: `Every question of these sections needs an anchor: ${unanchored.join(", ")}.`,
			isSatisfied: unanchored.length === 0,
		},
		"driven-sections": {
			rationale: `The candidate finds the place in these sections, so no question shows code: ${shown.join(", ")}.`,
			isSatisfied: shown.length === 0,
		},
		"change-truth": {
			rationale: "Every change needs its truth: where it belongs and what breaks.",
			isSatisfied: !untrue,
		},
	};
}
