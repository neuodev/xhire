import type { Commit, FileText, TreeSummary } from "@/github/repository";

/**
 * What we read of a submission, from its archive (applications/<application>/assessment/) and
 * the job's assessment, for Clef to evaluate. Plain data: the activity reads into these, the
 * workflow passes them on. Every cut is in assessment/criteria.ts.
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
	summary: TreeSummary;
	/** Its files: those Clef reads, and how many it left out. */
	files: {
		/** The files Clef reads, the most important first, each whole. */
		read: FileText[];
		/** How many readable files were left out, as the window holds no more. */
		unread: number;
	};
	/** Its commits: the latest, and how many there are. */
	commits: {
		/** The latest on its default branch, at most MAX_COMMITS. */
		latest: Commit[];
		/** All of them on its default branch. */
		total: number;
	};
	/** Its pull requests: the latest, and how many there are and were merged. */
	pullRequests: {
		/** The latest, at most MAX_PULL_REQUESTS. */
		latest: PullRequest[];
		/** All of them, and how many were merged. */
		total: number;
		mergedCount: number;
	};
	/** Its issues: the latest, and how many there are and are closed. */
	issues: {
		/** The latest, at most MAX_ISSUES. */
		latest: Issue[];
		/** All of them, and how many are closed. */
		total: number;
		closedCount: number;
	};
};
