/**
 * The version of the assessment's evaluation, which every saved evaluation records. Bump it with
 * any change to a question, an option, or what is read.
 */
export const VERSION = 1;

/**
 * The most Clef reads of a submission, its one request's text and questions together, in
 * characters. Its 64K-token context holds 64,000 × 2.3 = 147,200 at 2.3 characters a token, the
 * fewest it counts (github/criteria.ts), so 140,000 leaves room to spare. The files get what the
 * rest leaves (assessment/budget.ts); with every limit reached (20,000 characters of
 * instructions, 25 checks, 300 paths, the whole history at the cuts below), that is some 22,000,
 * a whole file still (budget.test.ts).
 */
export const CONTEXT_CHARACTERS = 140_000;

/**
 * The most of a file Clef reads, in characters, some 500 lines: a longer one is cut, as its start
 * still shows how it is built, so one file takes at most a seventh of the window.
 */
export const FILE_CHARACTERS = 20_000;

/** The most of a commit's headline, or a pull request's or issue's title, Clef reads. */
export const TITLE_CHARACTERS = 200;

/** The most of a pull request's or issue's description Clef reads. */
export const DESCRIPTION_CHARACTERS = 500;

/**
 * What a file read adds to the text around its path and contents, in characters, as GitHub
 * screening's `file` section renders it (github/state.ts): "## " 3 + "\n\n" 2 + "```\n" 4 +
 * "\n```" 4 + "\n\n" between files 2 = 15.
 */
export const FILE_OVERHEAD_CHARACTERS = 15;

/**
 * The questions Clef answers about a submission (assessment/questions.ts), each option described
 * for Clef, least signal first. Security, testing, structure, error handling, docs and commits
 * are asked with GitHub screening's options (github/criteria.ts); the report keeps Clef's
 * probability for every option.
 */

/** Whether the submission meets one of the rubric's checks. */
export const RUBRIC = {
	unclear: "Can't tell from what is shown.",
	"not-met": "Not met: missing, or wrong.",
	"partly-met": "Partly met: started, or met with clear gaps.",
	met: "Met in full.",
};

/** How clear its architecture is: how its parts are divided, and depend on each other. */
export const ARCHITECTURE = {
	unclear: "Too little code shown to tell.",
	tangled: "No clear parts: logic, data access and input or output mixed in the same places.",
	layered: "Clear parts, each with one responsibility, though some boundaries leak.",
	deliberate:
		"Clear parts with explicit boundaries and one-way dependencies: one changes without the others.",
};

/** How its pull requests carry the work. */
export const PULL_REQUESTS = {
	dumps: "One or two pull requests with all the work, or descriptions that say nothing.",
	mixed: "Some focused pull requests with clear descriptions; others large or vague.",
	focused: "Each pull request one change, its description saying what it does and why.",
};

/** How its issues plan the work. */
export const ISSUES = {
	vague: "Issues that say little: a title, or a vague wish.",
	mixed: "Some issues that say clearly what to do; others vague.",
	planned: "Issues that break the work into tasks, each saying what to do and when it is done.",
};
