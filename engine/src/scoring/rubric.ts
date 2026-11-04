import type { Answers } from "@/clients/clef";

/**
 * The arithmetic every stage's score shares, with no request to a model: Clef answered each question
 * with a probability per option, and this works out what they come to. Pure, so the same answers always
 * give the same score.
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
export type Values<Options> = { [Option in keyof Options]: number };

/** A question that counts, how much it weighs, and what its options are worth. */
export type Question = { id: string; weight: number; values: Record<string, number> };

/** What a question came to: `value` from 0 to 1. */
type Part = { id: string; weight: number; value: number };

/**
 * What a rubric came to. `score` runs from 0 to 100, and is null when no question was answered;
 * `confidence` from 0 to 1 is how much of the rubric was.
 */
export type RubricScore = { score: number | null; confidence: number; parts: Part[] };

/**
 * What an answer is worth: each option's worth, by how likely it is. An option with no worth here, as
 * in a report from an older version, adds nothing:
 *   { too-few-roles: 0.5, strong: 0.3, flat: 0.2 } → 0.5 × 0.5 + 0.3 × 1 + 0.2 × 0.4 = 0.63
 */
function scoreAnswer({
	answer,
	values,
}: {
	answer: Record<string, number>;
	values: Question["values"];
}): number {
	return Object.entries(answer).reduce((sum, [option, likelihood]) => {
		const worth = values[option];
		if (worth === undefined) return sum;
		return sum + likelihood * worth;
	}, 0);
}

/**
 * What a question comes to, across every answer it has: one, or one per repository, averaged. A
 * repository not asked it (no source code to judge) does not count. Null with no answer at all. Two
 * repositories, testing none and thorough:
 *   { none: 1 }, { thorough: 0.5, partial: 0.5 } with partial at 0.6
 *     (0 + 0.8) / 2 = 0.4
 * Never above 1, as a model's probabilities can add up to a hair over it: 1.0000000000000002 → 1.
 */
function scoreQuestion(question: Question, sets: readonly Answers[]): Part | null {
	const answers = sets.flatMap((set) => {
		const answer = set[question.id];
		if (answer === undefined) return [];
		return [answer];
	});
	if (answers.length === 0) return null;
	const total = answers.reduce(
		(sum, answer) => sum + scoreAnswer({ answer, values: question.values }),
		0,
	);
	const value = Math.min(1, total / answers.length);
	return { id: question.id, weight: question.weight, value };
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
	 * possible: the points in the whole rubric. answered: the points of the questions answered. earned:
	 * the points the candidate took of those. The score grades them only on what was answered, and the
	 * confidence says how much of the rubric that was. Relevance (weight 20, value 0.9) and growth (weight
	 * 7, value 1), of a rubric of 100, with nothing else answered:
	 *   possible 100;  answered 20 + 7 = 27;  earned 20 × 0.9 + 7 × 1 = 25
	 *   score 100 × 25 / 27 ≈ 92.6;  confidence 27 / 100 = 0.27
	 */
	const possible = questions.reduce((sum, { weight }) => sum + weight, 0);
	const answered = parts.reduce((sum, { weight }) => sum + weight, 0);
	if (answered === 0) return { score: null, confidence: 0, parts };
	const earned = parts.reduce((sum, { weight, value }) => sum + weight * value, 0);
	return { score: (100 * earned) / answered, confidence: answered / possible, parts };
}
