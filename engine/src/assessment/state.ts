import { prompt, render, section } from "@xhire/common";

import { DESCRIPTION_CHARACTERS, FILE_CHARACTERS } from "@/assessment/criteria";
import type { Issue, PullRequest, Submission } from "@/assessment/submission";
import type { Commit } from "@/github/repository";
import { commit, day, files, tree } from "@/github/state";

/**
 * The text Clef reads about a submission (its "state"), in one request with the questions in
 * questions.ts: the assessment, its tree, the files read, then its commits, pull requests and
 * issues. The rubric is in the questions, one a check, not here.
 */

/** The take-home's instructions, as the candidate read them. */
const assessment = section({
	id: "assessment",
	title: "Assessment",
	body: `
		The take-home the candidate was given, as they read it:

		{instructions}
	`,
	variables: { instructions: render.optionalString("(none)") },
});

/** The files read, each cut at FILE_CHARACTERS, and how many were left out. */
const read = section({
	id: "files",
	title: "Files",
	body: `
		Its own files, the most important first, each cut at ${FILE_CHARACTERS} characters: the README, manifests, source, tests, then the rest; {unread} more left out for room.

		{read}
	`,
	variables: { unread: render.number(), read: files },
});

/** How many commits there are on its default branch, then the latest. */
const commitsBody = section({
	body: `
		{total} commits on its default branch; the latest, newest first, each with the lines it added and removed and the files it changed:

		{latest}
	`,
	variables: {
		total: render.number(),
		latest: render.array<Commit, string>(commit, "(none)"),
	},
});

/** The commits, under their heading. */
const commits = section({
	id: "commits",
	title: "Commits",
	body: "{commits}",
	variables: { commits: commitsBody },
});

/**
 *   ## Pull request 2: Add a sliding window
 *
 *   closed, merged, opened 2026-09-01
 *
 *   Refills per second.
 */
const pullRequest = section({
	level: 2,
	title: "Pull request {number}: {title}",
	body: `
		{state}{merged}, opened {createdAt}

		{body}
	`,
	variables: {
		number: render.number(),
		title: render.string(),
		state: render.string(),
		merged: render.boolean(", merged", ""),
		createdAt: day,
		body: render.optionalString("(no description)"),
	},
});

/** How many pull requests there are and were merged, then the latest. */
const pullRequestsBody = section({
	body: `
		{total} pull requests, {mergedCount} merged; the latest, newest first, each description cut at ${DESCRIPTION_CHARACTERS} characters:

		{latest}
	`,
	variables: {
		total: render.number(),
		mergedCount: render.number(),
		latest: render.array<PullRequest, string>(pullRequest, "(none)", "\n\n"),
	},
});

/** The pull requests, under their heading. */
const pullRequests = section({
	id: "pull-requests",
	title: "Pull requests",
	body: "{pullRequests}",
	variables: { pullRequests: pullRequestsBody },
});

/**
 *   ## Issue 1: Limit per key
 *
 *   open, opened 2026-08-30
 *
 *   Each API key gets its own bucket.
 */
const issue = section({
	level: 2,
	title: "Issue {number}: {title}",
	body: `
		{state}, opened {createdAt}

		{body}
	`,
	variables: {
		number: render.number(),
		title: render.string(),
		state: render.string(),
		createdAt: day,
		body: render.optionalString("(no description)"),
	},
});

/** How many issues there are and are closed, then the latest. */
const issuesBody = section({
	body: `
		{total} issues, {closedCount} closed; the latest, newest first, each description cut at ${DESCRIPTION_CHARACTERS} characters:

		{latest}
	`,
	variables: {
		total: render.number(),
		closedCount: render.number(),
		latest: render.array<Issue, string>(issue, "(none)", "\n\n"),
	},
});

/** The issues, under their heading. */
const issues = section({
	id: "issues",
	title: "Issues",
	body: "{issues}",
	variables: { issues: issuesBody },
});

/** The submission's text, which questions.ts's questions are about. */
export const submissionPrompt = prompt(assessment, tree, read, commits, pullRequests, issues);

/**
 * The submission's text: its own fields, then the tree's summary spread, so `files` is their count,
 * then the files read and left out spread as `read` and `unread`.
 */
export function submissionState(submission: Submission): string {
	return submissionPrompt.render({ ...submission, ...submission.summary, ...submission.files });
}
