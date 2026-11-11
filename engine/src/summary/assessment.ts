/**
 * What Haiku reads to summarise the assessment: the job, what our code counted of the submission, then
 * what evaluating it found (assessment/questions.ts: each rubric check, then how it is built), each
 * finding with what its answer means.
 *
 * - `assessmentSummaryInstructions`, the system prompt: every summary's rules, and the assessment's own.
 * - `renderAssessmentSummaryMessage`, the message: the job, the counts, then what Clef found.
 */
import { type ClefQuestions, check, prompt, render, section } from "@xhire/common";
import type { AssessmentReport } from "@xhire/db/schemas";

import { buildJobValues, type JobBrief, jobSection } from "@/shared/job";
import {
	buildSummarySchema,
	finding,
	identity,
	languageRules,
	listFindings,
	messageRules,
	summaryRules,
} from "@/summary/shared";

/** The assessment's own rules. */
const assessmentRules = section({
	title: "The assessment",
	body: `
		- Say first how far the submission meets the rubric's checks, then how it is built.
		- Every submission is built with AI tools: never say or guess who or what wrote the code.
	`,
});

/** What our code counted of the submission. */
const submissionStats = section({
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
});

/** What Clef found about the submission: each rubric check, then how it is built. */
const submissionFindings = section({
	title: "What the analysis found about the submission",
	body: "{findings}",
	variables: { findings: render.array(finding, "(nothing)") },
});

/**
 * The system prompt, the same for every candidate, so it is cached:
 *   # The message, # The assessment, # The summary, # Languages
 */
export const assessmentSummaryInstructions = prompt(
	identity,
	messageRules,
	assessmentRules,
	summaryRules,
	languageRules,
);

/**
 * The message:
 *   # Job, # What the analysis measured of the submission,
 *   # What the analysis found about the submission
 */
const assessmentSummaryMessage = prompt(jobSection, submissionStats, submissionFindings);

/** The schema Haiku answers in: every summary's, and the assessment's own rules. */
export const AssessmentSummarySchema = buildSummarySchema({
	ordered: check(
		"Does the summary say first how far the submission meets the rubric's checks, then how it is built?",
	),
	blameless: check("Does the summary say nothing of who or what wrote the code?"),
});

/** What our code counted of a submission, as its report keeps it. */
type SubmissionCounts = Pick<
	NonNullable<AssessmentReport["summary"]>,
	"files" | "commits" | "pullRequests" | "issues"
>;

/** Everything the message is made of, besides the job. */
export type AssessmentSummarySources = {
	/** The questions Clef was asked: each rubric check, then how it is built. */
	clefQuestions: ClefQuestions;
	/** What Clef answered. */
	clefAnswers: AssessmentReport["answers"];
	/** What our code counted of the submission. */
	counts: SubmissionCounts;
};

/**
 * The message, for this candidate and the job they applied to:
 *
 *   renderAssessmentSummaryMessage(job, { clefQuestions, clefAnswers, counts }) →
 *     # Job
 *     The job the candidate applied to. …
 *     # What the analysis measured of the submission
 *     - Files: 18 read, 0 left out for room.
 *     # What the analysis found about the submission
 *     - Does the submission meet rubric check 1, "Limits each key"? …
 *       Answer: met, 90% likely. …
 */
export function renderAssessmentSummaryMessage(
	job: JobBrief,
	{ clefQuestions, clefAnswers, counts }: AssessmentSummarySources,
): string {
	return assessmentSummaryMessage.render({
		...buildJobValues(job),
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
