import {
	type Fraction,
	type FractionQ,
	fraction,
	type Points,
	type PointsQ,
	points,
	Q,
	weightedAverage,
	weightedSum,
} from "@xhire/common";

import type { Answers } from "@/clients/clef";

/**
 * The arithmetic every stage's score shares, with no request to a model: Clef answered each question
 * with a probability per option, and this works out what they come to. Pure, so the same answers always
 * give the same score. Every result is a whole number (@xhire/common, measures.ts); the decimals in the
 * tables of worths and in Clef's probabilities become whole numbers as they are read.
 *
 * Each option is worth 0 to 1, and a question is worth what its answer makes likely:
 *   relevance { same-role: 0.8, adjacent: 0.2 } → 0.8 × 1 + 0.2 × 0.7 = 0.94
 *
 * An option that says nothing about the candidate ("too few roles to tell") is worth SAYS_NOTHING,
 * neither for them nor against them:
 *   growth { too-few-roles: 0.5, strong: 0.5 } → 0.5 × 0.5 + 0.5 × 1 = 0.75
 *
 * A question with no answer lowers the confidence, not the score, as what we could not read is unknown,
 * not bad. Questions with weights 30 (value 1), 10 (value 0.5) and 10 (unanswered):
 *   score       100 × (30 × 1 + 10 × 0.5) / (30 + 10) = 87.5
 *   confidence  (30 + 10) / (30 + 10 + 10) = 0.8
 */

/** What an option that says nothing about the candidate is worth, halfway from 0 to 1. */
export const SAYS_NOTHING = 0.5;

/** What each option of a question is worth, from 0 to 1. */
export type WorthByOption<Options> = { [Option in keyof Options]: number };

/** A question that counts, how much it weighs, and what its options are worth. */
export type Question = { id: string; weight: number; worthByOption: Record<string, number> };

/** What a question came to: `value` from 0 to 1. */
type Part = { id: string; weight: Points; value: Fraction };

/**
 * What a rubric came to. `score` runs from 0 to 100 points, and is null when no question was answered;
 * `confidence` from 0 to 1 is how much of the rubric was.
 */
export type RubricScore = { score: Points | null; confidence: Fraction; parts: Part[] };

/** The most a value can be, and a score: a whole. */
const ALL_OF_IT = fraction(1);

/** Full marks. */
const FULL_MARKS = points(100);

/**
 * What an answer is worth: each option's worth, by how likely it is. An option with no worth here, as
 * in a report from an older version, adds nothing:
 *   { too-few-roles: 0.5, strong: 0.3, flat: 0.2 } → 0.5 × 0.5 + 0.3 × 1 + 0.2 × 0.4 = 0.63
 */
function scoreAnswer({
	answer,
	worthByOption,
}: {
	answer: Record<string, number>;
	worthByOption: Question["worthByOption"];
}): FractionQ {
	const options = Object.entries(answer).flatMap(([option, likelihood]) => {
		const worth = worthByOption[option];
		if (worth === undefined) return [];
		return [{ worth: fraction(worth), weight: fraction(likelihood) }];
	});
	return weightedSum(fraction, options, (option) => option.worth);
}

/**
 * What a question comes to, across every answer it has: one, or one per repository, averaged. A
 * repository not asked it (no source code to judge) does not count. Null with no answer at all. Two
 * repositories, testing none and thorough:
 *   { none: 1 }, { thorough: 0.5, partial: 0.5 } with partial at 0.6
 *     (0 + 0.8) / 2 = 0.4
 * Never above 1, as a model's probabilities can add up to a hair over it.
 */
function scoreQuestion(question: Question, sets: readonly Answers[]): Part | null {
	const answers = sets.flatMap((set) => {
		const answer = set[question.id];
		if (answer === undefined) return [];
		return [answer];
	});
	if (answers.length === 0) return null;
	const scored = answers.map((answer) => ({
		worth: scoreAnswer({ answer, worthByOption: question.worthByOption }),
		weight: ALL_OF_IT,
	}));
	const average = weightedAverage(fraction, scored, (answer) => answer.worth);
	return {
		id: question.id,
		weight: points(question.weight).units,
		value: Q.min(average, ALL_OF_IT).units,
	};
}

/** The points of these weights, added up: 20 + 7 = 27. */
function sumWeights(weights: readonly Points[]): PointsQ {
	return Q.sum(points.zero, ...weights.map((weight) => points.of(weight)));
}

/** What each question comes to, reading its answers from `read`, and the score they make together. */
export function scoreRubric<Asked extends Question>({
	questions,
	read,
}: {
	questions: readonly Asked[];
	read(question: Asked): readonly Answers[];
}): RubricScore {
	const parts = questions.flatMap((question) => {
		const part = scoreQuestion(question, read(question));
		if (part === null) return [];
		return [part];
	});

	/**
	 * possible: the points in the whole rubric. answered: the points of the questions answered. The score
	 * grades them only on what was answered, and the confidence says how much of the rubric that was.
	 * Relevance (weight 20, value 0.9) and growth (weight 7, value 1), of a rubric of 100, with nothing else
	 * answered:
	 *   possible 100;  answered 20 + 7 = 27
	 *   score (90 × 20 + 100 × 7) / 27 ≈ 92.59;  confidence 27 / 100 = 0.27
	 */
	const possible = sumWeights(questions.map(({ weight }) => points(weight).units));
	const answered = sumWeights(parts.map(({ weight }) => weight));
	if (answered.isZero()) return { score: null, confidence: fraction.zero.units, parts };
	const weighted = parts.map((part) => ({
		value: fraction.of(part.value),
		weight: points.of(part.weight),
	}));
	const score = weightedAverage(points, weighted, (part) => FULL_MARKS.times(part.value));
	const confidence = fraction.ratio({
		part: answered.units,
		whole: possible.units,
		rounding: "nearest",
	});
	return { score: score.units, confidence: confidence.units, parts };
}
