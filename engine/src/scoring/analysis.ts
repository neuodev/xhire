import {
	type CvReport,
	type GithubReport,
	type LinkedinReport,
	SENIORITIES,
} from "@xhire/db/schemas";

import type { ACCOMPLISHMENTS, EXPERIENCE, GROWTH, RELEVANCE, SENIORITY } from "@/cv/criteria";
import { QUESTION as CV } from "@/cv/questions";
import type {
	COMMIT_STREAM,
	COMPLEXITY,
	DOCS,
	ERROR_HANDLING,
	SECURITY,
	STRUCTURE,
	TESTING,
} from "@/github/criteria";
import { QUESTION as GITHUB } from "@/github/questions";
import type { ACTIVITY, TIMELINE, TITLES } from "@/linkedin/criteria";
import { QUESTION as LINKEDIN } from "@/linkedin/questions";
import type { Seniority } from "@/screening/job";

/**
 * The score that decides who moves on from candidate analysis to the screening interview, worked out
 * from what the reports already hold, with no new request to a model: Clef answered each question with
 * a probability per option, and this does the arithmetic. It leaves the reports alone. Pure, so the same
 * reports always give the same score.
 *
 * Each option is worth 0 to 1, and a question is worth what its answer makes likely:
 *   relevance { same-role: 0.8, adjacent: 0.2 } → 0.8 × 1 + 0.2 × 0.7 = 0.94
 *
 * An option that says nothing about the candidate ("too few roles to tell") is worth null. It counts
 * as no evidence, never as a low value:
 *   growth { too-few-roles: 0.5, strong: 0.5 } → value 1, evidence 0.5
 *
 * Missing evidence lowers the confidence, not the score, as a candidate with no GitHub is unknown, not
 * bad. Questions with weights 30 (value 1, evidence 1), 10 (value 0.5, evidence 1) and 10 (unanswered):
 *   score       100 × (30 × 1 + 10 × 0.5) / (30 + 10) = 87.5
 *   confidence  (30 + 10) / (30 + 10 + 10) = 0.8
 *
 * Read by no question here, on purpose: the photo, which has no bearing on the work and must stay out
 * of a hiring score; career gaps, which often mean illness, family or military service; and LinkedIn's
 * flags and recommendations, and open source work, until we know they predict anything.
 */

/** The version of these weights and values, which a saved score will record. Bump it with any change. */
export const VERSION = 1;

/** What each option of a question is worth, from 0 to 1; null for one that says nothing of the candidate. */
type Values<Options> = { [Option in keyof Options]: number | null };

/** The report a question is answered in. */
type Source = "cv" | "linkedin" | "github";

/** A question that counts, where it is answered, how much it weighs, and what its options are worth. */
type Question = {
	id: string;
	source: Source;
	weight: number;
	values: Record<string, number | null>;
};

/** What a question came to: `value` from 0 to 1, and `evidence`, how much of it there was to go on. */
type Part = { id: string; weight: number; value: number; evidence: number };

/**
 * A candidate's score. `score` runs from 0 to 100, and is null when nothing could be read of them at
 * all; `confidence` from 0 to 1 is how much of the rubric had evidence.
 */
export type AnalysisScore = { score: number | null; confidence: number; parts: Part[] };

/** The reports and the job a score is worked out from. */
export type AnalysisEvidence = {
	cv: CvReport;
	linkedin: LinkedinReport;
	github: GithubReport;
	/** The level the job is posted at: a job cannot be published without one. */
	seniority: Seniority;
};

/** How much of a question's worth is lost for each level the candidate's work is below the job's. */
const LEVEL_BELOW_PENALTY = 0.5;

/** What seniority weighs; RUBRIC's weights make up the other 90. */
const SENIORITY_WEIGHT = 10;

const RELEVANCE_VALUES = {
	unrelated: 0,
	transferable: 0.4,
	adjacent: 0.7,
	"same-role": 1,
} satisfies Values<typeof RELEVANCE>;

const EXPERIENCE_VALUES = {
	none: 0,
	"internships-only": 0.3,
	work: 1,
} satisfies Values<typeof EXPERIENCE>;

const ACCOMPLISHMENTS_VALUES = {
	"titles-only": 0,
	duties: 0.3,
	"some-outcomes": 0.7,
	"measured-outcomes": 1,
} satisfies Values<typeof ACCOMPLISHMENTS>;

