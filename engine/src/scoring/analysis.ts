import { points } from "@xhire/common";
import {
	type CvReport,
	type GithubReport,
	type LinkedinReport,
	SCORE_FLAGS,
	SENIORITIES,
} from "@xhire/db/schemas";
import type { Answers } from "@/clients/clef";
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
import {
	type Question,
	type RubricScore,
	SAYS_NOTHING,
	scoreRubric,
	type WorthByOption,
} from "@/scoring/rubric";
import type { Seniority } from "@/shared/job";

/**
 * The score that decides who moves on from candidate analysis to the screening interview, worked out
 * from what the reports already hold (rubric.ts does the arithmetic). It leaves the reports alone.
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

/** The report a question is answered in. */
type Source = "cv" | "linkedin" | "github";

/** What stops a candidate moving on. */
type ScoreFlag = (typeof SCORE_FLAGS)[number];

/** A question that counts, and where it is answered. */
type AnalysisQuestion = Question & { source: Source };

/** A candidate's score (rubric.ts), and `flags`, what stops them moving on. */
export type AnalysisScore = RubricScore & { flags: ScoreFlag[] };

/** The reports and the job a score is worked out from. */
export type AnalysisReports = {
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
} satisfies WorthByOption<typeof RELEVANCE>;

const EXPERIENCE_VALUES = {
	none: 0,
	"internships-only": 0.3,
	work: 1,
} satisfies WorthByOption<typeof EXPERIENCE>;

const ACCOMPLISHMENTS_VALUES = {
	"titles-only": 0,
	duties: 0.3,
	"some-outcomes": 0.7,
	"measured-outcomes": 1,
} satisfies WorthByOption<typeof ACCOMPLISHMENTS>;

const GROWTH_VALUES = {
	"too-few-roles": SAYS_NOTHING,
	declining: 0,
	flat: 0.4,
	steady: 0.8,
	strong: 1,
} satisfies WorthByOption<typeof GROWTH>;

const AGREEMENT_VALUES = {
	consistent: 1,
	"minor-differences": 0.7,
	contradictions: 0,
} satisfies WorthByOption<typeof TIMELINE> & WorthByOption<typeof TITLES>;

const ACTIVITY_VALUES = {
	"off-field": 0.2,
	surface: 0.3,
	engaged: 0.7,
	expert: 1,
} satisfies WorthByOption<typeof ACTIVITY>;

const COMPLEXITY_VALUES = {
	tutorial: 0,
	utility: 0.4,
	application: 0.7,
	library: 0.9,
	infrastructure: 1,
} satisfies WorthByOption<typeof COMPLEXITY>;

export const COMMITS_VALUES = {
	dumps: 0,
	mixed: 0.5,
	logical: 1,
} satisfies WorthByOption<typeof COMMIT_STREAM>;

export const DOCS_VALUES = {
	none: 0,
	minimal: 0.2,
	usage: 0.7,
	thorough: 1,
} satisfies WorthByOption<typeof DOCS>;

export const STRUCTURE_VALUES = {
	flat: 0,
	loose: 0.3,
	conventional: 0.7,
	deliberate: 1,
} satisfies WorthByOption<typeof STRUCTURE>;

export const TESTING_VALUES = {
	none: 0,
	token: 0.2,
	partial: 0.6,
	thorough: 1,
} satisfies WorthByOption<typeof TESTING>;

export const ERROR_HANDLING_VALUES = {
	unclear: SAYS_NOTHING,
	ignored: 0,
	basic: 0.5,
	deliberate: 1,
} satisfies WorthByOption<typeof ERROR_HANDLING>;

export const SECURITY_VALUES = {
	unclear: SAYS_NOTHING,
	risky: 0,
	basic: 0.5,
	deliberate: 1,
} satisfies WorthByOption<typeof SECURITY>;

/**
 * Every question that counts but seniority, whose values depend on the job. With SENIORITY_WEIGHT the
 * weights add up to 100: the CV 50, LinkedIn 10 and GitHub 40.
 */
const RUBRIC: readonly AnalysisQuestion[] = [
	{ id: CV.relevance, source: "cv", weight: 20, worthByOption: RELEVANCE_VALUES },
	{ id: CV.experience, source: "cv", weight: 5, worthByOption: EXPERIENCE_VALUES },
	{ id: CV.accomplishments, source: "cv", weight: 8, worthByOption: ACCOMPLISHMENTS_VALUES },
	{ id: CV.growth, source: "cv", weight: 7, worthByOption: GROWTH_VALUES },
	{ id: LINKEDIN.timeline, source: "linkedin", weight: 4, worthByOption: AGREEMENT_VALUES },
	{ id: LINKEDIN.titles, source: "linkedin", weight: 3, worthByOption: AGREEMENT_VALUES },
	{ id: LINKEDIN.activity, source: "linkedin", weight: 3, worthByOption: ACTIVITY_VALUES },
	{ id: GITHUB.complexity, source: "github", weight: 10, worthByOption: COMPLEXITY_VALUES },
	{ id: GITHUB.commits, source: "github", weight: 6, worthByOption: COMMITS_VALUES },
	{ id: GITHUB.docs, source: "github", weight: 3, worthByOption: DOCS_VALUES },
	{ id: GITHUB.structure, source: "github", weight: 6, worthByOption: STRUCTURE_VALUES },
	{ id: GITHUB.testing, source: "github", weight: 6, worthByOption: TESTING_VALUES },
	{ id: GITHUB.errorHandling, source: "github", weight: 5, worthByOption: ERROR_HANDLING_VALUES },
	{ id: GITHUB.security, source: "github", weight: 4, worthByOption: SECURITY_VALUES },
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
	} satisfies WorthByOption<typeof SENIORITY>;
}

/** The rubric for this job: RUBRIC, and seniority against the job's level. */
function buildRubric(seniority: Seniority): readonly AnalysisQuestion[] {
	return [
		...RUBRIC,
		{
			id: CV.seniority,
			source: "cv",
			weight: SENIORITY_WEIGHT,
			worthByOption: buildSeniorityValues(seniority),
		},
	];
}

/**
 * The answer sets a source holds: one for the CV and LinkedIn, one per repository read closely for
 * GitHub, and none for a GitHub with nothing read.
 */
function readAnswerSets(source: Source, reports: AnalysisReports): readonly Answers[] {
	if (source === "cv") return [reports.cv.answers];
	if (source === "linkedin") return [reports.linkedin.answers];
	return reports.github.repositories.map((repository) => repository.answers);
}

/**
 * Whether the GitHub has no repository worth reading closely. So too for none given, and a username
 * naming no user (skipped: unreadable), as neither report holds a repository.
 */
function isGithubEmpty(github: GithubReport): boolean {
	return github.repositories.length === 0;
}

/**
 * Whether the LinkedIn has nothing on it: none given, or one read with no post, or with neither a
 * position nor a school. One we could not read (skipped: unreadable) is not known to be empty.
 */
function isLinkedinEmpty(linkedin: LinkedinReport): boolean {
	if (linkedin.skipped !== null) return linkedin.skipped === "no-linkedin";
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
	const rubric = scoreRubric({
		questions: buildRubric(reports.seniority),
		read: ({ source }) => readAnswerSets(source, reports),
	});
	const flags = findFlags(reports);
	if (flags.length > 0) return { ...rubric, score: points.zero.units, flags };
	return { ...rubric, flags };
}
