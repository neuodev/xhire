import { ApplicationIdSchema } from "@xhire/common";
import { z } from "zod";

/**
 * What candidate analysis finds (the analyses table): one report per source it reads, and the parts
 * they share with the assessment's evaluation.
 */

/** The sources analysis reads, each reported on by its own algorithm in the engine. */
export const ANALYSIS_SOURCES = ["linkedin", "cv", "github"] as const;

/**
 * What Clef answered to one question: each option's probability, summing to 1.
 *   { engaged: 0.7, expert: 0.3 }
 */
const AnswerSchema = z.record(z.string(), z.number().min(0).max(1));

/**
 * What Clef answered, by question id.
 *   { "activity": { engaged: 0.7, expert: 0.3 }, "timeline-match": { consistent: 1 } }
 */
const AnswersSchema = z.record(z.string(), AnswerSchema);

/**
 * The key, in the bucket, of the text Clef read: kept there, not in the report, as it can run to
 * hundreds of thousands of characters, in the prompts folder of the part of the application it is about:
 *   applications/<application id>/analysis/prompts/github/pick.txt
 *   applications/<application id>/assessment/prompts/evaluation.txt
 * Null when Clef was asked nothing.
 */
const PromptSchema = z
	.string()
	.regex(/^applications\/[^/]+\/(.+\/)?prompts\/.+\.txt$/u)
	.nullable();

/**
 * LinkedIn's findings, measured by our code, never by Clef: the profile's own dates and
 * counts, against the job and what the candidate told us.
 */
export const LINKEDIN_FLAGS = [
	"new-profile",
	"job-hopping",
	"gap",
	"silent-profile",
	"empty-profile",
	"no-photo",
	"experience-mismatch",
] as const;

/** Why a LinkedIn's analysis was skipped: the candidate gave none, or we could not read it. */
export const LINKEDIN_SKIP_REASONS = ["no-linkedin", "unreadable"] as const;

/**
 * A finding, with the details behind it: { from: "2021-04", to: "2022-01", months: 9 } for a
 * gap.
 */
const FlagSchema = z.strictObject({
	flag: z.enum(LINKEDIN_FLAGS),
	details: z.record(z.string(), z.union([z.string(), z.number()])),
});

/**
 * A recommendation Clef was asked about, whole, as LinkedIn shows it, in the order asked, with
 * Clef's two answers about it beside it (asked as relationship-n and quality-n, the nth
 * recommendation; migrations/0029 moved them here from the report's answers):
 *   { writer: "Omar Hassan", headline: "Engineering Manager at Paymob", text: "Ahmed is …",
 *     relationship: { "managed-directly": 0.41, senior: 0.28, … },
 *     quality: { relevant: 0.66, specific: 0.32, generic: 0.02 } }
 */
const RecommendationSchema = z.strictObject({
	/** Null when LinkedIn does not name them. */
	writer: z.string().nullable(),
	/** The writer's LinkedIn headline, such as "Engineering Manager at Paymob"; null when none. */
	headline: z.string().nullable(),
	/** The recommendation, in full: Clef reads it cut at 1,500 characters. */
	text: z.string(),
	/** Who its writer was to the candidate (RELATIONSHIPS); null when Clef did not answer. */
	relationship: AnswerSchema.nullable(),
	/** How specific it is, and how relevant to the job (QUALITY); null when Clef did not answer. */
	quality: AnswerSchema.nullable(),
});

/**
 * The ids of what Clef is asked about a LinkedIn profile as a whole, as its report's `answers` key
 * them: the engine asks them (linkedin/questions.ts), the recruiter's page and tools read them, in
 * the order declared here. Its recommendations' questions (relationship-n, quality-n) are kept
 * beside each recommendation instead.
 *   answers["timeline-match"] → { consistent: 0.9, "minor-differences": 0.1 }
 */
export const LINKEDIN_QUESTIONS = {
	timeline: "timeline-match",
	titles: "titles-match",
	activity: "activity",
	photo: "photo",
} as const;

/** What analysing a LinkedIn found. */
export const LinkedinReportSchema = z.strictObject({
	/** Why it was skipped; null when the LinkedIn was read. */
	skipped: z.enum(LINKEDIN_SKIP_REASONS).nullable(),
	flags: z.array(FlagSchema),
	recommendations: z.array(RecommendationSchema),
	/** Clef's answers about the profile as a whole: the timeline, titles, activity and photo. */
	answers: AnswersSchema,
	/** The text Clef read: the job, the profile and the CV. */
	prompt: PromptSchema,
});

