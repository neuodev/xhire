import { type AssessmentReport, SUBMISSION_QUESTIONS } from "@xhire/db/schemas";

import type { ARCHITECTURE, ISSUES, PULL_REQUESTS, RUBRIC } from "@/assessment/criteria";
import {
	COMMITS_VALUES,
	DOCS_VALUES,
	ERROR_HANDLING_VALUES,
	SECURITY_VALUES,
	STRUCTURE_VALUES,
	TESTING_VALUES,
} from "@/scoring/analysis";
import {
	type Question,
	type RubricScore,
	SAYS_NOTHING,
	scoreRubric,
	type WorthByOption,
} from "@/scoring/rubric";

/**
 * The score of a submission, from what evaluating it found (rubric.ts does the arithmetic). It leaves
 * the report alone. A submission with nothing read has no score at all, so its caller never asks for one.
 *
 * The recruiter's own checks, which say whether it does what was asked, weigh 50 points, shared
 * equally, however many there are. How it is built weighs 38, and how the work was carried out 12,
 * each question asked only when there is something to judge.
 */

/** The version of these weights and values, which a saved score records. Bump it with any change. */
export const VERSION = 2;

/** What the recruiter's checks weigh together; QUALITY's weights make up the other 50. */
const CHECKS_WEIGHT = 50;

const RUBRIC_VALUES = {
	unclear: SAYS_NOTHING,
	"not-met": 0,
	"partly-met": 0.5,
	met: 1,
} satisfies WorthByOption<typeof RUBRIC>;

const ARCHITECTURE_VALUES = {
	unclear: SAYS_NOTHING,
	tangled: 0,
	layered: 0.7,
	deliberate: 1,
} satisfies WorthByOption<typeof ARCHITECTURE>;

const PULL_REQUESTS_VALUES = {
	dumps: 0,
	mixed: 0.5,
	focused: 1,
} satisfies WorthByOption<typeof PULL_REQUESTS>;

const ISSUES_VALUES = {
	vague: 0,
	mixed: 0.5,
	planned: 1,
} satisfies WorthByOption<typeof ISSUES>;

/** Every question but the recruiter's checks, whose number depends on the assessment. */
const QUALITY: readonly Question[] = [
	{ id: SUBMISSION_QUESTIONS.architecture, weight: 9, worthByOption: ARCHITECTURE_VALUES },
	{ id: SUBMISSION_QUESTIONS.testing, weight: 9, worthByOption: TESTING_VALUES },
	{ id: SUBMISSION_QUESTIONS.security, weight: 6, worthByOption: SECURITY_VALUES },
	{ id: SUBMISSION_QUESTIONS.errorHandling, weight: 6, worthByOption: ERROR_HANDLING_VALUES },
	{ id: SUBMISSION_QUESTIONS.structure, weight: 5, worthByOption: STRUCTURE_VALUES },
	{ id: SUBMISSION_QUESTIONS.docs, weight: 3, worthByOption: DOCS_VALUES },
	{ id: SUBMISSION_QUESTIONS.commits, weight: 6, worthByOption: COMMITS_VALUES },
	{ id: SUBMISSION_QUESTIONS.pullRequests, weight: 4, worthByOption: PULL_REQUESTS_VALUES },
	{ id: SUBMISSION_QUESTIONS.issues, weight: 2, worthByOption: ISSUES_VALUES },
];

/**
 * The recruiter's checks, as Clef was asked them, sharing CHECKS_WEIGHT:
 *   4 checks → rubric-1 to rubric-4, each 50 / 4 = 12.5
 */
function buildChecks(checks: readonly string[]): Question[] {
	return checks.map((_, index) => ({
		id: `rubric-${index + 1}`,
		weight: CHECKS_WEIGHT / checks.length,
		worthByOption: RUBRIC_VALUES,
	}));
}

/** The submission's score, as rubric.ts works it out from Clef's answers. */
export function scoreAssessment(report: AssessmentReport): RubricScore {
	return scoreRubric({
		questions: [...buildChecks(report.rubric), ...QUALITY],
		read: () => [report.answers],
	});
}
