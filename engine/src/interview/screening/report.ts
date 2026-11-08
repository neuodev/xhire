import { type Document, fraction, md, points } from "@xhire/common";
import type { InterviewQuestion } from "@xhire/db/schemas";

import type { Answers } from "@/clients/clef";
import { listAsked } from "@/interview/screening/questions";
import type { ScreeningEvidence } from "@/interview/screening/state";
import { scoreScreening } from "@/scoring/screening";

/**
 * A screening interview's evaluation as a document for a person to read what Clef made of it
 * (scripts/screening.ts): the score and what it came from, then each question asked, Clef's answer beside
 * what the interviewer heard.
 *
 *   # Screening interview
 *   **Score:** 72.5
 *   ## What the score came from
 *   ### experience
 *   **Weight:** 15
 *   ## Each question, beside what the interviewer heard
 *   ### Question 1
 *   **Asked:** Why Kafka?
 */

/** Probabilities are shown as whole percents. */
const PERCENT = 100;

/**
 * The options of an answer, the likeliest first:
 *
 *   { mixed: 0.12, own: 0.88 } → `own` 88%, `mixed` 12%
 *   not asked                  → (not asked)
 */
function describeAnswer(answer: Record<string, number> | undefined): string {
	if (answer === undefined) return "(not asked)";
	return Object.entries(answer)
		.sort(([, a], [, b]) => b - a)
		.map(([option, likelihood]) => `\`${option}\` ${Math.round(likelihood * PERCENT)}%`)
		.join(", ");
}

/** A question asked: what was asked, what Clef answered, then what the interviewer heard. */
function renderQuestion({
	question,
	n,
	answers,
}: {
	/** The question. */
	question: InterviewQuestion;
	/** Its number among those asked, from 1, as Clef's question-{n} is. */
	n: number;
	/** What Clef answered. */
	answers: Answers;
}) {
	const heard = question.heard ?? [];
	return md.section(
		`Question ${n}`,
		md.field("Asked", question.question),
		md.field("Clef", describeAnswer(answers[`question-${n}`])),
		md.field("Interviewer", question.recap ?? "(no recap)"),
		md.list(heard.map((point) => `${point.shown ? "shown" : "not shown"}: ${point.point}`)),
	);
}

/** The evaluation of this interview, from what Clef answered about it. */
export function buildReport(answers: Answers, evidence: ScreeningEvidence): Document {
	const score = scoreScreening(answers);
	return md.document(
		"Screening interview",
		md.field("Score", score.score === null ? "none" : points.fromUnits(score.score).toFixed(1)),
		md.field("Confidence", fraction.fromUnits(score.confidence).toFixed(2)),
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
			...listAsked(evidence.sections).map((question, index) =>
				renderQuestion({ question, n: index + 1, answers }),
			),
		),
	);
}
