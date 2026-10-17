import { z } from "zod";

/** The sources screening reads, each reported on by its own algorithm in the engine. */
export const SCREENING_SOURCES = ["linkedin", "cv", "github"] as const;

/**
 * What Clef answered, by question id: each option's probability, summing to 1.
 *   { "activity": { engaged: 0.7, expert: 0.3 }, "timeline-match": { consistent: 1 } }
 */
const AnswersSchema = z.record(z.string(), z.record(z.string(), z.number().min(0).max(1)));

/**
 * LinkedIn's findings, measured by our code, never by Clef: the profile's own dates and
 * counts, against the job and what the candidate told us.
 */
export const LINKEDIN_FLAGS = [
	"new-profile",
	"job-hopping",
	"gap",
	"silent-profile",
	"no-photo",
	"experience-mismatch",
] as const;

/** Why a LinkedIn has nothing to report: the candidate gave none, or we could not read it. */
export const LINKEDIN_SILENCES = ["no-linkedin", "unreadable"] as const;

/**
 * A finding, with the facts behind it: { from: "2021-04", to: "2022-01", months: 9 } for a
 * gap.
 */
const FlagSchema = z.strictObject({
	flag: z.enum(LINKEDIN_FLAGS),
	facts: z.record(z.string(), z.union([z.string(), z.number()])),
});

/**
 * A recommendation Clef was asked about, whole, as LinkedIn shows it, in the order asked: the
 * first is the one its `relationship-1` and `quality-1` answers are about.
 */
const RecommendationSchema = z.strictObject({
	/** Null when LinkedIn does not name them. */
	writer: z.string().nullable(),
	/** The writer's LinkedIn headline, such as "Engineering Manager at Paymob"; null when none. */
	headline: z.string().nullable(),
	/** The recommendation, in full: Clef reads it cut at 1,500 characters. */
	text: z.string(),
});

export const LinkedinReportSchema = z.strictObject({
	/** Why there is nothing to report; null when the LinkedIn was read. */
	silence: z.enum(LINKEDIN_SILENCES).nullable(),
	flags: z.array(FlagSchema),
	recommendations: z.array(RecommendationSchema),
	answers: AnswersSchema,
	/** Everything we read, exactly as Clef read it; empty when nothing was read. */
	read: z.string(),
});

export type LinkedinReport = z.infer<typeof LinkedinReportSchema>;

/**
 * Why a CV has nothing to report: its PDF does not open (broken, or locked with a password,
 * from before uploads refused them), or it is empty of text, as a scan is.
 */
export const CV_SILENCES = ["unreadable", "empty"] as const;

export const CvReportSchema = z.strictObject({
	/** Why there is nothing to report; null when the CV was read. */
	silence: z.enum(CV_SILENCES).nullable(),
	answers: AnswersSchema,
	/** Everything Clef read, the job and the CV's text; empty when nothing was read. */
	read: z.string(),
});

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

export type GithubActivity = z.infer<typeof GithubActivitySchema>;

/**
 * How far their work reached others' public repositories, least first: nothing; issues or
 * pull requests, none merged; a few pull requests merged; many merged.
 */
export const OPEN_SOURCE_LEVELS = ["none", "unmerged", "occasional", "regular"] as const;

export type OpenSourceLevel = (typeof OPEN_SOURCE_LEVELS)[number];

/**
 * How many of their commits in a repository follow Conventional Commits ("feat(api): accept
 * refunds"), least first; too-few when they made too few there to tell.
 */
export const CONVENTIONAL_LEVELS = ["too-few", "none", "some", "most", "all"] as const;

/** Their commits' format in a repository: the level, and the counts behind it. */
const ConventionalCommitsSchema = z.strictObject({
	level: z.enum(CONVENTIONAL_LEVELS),
	/** Their commits measured: merges left out. */
	commits: z.number().int().nonnegative(),
	/** Those in the format. */
	conventional: z.number().int().nonnegative(),
});

export type ConventionalCommits = z.infer<typeof ConventionalCommitsSchema>;

/** What every screening records, whatever its source. */
const base = {
	applicationId: z.uuid(),
	/** The version of the source's algorithm that wrote the report. */
	version: z.number().int().positive(),
	createdAt: z.number().int(),
};

/**
 * What screening one source of an application found: Clef's answers and what our code
 * measured, never a score. The report's shape follows the source; GitHub's joins the union
 * when it is screened.
 */
export const ScreeningSchema = z.discriminatedUnion("source", [
	z.strictObject({ ...base, source: z.literal("linkedin"), report: LinkedinReportSchema }),
	z.strictObject({ ...base, source: z.literal("cv"), report: CvReportSchema }),
]);

export type Screening = z.infer<typeof ScreeningSchema>;
