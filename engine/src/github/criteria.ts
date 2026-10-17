/**
 * NOTE: these criteria live in the engine for now. Move them to @xhire/common once something
 * else needs them, such as web displaying a screening's questions and options.
 */

/**
 * The version of GitHub's screening, which every saved screening records. Bump it with any
 * change to a question, an option, a level's threshold, or what is read.
 */
export const VERSION = 1;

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
 * The opening of a README Clef reads to pick repositories, in characters. Clef counts about
 * 2.3 characters a token on this text: sindresorhus's 64 repositories came to 80,000
 * characters and 34,263 input tokens, inside Clef's 64K-token context.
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
 * What kind of change a pull request to someone else's repository makes. Clef answers it for
 * each of their latest MAX_PULL_REQUESTS; the report keeps its probability for every option.
 */
export const PULL_REQUEST_KIND = {
	docs: "Documentation only: the README, guides, comments, or typos in prose.",
	maintenance:
		"Upkeep that changes no behaviour: tests, CI, dependencies, formatting or refactoring.",
	fix: "A fix: it corrects behaviour that was wrong.",
	feature: "A feature: new behaviour, or a new capability.",
};

/**
 * The most of a pull request's description Clef reads, in characters: 20 descriptions cut
 * at 1,500 come to some 13K tokens.
 */
export const PULL_REQUEST_BODY_CHARACTERS = 1_500;

/**
 * Reading a picked repository closely: what Clef reads of it. Clef counts about 2.5 characters
 * a token on code (a 12,208-character text came to 4,526 input tokens), so a repository read
 * to every cut comes to some 40K tokens, inside Clef's 64K-token context:
 *
 *   README          8,000 characters                       ~3K tokens
 *   tree            300 paths, the shallowest first        ~5K tokens
 *   manifests       3, of 3,000 characters each            ~4K tokens
 *   commits         their latest 50, bodies of 300         ~6K tokens
 *   source files    4, of 12,000 characters each           ~19K tokens
 *   test files      2, of 8,000 characters each            ~6K tokens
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
 * The questions Clef answers about a repository read closely (github/questions.ts), each
 * option described for Clef, least signal first. The report keeps Clef's probability for every
 * option.
 */

/** What kind of project it is, by the engineering it took. */
export const COMPLEXITY = {
	tutorial:
		"A tutorial follow-along or course exercise: built by following someone else's steps; says little about independent problem-solving.",
	utility:
		"A utility script or tool: small and focused on one problem; shows practical thinking and the ability to ship.",
	application: "A full application: frontend, backend, database and deployment, built end to end.",
	library:
		"A library or framework for other developers: a designed API, documentation, backward compatibility and tests.",
	infrastructure:
		"Infrastructure or systems: a distributed system, database engine, compiler or DevOps tooling, built on deep computer-science knowledge.",
};

/** How their commits build the project. */
export const COMMIT_STREAM = {
	dumps: 'A few large commits, or messages that say nothing: "update", "wip", "fix".',
	mixed: "Some focused commits with clear messages; others large or vague.",
	logical: "Small, focused steps, each message saying what changed and why.",
};

/** How well it is documented. */
export const DOCS = {
	none: "No README, or a template's left as it was.",
	minimal: "A title and a line or two.",
	usage: "What it is, and how to install, run or use it.",
	thorough: "Usage, and also its design, API, configuration or how to contribute.",
};

/** How its code is organised. */
export const STRUCTURE = {
	flat: "Everything in one folder or a few files, with no organisation.",
	loose: "Folders without a clear rule: related code scattered, unrelated code together.",
	conventional: "The standard layout of its language or framework.",
	deliberate:
		"Clear modules with boundaries of its own design, kept by tooling: linting, formatting, CI.",
};

/** How well it is tested. */
export const TESTING = {
	none: "No tests.",
	token: "A scaffold's sample test, or one or two trivial ones.",
	partial: "Tests for some core logic, with clear gaps.",
	thorough: "Most modules tested, edge cases included, and run in CI.",
};

/** How its code handles errors and failure. */
export const ERROR_HANDLING = {
	unclear: "Too little code shown to tell.",
	ignored: "The happy path only: errors unhandled or swallowed.",
	basic: "Errors caught and logged, or thrown on as they are.",
	deliberate:
		"Inputs validated, specific errors, and failure paths handled or reported with meaning.",
};

/** How its code and repository guard against attack and leaks. */
export const SECURITY = {
	unclear: "Too little code or configuration shown to tell.",
	risky:
		"Secrets or keys committed, or user input trusted: SQL or shell commands built from strings, HTML rendered unescaped, no checks where access needs them.",
	basic:
		"No obvious holes, but nothing deliberate: input passed on as it comes, defaults left as they are.",
	deliberate:
		"Inputs validated, queries parameterised, secrets read from the environment, access checked, and dependencies kept up to date.",
};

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
