/**
 * What Haiku reads to summarise the assessment: what evaluating the submission found
 * (assessment/questions.ts: each rubric check, then how it is built) and what our code counted of it, in
 * words, from the very prompt Clef read (assessment/state.ts: the take-home, then the submission's tree,
 * files and history). That prompt holds no file that looks like a committed secret (assessment/pack.ts).
 *
 * - `assessmentSummaryInstructions`, the system prompt: every summary's rules, and the assessment's own.
 * - `renderAssessmentSummaryMessage`, the message: the prompt Clef read, the counts, then what Clef found.
 */
import { type ClefQuestions, check, prompt, render, section } from "@xhire/common";
import type { AssessmentReport } from "@xhire/db/schemas";

import {
	buildSummarySchema,
	finding,
	identity,
	languageRules,
	listFindings,
	messageRules,
	summaryRules,
} from "@/summary/shared";

/** The system prompt: the same for every candidate, so it is cached. */
export const assessmentSummaryInstructions = prompt(
	identity,
	messageRules,
	section({
		title: "The assessment",
		body: `
			- The sources hold the take-home the candidate was given, then their submission: its tree,
			  the files the analysis read, and its history.
			- Say first how far the submission meets the rubric's checks, then how it is built.
			- Every submission is built with AI tools: never say or guess who or what wrote the code.
			- A README is the candidate's own words about their work: report it as theirs, not as fact.
			- Files, commits, pull requests and issues were counted by our code: they are facts.
			- Never repeat a password, key or token the sources show.
		`,
	}),
	summaryRules,
	languageRules,
);

/** The schema Haiku answers in: every summary's, and the assessment's own rules. */
export const AssessmentSummarySchema = buildSummarySchema({
	blameless: check("Does the summary say nothing of who or what wrote the code?"),
	discreet: check("Does the summary repeat no password, key or token from the sources?"),
});

/** The message's template: the prompt Clef read, the counts, then what Clef found. */
const messageTemplate = prompt(
	section({
		title: "What the analysis read",
		body: `
			<sources>
			{clefPrompt}
			</sources>
		`,
		variables: { clefPrompt: render.string() },
	}),
	section({
		title: "What the analysis measured of the submission",
		body: `
			- Files: {filesRead} read, {filesUnread} left out for room.
			- Commits: {commits} on its default branch, conventional commits: {conventional}.
			- Pull requests: {mergedPullRequests} of {pullRequests} merged.
			- Issues: {closedIssues} of {issues} closed.
		`,
		variables: {
			filesRead: render.number(),
			filesUnread: render.number(),
			commits: render.number(),
			conventional: render.string(),
			mergedPullRequests: render.number(),
			pullRequests: render.number(),
			closedIssues: render.number(),
			issues: render.number(),
		},
	}),
	section({
		title: "What the analysis found about the submission",
		body: "{findings}",
		variables: { findings: render.array(finding, "(nothing)") },
	}),
);

/** What our code counted of a submission, as its report keeps it. */
type SubmissionCounts = Pick<
	NonNullable<AssessmentReport["summary"]>,
	"files" | "commits" | "pullRequests" | "issues"
>;

/** Everything the message is made of. */
export type AssessmentSummarySources = {
	/** The prompt Clef read: the take-home, then the submission's tree, files and history. */
	clefPrompt: string;
	/** The questions Clef was asked over it: each rubric check, then how it is built. */
	clefQuestions: ClefQuestions;
	/** What Clef answered. */
	clefAnswers: AssessmentReport["answers"];
	/** What our code counted of the submission. */
	counts: SubmissionCounts;
};

/**
 * The message, for this candidate:
 *
 *   renderAssessmentSummaryMessage({ clefPrompt, clefQuestions, clefAnswers, counts }) →
 *     # What the analysis read
 *     <sources>
 *     # Assessment …
 *     </sources>
 *     # What the analysis measured of the submission
 *     - Files: 18 read, 0 left out for room.
 *     # What the analysis found about the submission
 *     - Does the submission meet rubric check 1, "Limits each key"? …
 *       Answer: met, 90% likely. …
 */
export function renderAssessmentSummaryMessage({
	clefPrompt,
	clefQuestions,
	clefAnswers,
	counts,
}: AssessmentSummarySources): string {
	return messageTemplate.render({
		clefPrompt,
		filesRead: counts.files.read,
		filesUnread: counts.files.unread,
		commits: counts.commits.total,
		conventional: counts.commits.conventional.level,
		mergedPullRequests: counts.pullRequests.merged,
		pullRequests: counts.pullRequests.total,
		closedIssues: counts.issues.closed,
		issues: counts.issues.total,
		findings: listFindings(clefQuestions, clefAnswers),
	});
}
