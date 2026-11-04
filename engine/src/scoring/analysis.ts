import {
	type CvReport,
	type GithubReport,
	type LinkedinReport,
	SCORE_FLAGS,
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
 * An option that says nothing about the candidate ("too few roles to tell") is worth SAYS_NOTHING,
 * neither for them nor against them:
 *   growth { too-few-roles: 0.5, strong: 0.5 } → 0.5 × 0.5 + 0.5 × 1 = 0.75
 *
 * A question with no answer lowers the confidence, not the score, as what we could not read is unknown,
 * not bad. Questions with weights 30 (value 1), 10 (value 0.5) and 10 (unanswered):
 *   score       100 × (30 × 1 + 10 × 0.5) / (30 + 10) = 87.5
 *   confidence  (30 + 10) / (30 + 10 + 10) = 0.8
 *
 * A flag is the exception. A GitHub or LinkedIn with nothing on it says something of the candidate, so
 * it scores 0, whatever the rest says, and they do not move on. So does a GitHub username naming no
 * user. A LinkedIn we could not read is not known to be empty, so its questions go unanswered, as above.
 *
 * Read by no question here, on purpose: the photo, which has no bearing on the work and must stay out
 * of a hiring score; career gaps, which often mean illness, family or military service; and LinkedIn's
 * flags and recommendations, and open source work, until we know they predict anything.
 */

/** The version of these weights and values, which a saved score will record. Bump it with any change. */
export const VERSION = 1;

/** What each option of a question is worth, from 0 to 1. */
type Values<Options> = { [Option in keyof Options]: number };

/** The report a question is answered in. */
type Source = "cv" | "linkedin" | "github";

/** What stops a candidate moving on. */
type ScoreFlag = (typeof SCORE_FLAGS)[number];

/** A question that counts, where it is answered, how much it weighs, and what its options are worth. */
type Question = {
	id: string;
	source: Source;
	weight: number;
	values: Record<string, number>;
};

/** What a question came to: `value` from 0 to 1. */
type Part = { id: string; weight: number; value: number };

/**
 * A candidate's score. `score` runs from 0 to 100, and is null when nothing could be read of them at
 * all; `confidence` from 0 to 1 is how much of the rubric was answered; `flags` is what stops them
 * moving on.
 */
export type AnalysisScore = {
	score: number | null;
	confidence: number;
	parts: Part[];
	flags: ScoreFlag[];
};

/** The reports and the job a score is worked out from. */
export type AnalysisReports = {
	cv: CvReport;
	linkedin: LinkedinReport;
	github: GithubReport;
	/** The level the job is posted at: a job cannot be published without one. */
	seniority: Seniority;
};

/** What an option that says nothing about the candidate is worth, halfway from 0 to 1. */
const SAYS_NOTHING = 0.5;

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
	"too-few-roles": SAYS_NOTHING,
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
	unclear: SAYS_NOTHING,
	ignored: 0,
	basic: 0.5,
	deliberate: 1,
} satisfies Values<typeof ERROR_HANDLING>;

const SECURITY_VALUES = {
	unclear: SAYS_NOTHING,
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
	reports: AnalysisReports,
): readonly Record<string, Record<string, number>>[] {
	if (source === "cv") return [reports.cv.answers];
	if (source === "linkedin") return [reports.linkedin.answers];
	return reports.github.repositories.map((repository) => repository.answers);
}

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
function scoreQuestion(question: Question, reports: AnalysisReports): Part | null {
	const answers = readAnswerSets(question.source, reports).flatMap((set) => {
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

/**
 * Whether the GitHub has no repository worth reading closely. So too for none given, and a username
 * naming no user (silence: unreadable), as neither report holds a repository.
 */
function isGithubEmpty(github: GithubReport): boolean {
	return github.repositories.length === 0;
}

/**
 * Whether the LinkedIn has nothing on it: none given, or one read with no post, or with neither a
 * position nor a school. One we could not read (silence: unreadable) is not known to be empty.
 */
function isLinkedinEmpty(linkedin: LinkedinReport): boolean {
	if (linkedin.silence !== null) return linkedin.silence === "no-linkedin";
	return linkedin.flags.some(({ flag }) => flag === "empty-profile");
}

/** What stops the candidate moving on: { empty GitHub, a full LinkedIn } → ["empty-github"]. */
function findFlags({ github, linkedin }: AnalysisReports): ScoreFlag[] {
	const isRaised: Record<ScoreFlag, boolean> = {
		"empty-github": isGithubEmpty(github),
		"empty-linkedin": isLinkedinEmpty(linkedin),
	};
	return SCORE_FLAGS.filter((flag) => isRaised[flag]);
}

/**
 * The candidate's score at this gate, as the file's overview works it out. With nothing read of them,
 * not even a GitHub or LinkedIn known to be empty: { score: null, confidence: 0, parts: [], flags: [] }.
 */
export function scoreAnalysis(reports: AnalysisReports): AnalysisScore {
	const rubric = buildRubric(reports.seniority);
	const flags = findFlags(reports);
	const parts = rubric.flatMap((question) => {
		const part = scoreQuestion(question, reports);
		if (part === null) return [];
		return [part];
	});
	/**
	 * possible: the points in the whole rubric. answered: the points of the questions answered. earned:
	 * the points the candidate took of those. The score grades them only on what was answered, and the
	 * confidence says how much of the rubric that was. Relevance (weight 20, value 0.9) and growth (weight
	 * 7, value 1), with nothing else answered:
	 *   possible 100;  answered 20 + 7 = 27;  earned 20 × 0.9 + 7 × 1 = 25
	 *   score 100 × 25 / 27 ≈ 92.6;  confidence 27 / 100 = 0.27
	 * With a flag raised, the score is 0 and the confidence the same.
	 */
	const possible = rubric.reduce((sum, { weight }) => sum + weight, 0);
	const answered = parts.reduce((sum, { weight }) => sum + weight, 0);
	const confidence = answered / possible;
	if (flags.length > 0) return { score: 0, confidence, parts, flags };
	if (answered === 0) return { score: null, confidence, parts, flags };
	const earned = parts.reduce((sum, { weight, value }) => sum + weight * value, 0);
	return { score: (100 * earned) / answered, confidence, parts, flags };
}
