import { SCREENING_QUESTIONS } from "@xhire/db/schemas";

import type { Answers } from "@/clients/clef";
import type {
	AI_JUDGEMENT,
	COLLABORATION,
	EXPERIENCE,
	OWNERSHIP,
	PROBLEM_SOLVING,
	STANDS_BEHIND_CV,
	TECHNICAL_DEPTH,
} from "@/interview/screening/criteria";
import {
	type Question,
	type RubricScore,
	SAYS_NOTHING,
	scoreRubric,
	type WorthByOption,
} from "@/scoring/rubric";

/**
 * The score of a screening interview, from what evaluating it found (rubric.ts does the arithmetic). Seven
 * things the call tests, weighing 100 together. Each is asked only when its section has a question done, and
 * the CV always, so a section never reached lowers the confidence, not the score. How directly each question
 * was answered weighs nothing at first, until real transcripts show how far to trust it.
 *
 *   complete: 0.8, 0.7, 0.6, 0.9, 1, 0.5, and 0.75 for the CV
 *     15 × 0.8 + 10 × 0.7 + 20 × 0.6 + 10 × 0.9 + 10 × 1 + 15 × 0.5 + 20 × 0.75 = 72.5
 *     score 100 × 72.5 / 100 = 72.5        confidence 100 / 100 = 1
 *   left after technical-skills: 0.8, 0.7, 0.6, and 0.75 for the CV, the rest not asked
 *     15 × 0.8 + 10 × 0.7 + 20 × 0.6 + 20 × 0.75 = 46
 *     score 100 × 46 / 65 = 70.8           confidence 65 / 100 = 0.65
 */

/** The version of these weights and values, which a saved score will record. Bump it with any change. */
export const VERSION = 1;

/** What experience's options are worth. */
const EXPERIENCE_VALUES = {
	unclear: SAYS_NOTHING,
	vague: 0,
	general: 0.5,
	concrete: 1,
} satisfies WorthByOption<typeof EXPERIENCE>;

/** What ownership's options are worth. */
const OWNERSHIP_VALUES = {
	unclear: SAYS_NOTHING,
	"team-only": 0,
	mixed: 0.5,
	own: 1,
} satisfies WorthByOption<typeof OWNERSHIP>;

/** What technical depth's options are worth. */
const TECHNICAL_DEPTH_VALUES = {
	unclear: SAYS_NOTHING,
	surface: 0,
	working: 0.5,
	deep: 1,
} satisfies WorthByOption<typeof TECHNICAL_DEPTH>;

/** What judging AI's options are worth. */
const AI_JUDGEMENT_VALUES = {
	unclear: SAYS_NOTHING,
	none: 0,
	uncritical: 0.5,
	critical: 1,
} satisfies WorthByOption<typeof AI_JUDGEMENT>;

/** What collaboration's options are worth. */
const COLLABORATION_VALUES = {
	unclear: SAYS_NOTHING,
	evasive: 0,
	general: 0.5,
	specific: 1,
} satisfies WorthByOption<typeof COLLABORATION>;

/** What problem solving's options are worth. */
const PROBLEM_SOLVING_VALUES = {
	unclear: SAYS_NOTHING,
	vague: 0,
	reactive: 0.5,
	reasoned: 1,
} satisfies WorthByOption<typeof PROBLEM_SOLVING>;

/** What standing behind the CV's options are worth. */
const STANDS_BEHIND_CV_VALUES = {
	unclear: SAYS_NOTHING,
	contradicted: 0,
	wavered: 0.5,
	"stands-behind": 1,
} satisfies WorthByOption<typeof STANDS_BEHIND_CV>;

/** The rubric: what counts, and how much: 15 + 10 + 20 + 10 + 10 + 15 + 20 = 100. */
const RUBRIC: readonly Question[] = [
	{ id: SCREENING_QUESTIONS.experience, weight: 15, worthByOption: EXPERIENCE_VALUES },
	{ id: SCREENING_QUESTIONS.ownership, weight: 10, worthByOption: OWNERSHIP_VALUES },
	{ id: SCREENING_QUESTIONS.technicalDepth, weight: 20, worthByOption: TECHNICAL_DEPTH_VALUES },
	{ id: SCREENING_QUESTIONS.aiJudgement, weight: 10, worthByOption: AI_JUDGEMENT_VALUES },
	{ id: SCREENING_QUESTIONS.collaboration, weight: 10, worthByOption: COLLABORATION_VALUES },
	{ id: SCREENING_QUESTIONS.problemSolving, weight: 15, worthByOption: PROBLEM_SOLVING_VALUES },
	{ id: SCREENING_QUESTIONS.standsBehindCv, weight: 20, worthByOption: STANDS_BEHIND_CV_VALUES },
];

/** The interview's score, as rubric.ts works it out from Clef's answers. */
export function scoreScreening(answers: Answers): RubricScore {
	return scoreRubric({ questions: RUBRIC, read: () => [answers] });
}