const GROWTH_VALUES = {
	"too-few-roles": null,
	declining: 0,
	flat: 0.4,
	steady: 0.8,
	strong: 1,
} satisfies Values<typeof GROWTH>;

const AGREEMENT_VALUES = {
	consistent: 1,
	"minor-differences": 0.7,
	contradictions: 0,
} satisfies Values<typeof TIMELINE> & Values<typeof TITLES>;

const ACTIVITY_VALUES = {
	"off-field": 0.2,
	surface: 0.3,
	engaged: 0.7,
	expert: 1,
} satisfies Values<typeof ACTIVITY>;

const COMPLEXITY_VALUES = {
	tutorial: 0,
	utility: 0.4,
	application: 0.7,
	library: 0.9,
	infrastructure: 1,
} satisfies Values<typeof COMPLEXITY>;

const COMMITS_VALUES = {
	dumps: 0,
	mixed: 0.5,
	logical: 1,
} satisfies Values<typeof COMMIT_STREAM>;

const DOCS_VALUES = {
	none: 0,
	minimal: 0.2,
	usage: 0.7,
	thorough: 1,
} satisfies Values<typeof DOCS>;

const STRUCTURE_VALUES = {
	flat: 0,
	loose: 0.3,
	conventional: 0.7,
	deliberate: 1,
} satisfies Values<typeof STRUCTURE>;

const TESTING_VALUES = {
	none: 0,
	token: 0.2,
	partial: 0.6,
	thorough: 1,
} satisfies Values<typeof TESTING>;

const ERROR_HANDLING_VALUES = {
	unclear: null,
	ignored: 0,
	basic: 0.5,
	deliberate: 1,
} satisfies Values<typeof ERROR_HANDLING>;

const SECURITY_VALUES = {
	unclear: null,
	risky: 0,
	basic: 0.5,
	deliberate: 1,
} satisfies Values<typeof SECURITY>;

/**
 * Every question that counts but seniority, whose values depend on the job. With SENIORITY_WEIGHT the
 * weights add up to 100: the CV 50, LinkedIn 10 and GitHub 40.
 */
const RUBRIC: readonly Question[] = [
	{ id: CV.relevance, source: "cv", weight: 20, values: RELEVANCE_VALUES },
	{ id: CV.experience, source: "cv", weight: 5, values: EXPERIENCE_VALUES },
	{ id: CV.accomplishments, source: "cv", weight: 8, values: ACCOMPLISHMENTS_VALUES },
	{ id: CV.growth, source: "cv", weight: 7, values: GROWTH_VALUES },
	{ id: LINKEDIN.timeline, source: "linkedin", weight: 4, values: AGREEMENT_VALUES },
	{ id: LINKEDIN.titles, source: "linkedin", weight: 3, values: AGREEMENT_VALUES },
	{ id: LINKEDIN.activity, source: "linkedin", weight: 3, values: ACTIVITY_VALUES },
	{ id: GITHUB.complexity, source: "github", weight: 10, values: COMPLEXITY_VALUES },
	{ id: GITHUB.commits, source: "github", weight: 6, values: COMMITS_VALUES },
	{ id: GITHUB.docs, source: "github", weight: 3, values: DOCS_VALUES },
	{ id: GITHUB.structure, source: "github", weight: 6, values: STRUCTURE_VALUES },
	{ id: GITHUB.testing, source: "github", weight: 6, values: TESTING_VALUES },
	{ id: GITHUB.errorHandling, source: "github", weight: 5, values: ERROR_HANDLING_VALUES },
	{ id: GITHUB.security, source: "github", weight: 4, values: SECURITY_VALUES },
];

/**
 * What each seniority the candidate's work may show is worth for a job at this level. At or above it
 * is worth 1, as overqualified is the recruiter's call, and each level below loses LEVEL_BELOW_PENALTY:
 *   job senior → principal 1, lead 1, senior 1, mid 0.5, junior 0, intern 0
 */
function buildSeniorityValues(job: Seniority): Record<Seniority, number> {
	const wanted = SENIORITIES.indexOf(job);

	/** What this level is worth: 1 less the penalty per level below the job's, never under 0. */
	const worth = (level: Seniority) =>
		Math.max(0, 1 - Math.max(0, wanted - SENIORITIES.indexOf(level)) * LEVEL_BELOW_PENALTY);

	return {
		intern: worth("intern"),
		junior: worth("junior"),
		mid: worth("mid"),
		senior: worth("senior"),
		lead: worth("lead"),
		principal: worth("principal"),
	} satisfies Values<typeof SENIORITY>;
}

