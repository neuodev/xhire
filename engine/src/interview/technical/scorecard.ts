import { type Block, type Document, fraction, md, points } from "@xhire/common";
import type { InterviewQuestion, InterviewSolution } from "@xhire/db/schemas";

import type { Answers } from "@/clients/clef";
import { listWeighed, type TechnicalEvidence } from "@/interview/technical/state";
import { scoreTechnical } from "@/scoring/technical";

/**
 * A technical interview's evaluation as a document for a person to read what Clef made of it
 * (scripts/technical.ts): the score and what it came from, then each review question weighed against its
 * truth, Clef's answer beside what the interviewer heard, then each solution beside what the interviewer
 * judged of it. Clef never read the interviewer's verdicts, so the two are a check on each other.
 *
 *   # Technical interview
 *   **Score:** 74.0
 *   ## What the score came from
 *   ### understanding
 *   **Weight:** 20
 *   ## Each question, beside what the interviewer heard
 *   ### Question 1
 *   **Asked:** What happens to the tokens after an hour with no requests?
 *   ## Each solution, beside what the interviewer judged
 *   ### naive, in python
 *   **Interviewer:** O(n^2) time, O(1) space, working
 */

/** Probabilities are shown as whole percents. */
const PERCENT = 100;

/**
 * The options of an answer, the likeliest first:
 *
 *   { partly: 0.12, matches: 0.88 } → `matches` 88%, `partly` 12%
 *   not asked                       → (not asked)
 */
function describeAnswer(answer: Record<string, number> | undefined): string {
	if (answer === undefined) return "(not asked)";
	return Object.entries(answer)
		.sort(([, a], [, b]) => b - a)
		.map(([option, likelihood]) => `\`${option}\` ${Math.round(likelihood * PERCENT)}%`)
		.join(", ");
}

/**
 * What the interviewer made of the answer as it finished the question:
 *
 *   recap "Saw no cap." → "Saw no cap.";  still in progress → "(no recap)"
 */
function describeRecap(question: InterviewQuestion): string {
	if (question.recap === null) return "(no recap)";
	return question.recap;
}

/**
 * Each point a strong answer shows, and whether the interviewer heard it; none before the question ended:
 *
 *   [{ point: "Sees no cap.", shown: true }] → ["shown: Sees no cap."]
 */
function describeHeard(question: InterviewQuestion): string[] {
	if (question.heard === null) return [];
	return question.heard.map((point) => `${point.shown ? "shown" : "not shown"}: ${point.point}`);
}

/** A question weighed: what was asked, its truth, what Clef answered, then what the interviewer heard. */
function renderQuestion({
	question,
	n,
	answers,
}: {
	/** The question. */
	question: InterviewQuestion;
	/** Its number among those weighed, from 1, as Clef's question-{n} is. */
	n: number;
	/** What Clef answered. */
	answers: Answers;
}): Block {
	return md.section(
		`Question ${n}`,
		md.field("Asked", question.question),
		md.when(question.truth, (truth) => md.field("Truth", truth)),
		md.field("Clef", describeAnswer(answers[`question-${n}`])),
		md.field("Interviewer", describeRecap(question)),
		md.list(describeHeard(question)),
	);
}

/**
 * What the interviewer judged of a solution, each part it gave:
 *
 *   O(n) time, O(n) space, incomplete, notes "Missed duplicates."
 *   → "O(n) time, O(n) space, incomplete. Missed duplicates."
 *   nothing given → "(nothing judged)"
 */
function describeJudged(solution: InterviewSolution): string {
	const parts = [
		solution.time === null ? null : `${solution.time} time`,
		solution.space === null ? null : `${solution.space} space`,
		solution.status,
	].filter((part) => part !== null);
	const judged = [parts.join(", "), solution.notes].filter((part) => part !== null && part !== "");
	if (judged.length === 0) return "(nothing judged)";
	return judged.join(". ");
}

/** A solution: what the interviewer judged of it, then its code. */
function renderSolution(solution: InterviewSolution): Block {
	return md.section(
		`${solution.approach}, in ${solution.language}`,
		md.field("Interviewer", describeJudged(solution)),
		md.code(solution.code),
	);
}

/** The evaluation of this interview, from what Clef answered about both halves. */
export function buildScorecard(answers: Answers, evidence: TechnicalEvidence): Document {
	const score = scoreTechnical(answers);
	return md.document(
		"Technical interview",
		md.field("Score", score.score === null ? "none" : points.fromUnits(score.score).toFixed(1)),
		md.field("Confidence", fraction.fromUnits(score.confidence).toFixed(2)),
		md.field("Independence", describeAnswer(answers.independence)),
		md.section(
			"What the score came from",
			...score.parts.map((part) =>
				md.section(
					part.id,
					md.field("Weight", String(points.fromUnits(part.weight).toNumber())),
					md.field("Value", fraction.fromUnits(part.value).toFixed(2)),
					md.field("Clef", describeAnswer(answers[part.id])),
				),
			),
		),
		md.section(
			"Each question, beside what the interviewer heard",
			...listWeighed(evidence.sections).map((question, index) =>
				renderQuestion({ question, n: index + 1, answers }),
			),
		),
		md.section(
			"Each solution, beside what the interviewer judged",
			...evidence.solutions.map(renderSolution),
		),
	);
}
