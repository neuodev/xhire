import type { Commit, FileText, TreeFacts } from "@/github/repository";

/**
 * What we read of a submission, from its archive (assessments/<application>/) and the job's
 * assessment, for Clef to evaluate. Plain data: the activity reads into these, the workflow
 * passes them on. Every cut is in assessment/criteria.ts.
 */

/** An issue of the submitted repository, its description cut. */
export type Issue = {
	number: number;
	title: string;
	body: string | null;
	state: "open" | "closed";
	createdAt: number;
};

/** A pull request of the submitted repository, its description cut. */
export type PullRequest = Issue & { merged: boolean };

/** A submission as Clef evaluates it: the assessment, the repository, and its history. */
export type Submission = {
	/** The task the candidate read, in Markdown; null when unset. */
	instructions: string | null;
	/** The checks it is graded against, in order. */
	rubric: string[];
	/** Its own files' paths, the shallowest first, at most MAX_TREE_PATHS. */
	paths: string[];
	/** What its whole tree says of how it is kept (github/tree.ts). */
	facts: TreeFacts;
	/** The files Clef reads, the most important first, each whole. */
	files: FileText[];
	/** How many readable files were left out, as the window holds no more. */
	unread: number;
	/** The latest commits on its default branch, at most MAX_COMMITS. */
	commits: Commit[];
	/** All the commits on its default branch. */
	commitCount: number;
	/** The latest pull requests, at most MAX_PULL_REQUESTS. */
	pullRequests: PullRequest[];
	/** All its pull requests, and how many of them were merged. */
	pullRequestCount: number;
	mergedCount: number;
	/** The latest issues, at most MAX_ISSUES. */
	issues: Issue[];
	/** All its issues, and how many of them are closed. */
	issueCount: number;
	closedCount: number;
};
