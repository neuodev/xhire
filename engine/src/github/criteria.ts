/**
 * NOTE: these criteria live in the engine for now. Move them to @xhire/common once something
 * else needs them, such as web displaying a screening's questions and options.
 */

/**
 * Activity is measured over the last year of the contribution calendar, and again over its
 * last half, so a recent drop shows: daily over the year, rare over the last 6 months.
 */
export const YEAR_DAYS = 365;
export const HALF_YEAR_DAYS = 182;

/**
 * The calendar is cut into weeks and months from its newest day back; a month is 30 days, and
 * a part of a week or month left at the oldest end is not counted.
 */
export const DAYS_PER_WEEK = 7;
export const DAYS_PER_MONTH = 30;

/** Daily: on average, at least this many active days a week. 5 weekdays in 7 is daily. */
export const DAILY_DAYS_PER_WEEK = 4;

/**
 * Weekly and monthly: active in at least this share of the weeks (or months), 3 of every 4.
 * Active in 39 of 52 weeks is weekly; in 38, it falls to monthly if 9 of 12 months were.
 */
export const STEADY_SHARE = 0.75;

/**
 * Open source is regular from this many pull requests merged into others' public
 * repositories, and occasional below it, from 1.
 */
export const REGULAR_MERGED_PULL_REQUESTS = 5;

/**
 * The most repositories we read: Clef picks the ones worth a closer look with one question
 * each, and takes at most 64 questions a request.
 */
export const MAX_REPOSITORIES = 64;

/**
 * The opening of a README Clef reads to pick repositories, in characters: 64 of them come to
 * some 16K tokens, well inside Clef's 64K-token context.
 */
export const README_OPENING_CHARACTERS = 1_000;

/**
 * Whether a repository is worth reading closely, worst first. Clef answers it for each
 * repository against the job; the report keeps its probability for every option.
 */
export const PICK = {
	skip: "Not worth reading: empty or nearly, a tutorial or course exercise, a copy of someone else's project, notes, dotfiles or configuration.",
	interesting:
		"Substantial work of their own, outside the job's field and stack: worth reading for how they build software.",
	relevant: "Their own work in the job's field or with its stack.",
};

/** The most repositories read closely: the ones Clef finds most worth it. */
export const MAX_PICKED = 5;

/**
 * A repository is read closely only when Clef finds it more likely worth it than not: its
 * probability of skip is under this. { skip: 0.4, relevant: 0.6 } is read; { skip: 0.5, … } is
 * not.
 */
export const PICK_THRESHOLD = 0.5;

/** The latest pull requests to others' repositories we read; the rest are only counted. */
export const MAX_PULL_REQUESTS = 20;

/** The latest issues on others' repositories we read; the rest are only counted. */
export const MAX_ISSUES = 20;

/**
 * Reading a picked repository closely: what Clef reads of it, cut so a repository comes to
 * some 30K tokens, inside Clef's 64K-token context with the job:
 *
 *   README          8,000 characters                       ~2K tokens
 *   tree            300 paths, the shallowest first        ~3K tokens
 *   manifests       3, of 3,000 characters each            ~2K tokens
 *   commits         their latest 50, bodies of 300         ~4K tokens
 *   source files    4, of 12,000 characters each           ~12K tokens
 *   test files      2, of 8,000 characters each            ~4K tokens
 */
export const README_CHARACTERS = 8_000;
export const MAX_TREE_PATHS = 300;
export const MAX_MANIFESTS = 3;
export const MANIFEST_CHARACTERS = 3_000;
export const MAX_COMMITS = 50;
export const COMMIT_BODY_CHARACTERS = 300;
export const MAX_SOURCE_SAMPLES = 4;
export const SOURCE_CHARACTERS = 12_000;
export const MAX_TEST_SAMPLES = 2;
export const TEST_CHARACTERS = 8_000;

/**
 * Their commits are read from the two years before the repository's last push, in years: a
 * project last pushed in March 2023 is read from March 2021. Reading every commit of a large
 * history is more than GitHub answers in time.
 */
export const COMMIT_WINDOW_YEARS = 2;

/**
 * A file larger than this is not sampled, in bytes: past 50 KB, a source file is more likely
 * generated or data than written by hand.
 */
export const MAX_SAMPLE_BYTES = 50_000;

/**
 * Conventional commits: measured only from this many of their commits, merges left out;
 * fewer is too few to tell.
 */
export const MIN_CONVENTIONAL_COMMITS = 5;

/**
 * The share of their commits in the Conventional Commits format for each level: some below
 * half, most from half, all from 9 in 10. 9 of 10 is all; 5 of 10 is most; 4 of 10 is some.
 */
export const CONVENTIONAL_MOST_SHARE = 0.5;
export const CONVENTIONAL_ALL_SHARE = 0.9;
