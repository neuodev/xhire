import type { AssessmentReport } from "@xhire/db/schemas";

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
	type Values,
} from "@/scoring/rubric";

/**
 * The score of a submission, from what evaluating it found (rubric.ts does the arithmetic). It leaves
 * the report alone. A submission with nothing read has no score at all, so its caller never asks for one.
 *
 * The recruiter's own checks weigh the most, as they say whether it does what was asked: 60 points,
 * shared equally, however many there are. How it is built weighs 30, and how the work was carried out
 * 10, each question asked only when there is something to judge.
 */

/** The version of these weights and values, which a saved score records. Bump it with any change. */
export const VERSION = 1;

/** What the recruiter's checks weigh together; QUALITY's weights make up the other 40. */
const CHECKS_WEIGHT = 60;

const RUBRIC_VALUES = {
	unclear: SAYS_NOTHING,
	"not-met": 0,
	"partly-met": 0.5,
	met: 1,
} satisfies Values<typeof RUBRIC>;

const ARCHITECTURE_VALUES = {
	unclear: SAYS_NOTHING,
	tangled: 0,
	layered: 0.7,
	deliberate: 1,
} satisfies Values<typeof ARCHITECTURE>;

const PULL_REQUESTS_VALUES = {
	dumps: 0,
	mixed: 0.5,
	focused: 1,
} satisfies Values<typeof PULL_REQUESTS>;

const ISSUES_VALUES = {
	vague: 0,
	mixed: 0.5,
	planned: 1,
} satisfies Values<typeof ISSUES>;

/** Every question but the recruiter's checks, whose number depends on the assessment. */
const QUALITY: readonly Question[] = [
	{ id: "architecture", weight: 7, values: ARCHITECTURE_VALUES },
	{ id: "testing", weight: 7, values: TESTING_VALUES },
	{ id: "security", weight: 5, values: SECURITY_VALUES },
	{ id: "error-handling", weight: 5, values: ERROR_HANDLING_VALUES },
	{ id: "structure", weight: 4, values: STRUCTURE_VALUES },
	{ id: "docs", weight: 2, values: DOCS_VALUES },
	{ id: "commits", weight: 5, values: COMMITS_VALUES },
	{ id: "pull-requests", weight: 3, values: PULL_REQUESTS_VALUES },
	{ id: "issues", weight: 2, values: ISSUES_VALUES },
];

/**
 * The recruiter's checks, as Clef was asked them, sharing CHECKS_WEIGHT:
 *   4 checks → rubric-1 to rubric-4, each 60 / 4 = 15
 */
function buildChecks(checks: readonly string[]): Question[] {
	return checks.map((_, index) => ({
		id: `rubric-${index + 1}`,
		weight: CHECKS_WEIGHT / checks.length,
		values: RUBRIC_VALUES,
	}));
}

/** The submission's score, as rubric.ts works it out from Clef's answers. */
export function scoreAssessment(report: AssessmentReport): RubricScore {
	return scoreRubric({
		questions: [...buildChecks(report.rubric), ...QUALITY],
		read: () => [report.answers],
	});
}
