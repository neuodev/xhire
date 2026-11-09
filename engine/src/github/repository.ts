/**
 * What we read of a repository Clef picked (github/questions.ts, `picked`): its files' tree,
 * its README and manifests, a sample of its source and test files, and the candidate's own
 * commits. Plain data: the activity reads into these, the workflow passes them on, and the
 * questions and levels read them. No zod here, so the workflow bundle stays small. Every cut is
 * in github/criteria.ts.
 */

/** A file we read, its text cut. */
export type FileText = {
	path: string;
	text: string;
	/** Its whole size, before the cut. */
	bytes: number;
};

/** One of the candidate's commits on the default branch. */
export type Commit = {
	/** Its message's first line: "feat(api): accept refunds". */
	headline: string;
	/** The rest of its message, cut; null when there is none. */
	body: string | null;
	committedAt: number;
	additions: number;
	deletions: number;
	/** Files it changed; null when GitHub could not count them. */
	changedFileCount: number | null;
};

/**
 * What the whole tree says of how the repository is kept, counted before any cut: its files
 * (dependencies and build output left out), how many are source, tests or docs, its CI
 * configuration's paths, and what bears on its security.
 */
export type TreeSummary = {
	files: number;
	sourceFiles: number;
	testFiles: number;
	docsFiles: number;
	ci: string[];
	/** Paths of files that look like committed secrets: .env, *.pem, id_rsa, … */
	secrets: string[];
	/** Whether Dependabot or Renovate keeps its dependencies up to date. */
	dependencyUpdates: boolean;
	/** Whether it has a SECURITY.md: how to report a vulnerability. */
	securityPolicy: boolean;
	/** Whether GitHub cut the tree itself, past 100,000 entries: then the counts are a floor. */
	truncated: boolean;
};

export type RepositoryCode = {
	name: string;
	/** Its files' paths, the shallowest first, at most MAX_TREE_PATHS. */
	paths: string[];
	summary: TreeSummary;
	/** Its README at the root, whatever its case or extension; null without one. */
	readme: FileText | null;
	/** What it is built with, at its root: package.json, go.mod, Cargo.toml, … */
	manifests: FileText[];
	/** Its largest source files, one a folder, tests left out. */
	sources: FileText[];
	/** Its largest test files, one a folder. */
	tests: FileText[];
	/**
	 * The candidate's commits on its default branch, in the COMMIT_WINDOW_YEARS before its last
	 * push, the latest first, at most MAX_COMMITS.
	 */
	commits: Commit[];
	/** All of the candidate's commits in that window. */
	commitCount: number;
};
