import { choice, each, questions, render, when } from "@xhire/common";
import { SUBMISSION_QUESTIONS } from "@xhire/db/schemas";

import { ARCHITECTURE, ISSUES, PULL_REQUESTS, RUBRIC } from "@/assessment/criteria";
import { submissionPrompt } from "@/assessment/state";
import type { Submission } from "@/assessment/submission";
import {
	COMMIT_STREAM,
	DOCS,
	ERROR_HANDLING,
	SECURITY,
	STRUCTURE,
	TESTING,
} from "@/github/criteria";

/**
 * The questions Clef answers about a submission, over the text state.ts builds: one a rubric
 * check (rubric-1, rubric-2, …), then its security, testing, structure, error handling, docs and
 * architecture, then its commits, pull requests and issues, each asked only when there is some.
 * At most 25 checks and 9 questions, under Clef's 64 a request.
 */

/** One question a rubric check, judged from everything its text holds. */
const check = each(
	"rubric",
	choice({
		id: "rubric-{n}",
		instructions:
			'Does the submission meet rubric check {n}, "{item}"? Judge from the assessment (@assessment), its tree (@tree), its files (@files) and its history (@commits, @pull-requests, @issues).',
		variables: { n: render.number(), item: render.string() },
		options: RUBRIC,
	}),
);

/** How well its code and setup guard against attack and leaks. */
const security = choice({
	id: SUBMISSION_QUESTIONS.security,
	instructions:
		"How well do the submission's code and setup guard against attack and leaks: its files (@files), files that look like committed secrets, and how its dependencies are kept up to date (@tree)?",
	options: SECURITY,
});

/** How well it is tested. */
const testing = choice({
	id: SUBMISSION_QUESTIONS.testing,
	instructions:
		"How well is the submission tested, from its test files (@files), and the counts and CI in its tree (@tree)?",
	options: TESTING,
});

/** How its code is organised. */
const structure = choice({
	id: SUBMISSION_QUESTIONS.structure,
	instructions:
		"How is the submission's code organised, from its tree (@tree), manifests and tooling (@files)?",
	options: STRUCTURE,
});

/** How its code handles errors and failure. */
const errorHandling = choice({
	id: SUBMISSION_QUESTIONS.errorHandling,
	instructions:
		"In the submission's source files (@files), how does the code handle errors and failure?",
	options: ERROR_HANDLING,
});

/** How well it is documented. */
const docs = choice({
	id: SUBMISSION_QUESTIONS.docs,
	instructions:
		"How well is the submission documented, in its README and any other docs among its files (@files) and tree (@tree)?",
	options: DOCS,
});

/** How clear its architecture is. */
const architecture = choice({
	id: SUBMISSION_QUESTIONS.architecture,
	instructions:
		"How clear is the submission's architecture: how its parts are divided, what each is responsible for, and how they depend on each other, from its tree (@tree) and files (@files)?",
	options: ARCHITECTURE,
});

/** How its commits build it. */
const commits = choice({
	id: SUBMISSION_QUESTIONS.commits,
	instructions:
		"How do the candidate's commits (@commits) build the submission: their size, and what their messages say?",
	options: COMMIT_STREAM,
});

/** How its pull requests carry the work. */
const pullRequests = choice({
	id: SUBMISSION_QUESTIONS.pullRequests,
	instructions:
		"How do the submission's pull requests (@pull-requests) carry the work: their size, and what their descriptions say?",
	options: PULL_REQUESTS,
});

/** How its issues plan the work. */
const issues = choice({
	id: SUBMISSION_QUESTIONS.issues,
	instructions:
		"How do the submission's issues (@issues) plan the work: what each asks for, and how clearly?",
	options: ISSUES,
});

/** Whether there are commits to judge. */
const hasCommits = ({ commits }: Pick<Submission, "commits">) => commits.latest.length > 0;

/** Whether there are pull requests to judge. */
const hasPullRequests = ({ pullRequests }: Pick<Submission, "pullRequests">) =>
	pullRequests.latest.length > 0;

/** Whether there are issues to judge. */
const hasIssues = ({ issues }: Pick<Submission, "issues">) => issues.latest.length > 0;

/** The submission's questions: QUESTIONS.render(submission). */
export const QUESTIONS = questions(
	check,
	security,
	testing,
	structure,
	errorHandling,
	docs,
	architecture,
	when(hasCommits, commits),
	when(hasPullRequests, pullRequests),
	when(hasIssues, issues),
).about(submissionPrompt);