/** See LinkedinReportSchema. */
export type LinkedinReport = z.infer<typeof LinkedinReportSchema>;

/**
 * Why a CV's analysis was skipped: its PDF does not open (broken, or locked with a password,
 * from before uploads refused them), or it is empty of text, as a scan is.
 */
export const CV_SKIP_REASONS = ["unreadable", "empty"] as const;

/**
 * The ids of what Clef is asked about a CV, as its report's `answers` key them: the engine asks
 * them (cv/questions.ts), the recruiter's page and tools read them, in the order declared here.
 *   answers["experience-relevance"] → { "same-role": 0.6, adjacent: 0.4 }
 */
export const CV_QUESTIONS = {
	experience: "experience",
	relevance: "experience-relevance",
	accomplishments: "accomplishments",
	growth: "growth",
	gap: "gap",
	seniority: "seniority",
} as const;

/** What analysing a CV found. */
export const CvReportSchema = z.strictObject({
	/** Why it was skipped; null when the CV was read. */
	skipped: z.enum(CV_SKIP_REASONS).nullable(),
	answers: AnswersSchema,
	/** The text Clef read: the job and the CV's text. */
	prompt: PromptSchema,
});

/** See CvReportSchema. */
export type CvReport = z.infer<typeof CvReportSchema>;

/**
 * How regularly a candidate contributes on GitHub, from their contribution calendar, least
 * first: none at all, now and then, in most months, in most weeks, on most days.
 */
export const GITHUB_ACTIVITY_LEVELS = ["none", "rare", "monthly", "weekly", "daily"] as const;

/** Their GitHub activity over a stretch of the calendar: the level, and the counts behind it. */
const GithubActivitySchema = z.strictObject({
	level: z.enum(GITHUB_ACTIVITY_LEVELS),
	/** Days with at least one contribution. */
	activeDays: z.number().int().nonnegative(),
	contributions: z.number().int().nonnegative(),
});

/** See GithubActivitySchema. */
export type GithubActivity = z.infer<typeof GithubActivitySchema>;

/**
 * How far their work reached others' public repositories, least first: nothing; issues or
 * pull requests, none merged; a few pull requests merged; many merged.
 */
export const OPEN_SOURCE_LEVELS = ["none", "unmerged", "occasional", "regular"] as const;

/** One of OPEN_SOURCE_LEVELS. */
export type OpenSourceLevel = (typeof OPEN_SOURCE_LEVELS)[number];

/**
 * How many of their commits in a repository follow Conventional Commits ("feat(api): accept
 * refunds"), least first; too-few when they made too few there to tell.
 */
export const CONVENTIONAL_LEVELS = ["too-few", "none", "some", "most", "all"] as const;

/** Their commits' format in a repository: the level, and the counts behind it. */
export const ConventionalCommitsSchema = z.strictObject({
	level: z.enum(CONVENTIONAL_LEVELS),
	/** Their commits measured: merges left out. */
	commits: z.number().int().nonnegative(),
	/** Those in the format. */
	conventional: z.number().int().nonnegative(),
});

/** See ConventionalCommitsSchema. */
export type ConventionalCommits = z.infer<typeof ConventionalCommitsSchema>;

/** Why a GitHub's analysis was skipped: the candidate gave none, or it names no user. */
export const GITHUB_SKIP_REASONS = ["no-github", "unreadable"] as const;

/** GitHub's states of a pull request, as our values. */
export const PULL_REQUEST_STATES = ["open", "closed", "merged"] as const;

/** What Clef answered, and the key of the text it read. */
export const judgement = { answers: AnswersSchema, prompt: PromptSchema };

/**
 * What a repository's whole tree says, counted by our code: its files (dependencies and build
 * output left out), how many are source, tests or docs, its CI configuration, and what bears
 * on its security. Secrets are paths only: what the files hold is never read.
 */
export const TreeSummarySchema = z.strictObject({
	files: z.number().int().nonnegative(),
	sourceFiles: z.number().int().nonnegative(),
	testFiles: z.number().int().nonnegative(),
	docsFiles: z.number().int().nonnegative(),
	ci: z.array(z.string()),
	secrets: z.array(z.string()),
	dependencyUpdates: z.boolean(),
	securityPolicy: z.boolean(),
	/** Whether GitHub cut the tree, past 100,000 entries: then the counts are a floor. */
	truncated: z.boolean(),
});

