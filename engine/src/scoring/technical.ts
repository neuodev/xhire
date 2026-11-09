import type { Answers } from "@/clients/clef";
import type {
	CHANGE,
	COMPLEXITY,
	CORRECTNESS,
	DELIBERATENESS,
	EDGE_CASES,
	EFFICIENCY,
	EXPLANATION,
	RESPONSIBILITY,
	UNDERSTANDING,
} from "@/interview/technical/criteria";
import {
	type Question,
	type RubricScore,
	SAYS_NOTHING,
	scoreRubric,
	type WorthByOption,
} from "@/scoring/rubric";

/**
 * The score of a technical interview, from what evaluating both halves found (rubric.ts does the
 * arithmetic): the assessment review weighs 50, and the coding question 50. Each review question is asked
 * only when its sections have a question done, and the coding ones only when that half is judged, so a half
 * or section never reached lowers the confidence, not the score. How each review answer compares with its
 * truth, and how independent they were, weigh nothing at first, until real interviews show how far to trust
 * them (docs/interview/technical/evaluation.md).
 *
 *   complete: review 0.8, 0.5, 1, 0.5; coding 1, 0.7, 1, 0.5, 0.5
 *     20 × 0.8 + 15 × 0.5 + 10 × 1 + 5 × 0.5                  = 36
 *     10 × 1 + 15 × 0.7 + 10 × 1 + 10 × 0.5 + 5 × 0.5         = 38
 *     score 100 × (36 + 38) / 100 = 74        confidence 100 / 100 = 1
 *   left after decisions, no coding: 0.8, 0.5, the rest not asked
 *     20 × 0.8 + 15 × 0.5 = 23.5
 *     score 100 × 23.5 / 35 = 67.1            confidence 35 / 100 = 0.35
 */

/** The version of these weights and values, which a saved score will record. Bump it with any change. */
export const VERSION = 1;

/** What understanding's options are worth. */
const UNDERSTANDING_VALUES = {
	unclear: SAYS_NOTHING,
	wrong: 0,
	partial: 0.5,
	accurate: 1,
} satisfies WorthByOption<typeof UNDERSTANDING>;

/** What deliberateness's options are worth. */
const DELIBERATENESS_VALUES = {
	unclear: SAYS_NOTHING,
	surface: 0,
	reasoned: 0.5,
	deliberate: 1,
} satisfies WorthByOption<typeof DELIBERATENESS>;

/** What responsibility's options are worth. */
const RESPONSIBILITY_VALUES = {
	unclear: SAYS_NOTHING,
	evasive: 0,
	general: 0.5,
	owns: 1,
} satisfies WorthByOption<typeof RESPONSIBILITY>;

/** What the change's options are worth. */
const CHANGE_VALUES = {
	unclear: SAYS_NOTHING,
	lost: 0,
	partial: 0.5,
	pinpoints: 1,
} satisfies WorthByOption<typeof CHANGE>;

/** What correctness's options are worth. */
const CORRECTNESS_VALUES = {
	unclear: SAYS_NOTHING,
	wrong: 0,
	partial: 0.5,
	correct: 1,
} satisfies WorthByOption<typeof CORRECTNESS>;

/**
 * What efficiency's options are worth: four steps, so the two between nothing and the best are a third
 * and two thirds of the way, rounded to 0.3 and 0.7.
 */
const EFFICIENCY_VALUES = {
	unclear: SAYS_NOTHING,
	none: 0,
	naive: 0.3,
	better: 0.7,
	optimal: 1,
} satisfies WorthByOption<typeof EFFICIENCY>;

/** What complexity's options are worth. */
const COMPLEXITY_VALUES = {
	unclear: SAYS_NOTHING,
	wrong: 0,
	partly: 0.5,
	accurate: 1,
} satisfies WorthByOption<typeof COMPLEXITY>;

/** What explanation's options are worth. */
const EXPLANATION_VALUES = {
	unclear: SAYS_NOTHING,
	muddled: 0,
	procedural: 0.5,
	clear: 1,
} satisfies WorthByOption<typeof EXPLANATION>;

/** What edge cases' options are worth. */
const EDGE_CASES_VALUES = {
	unclear: SAYS_NOTHING,
	missed: 0,
	prompted: 0.5,
	raised: 1,
} satisfies WorthByOption<typeof EDGE_CASES>;

/**
 * The rubric: what counts, and how much. The review: 20 + 15 + 10 + 5 = 50. The coding question:
 * 10 + 15 + 10 + 10 + 5 = 50.
 */
const RUBRIC: readonly Question[] = [
	{ id: "understanding", weight: 20, worthByOption: UNDERSTANDING_VALUES },
	{ id: "deliberateness", weight: 15, worthByOption: DELIBERATENESS_VALUES },
	{ id: "responsibility", weight: 10, worthByOption: RESPONSIBILITY_VALUES },
	{ id: "change", weight: 5, worthByOption: CHANGE_VALUES },
	{ id: "correctness", weight: 10, worthByOption: CORRECTNESS_VALUES },
	{ id: "efficiency", weight: 15, worthByOption: EFFICIENCY_VALUES },
	{ id: "complexity", weight: 10, worthByOption: COMPLEXITY_VALUES },
	{ id: "explanation", weight: 10, worthByOption: EXPLANATION_VALUES },
	{ id: "edge-cases", weight: 5, worthByOption: EDGE_CASES_VALUES },
];

/** The interview's score, as rubric.ts works it out from Clef's answers about both halves. */
export function scoreTechnical(answers: Answers): RubricScore {
	return scoreRubric({ questions: RUBRIC, read: () => [answers] });
}