/** The rubric for this job: RUBRIC, and seniority against the job's level. */
function buildRubric(seniority: Seniority): readonly Question[] {
	return [
		...RUBRIC,
		{
			id: CV.seniority,
			source: "cv",
			weight: SENIORITY_WEIGHT,
			values: buildSeniorityValues(seniority),
		},
	];
}

/**
 * The answer sets a source holds: one for the CV and LinkedIn, one per repository read closely for
 * GitHub, and none for a GitHub with nothing read.
 */
function readAnswerSets(
	source: Source,
	evidence: AnalysisEvidence,
): readonly Record<string, Record<string, number>>[] {
	if (source === "cv") return [evidence.cv.answers];
	if (source === "linkedin") return [evidence.linkedin.answers];
	return evidence.github.repositories.map((repository) => repository.answers);
}

/** How likely each option that says something of the candidate is, with what it is worth. */
function readLikelihoods({
	answer,
	values,
}: {
	answer: Record<string, number>;
	values: Question["values"];
}): { likelihood: number; worth: number }[] {
	return Object.entries(answer).flatMap(([option, likelihood]) => {
		const worth = values[option];
		if (worth === undefined || worth === null) return [];
		return [{ likelihood, worth }];
	});
}

/**
 * What a question comes to, across every answer it has: one, or one per repository. A repository not
 * asked it (no source code to judge) does not count. Two repositories, testing none and thorough:
 *   { none: 1 }, { thorough: 0.5, partial: 0.5 } with partial at 0.6
 *     evidence (1 + 1) / 2 = 1;  value (1 × 0 + 0.5 × 1 + 0.5 × 0.6) / 2 = 0.4
 * Null when there is nothing to go on: no answer, or only options that say nothing.
 */
function scoreQuestion(question: Question, evidence: AnalysisEvidence): Part | null {
	const answers = readAnswerSets(question.source, evidence).flatMap((set) => {
		const answer = set[question.id];
		if (answer === undefined) return [];
		return [answer];
	});
	const likelihoods = answers.flatMap((answer) =>
		readLikelihoods({ answer, values: question.values }),
	);
	const known = likelihoods.reduce((sum, { likelihood }) => sum + likelihood, 0);
	if (known === 0) return null;
	const total = likelihoods.reduce((sum, { likelihood, worth }) => sum + likelihood * worth, 0);
	return {
		id: question.id,
		weight: question.weight,
		value: total / known,
		evidence: known / answers.length,
	};
}

/**
 * The candidate's score at this gate, as the file's overview works it out. With nothing read of them,
 * no CV, LinkedIn or GitHub: { score: null, confidence: 0, parts: [] }.
 */
export function scoreAnalysis(evidence: AnalysisEvidence): AnalysisScore {
	const rubric = buildRubric(evidence.seniority);
	const parts = rubric.flatMap((question) => {
		const part = scoreQuestion(question, evidence);
		if (part === null) return [];
		return [part];
	});
	/**
	 * possible: the points in the whole rubric. known: the points we had evidence for. earned: the points
	 * the candidate took of those. The score grades them only on what is known, and the confidence says
	 * how much of the rubric that was. Relevance (weight 20, value 0.9, evidence 1) and growth (weight 7,
	 * value 1, evidence 0.5), with nothing else answered:
	 *   possible 100;  known 20 × 1 + 7 × 0.5 = 23.5;  earned 20 × 1 × 0.9 + 7 × 0.5 × 1 = 21.5
	 *   score 100 × 21.5 / 23.5 ≈ 91.5;  confidence 23.5 / 100 = 0.235
	 */
	const possible = rubric.reduce((sum, { weight }) => sum + weight, 0);
	const known = parts.reduce((sum, part) => sum + part.weight * part.evidence, 0);
	if (known === 0) return { score: null, confidence: 0, parts };
	const earned = parts.reduce((sum, part) => sum + part.weight * part.evidence * part.value, 0);
	return { score: (100 * earned) / known, confidence: known / possible, parts };
}