/**
 * The ids of what Clef is asked about how a repository it read closely is built, as the
 * repository's `answers` key them: the engine asks them (github/questions.ts), the recruiter's page
 * and tools read them, in the order declared here. Picking the repositories (pick-n) and the kind
 * of their pull requests (kind-n) are asked apart.
 *   answers["error-handling"] → { deliberate: 0.7, basic: 0.3 }
 */
export const REPOSITORY_QUESTIONS = {
	complexity: "complexity",
	structure: "structure",
	testing: "testing",
	docs: "docs",
	errorHandling: "error-handling",
	security: "security",
	commits: "commits",
} as const;

/** A repository Clef picked and read closely, and what it answered about how it is built. */
const GithubRepositorySchema = z.strictObject({
	name: z.string(),
	url: z.url(),
	summary: TreeSummarySchema,
	conventional: ConventionalCommitsSchema,
	/** Their commits there, in the two years before its last push. */
	commits: z.number().int().nonnegative(),
	...judgement,
});

/** A pull request they opened on someone else's public repository; its kind is in answers. */
const GithubPullRequestSchema = z.strictObject({
	title: z.string(),
	url: z.url(),
	/** "owner/name". */
	repository: z.string(),
	stars: z.number().int().nonnegative(),
	state: z.enum(PULL_REQUEST_STATES),
	createdAt: z.number().int(),
	additions: z.number().int().nonnegative(),
	deletions: z.number().int().nonnegative(),
	files: z.number().int().nonnegative(),
});

/** An issue they opened on someone else's public repository. */
const GithubIssueSchema = z.strictObject({
	title: z.string(),
	url: z.url(),
	repository: z.string(),
	createdAt: z.number().int(),
});

/**
 * Everything analysing a GitHub found. Each part is null, or empty, when the GitHub was not
 * read (skipped):
 *
 *   activity     how regularly they contribute, over the year and its last half (our code)
 *   pick         Clef's pick-n answers, one per repository in `repositories`, in that order
 *   repositories the ones picked and read closely, each with Clef's seven answers
 *   openSource   their work on others' repositories: the level and counts (our code), and
 *                Clef's kind-n answers, one per pull request in `pullRequests`, in that order
 */
export const GithubReportSchema = z.strictObject({
	skipped: z.enum(GITHUB_SKIP_REASONS).nullable(),
	activity: z
		.strictObject({ year: GithubActivitySchema, halfYear: GithubActivitySchema })
		.nullable(),
	pick: z.strictObject({ repositories: z.array(z.string()), ...judgement }).nullable(),
	repositories: z.array(GithubRepositorySchema),
	openSource: z
		.strictObject({
			level: z.enum(OPEN_SOURCE_LEVELS),
			pullRequestCount: z.number().int().nonnegative(),
			mergedCount: z.number().int().nonnegative(),
			issueCount: z.number().int().nonnegative(),
			pullRequests: z.array(GithubPullRequestSchema),
			issues: z.array(GithubIssueSchema),
			...judgement,
		})
		.nullable(),
});

/** See GithubReportSchema. */
export type GithubReport = z.infer<typeof GithubReportSchema>;

/** What every analysis records, whatever its source. */
const base = {
	applicationId: ApplicationIdSchema,
	/** The version of the source's algorithm that wrote the report. */
	version: z.number().int().positive(),
	createdAt: z.number().int(),
};

/**
 * What analysing one source of an application found: Clef's answers and what our code
 * measured, never a score. The report's shape follows the source.
 */
export const AnalysisSchema = z.discriminatedUnion("source", [
	z.strictObject({ ...base, source: z.literal("linkedin"), report: LinkedinReportSchema }),
	z.strictObject({ ...base, source: z.literal("cv"), report: CvReportSchema }),
	z.strictObject({ ...base, source: z.literal("github"), report: GithubReportSchema }),
]);

/** See AnalysisSchema. */
export type Analysis = z.infer<typeof AnalysisSchema>;

/**
 * What analysis found, by source; null for a source not analysed yet.
 *   a CV and a GitHub analysed → { cv: report, linkedin: null, github: report }
 */
export type ReportBySource = {
	/** What reading the CV found. */
	cv: CvReport | null;
	/** What reading the LinkedIn found. */
	linkedin: LinkedinReport | null;
	/** What reading the GitHub found. */
	github: GithubReport | null;
};
