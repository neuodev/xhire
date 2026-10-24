import { searchable } from "@xhire/common";
import { models, suggest } from "@xhire/db/node";
import { AssessmentPatchSchema, type AssessmentSummary } from "@xhire/db/schemas";
import { z } from "zod";

import {
	assessmentView,
	JobId,
	NO_SUCH_JOB,
	NOT_A_DRAFT,
	readJobAndAssessment,
} from "@/agent/tools/jobs";
import { ToolError, tool } from "@/agent/tools/tool";

/**
 * The agent's tools for a draft's assessment: finding one in the library, choosing it, and
 * editing it, as the recruiter does on the draft's Assessment step, where its changes show at
 * once. An edit to one of ours makes it the company's own copy, which the recruiter can restore
 * ours over (models/assessments/edits.ts in @xhire/db). Each write returns the job with its
 * assessment.
 */

/** The most assessments a search returns. */
const SEARCH_LIMIT = 10;

/** The fields an edit sets, as the recruiter's edits set them. */
const { shape } = AssessmentPatchSchema;

/**
 * Whether every word of the query is in the assessment's title, focus, category or tags, in any
 * case or accent (see searchable): "rate LIMITER" finds "API rate limiter".
 */
function matches(assessment: AssessmentSummary, query: string): boolean {
	const { title, focus, category, tags } = assessment;
	// join() writes a missing category or tag list as nothing.
	const text = searchable([title, focus, category, tags].flat().join(" "));
	return searchable(query)
		.split(" ")
		.every((word) => text.includes(word));
}

/** find-assessments: the library's best fits for a draft, or those matching a search. */
export const findAssessments = tool({
	name: "find-assessments",
	description: `Find assessments for a draft in the library: ours, and the company's own. Without a query, the few that fit the job best, from its role, seniority and skills, best first; with one, at most ${SEARCH_LIMIT} whose title, focus, category or tags hold every word of it.`,
	input: z.strictObject({
		jobId: JobId,
		query: z.string().trim().min(1).optional().describe('Words to search for: "rate limiter".'),
	}),
	async run({ session }, { jobId, query }) {
		const [library, job] = await Promise.all([
			models.assessments.library(session.orgId),
			models.jobs.details(session.orgId, jobId),
		]);
		if (job === null) throw new ToolError(NO_SUCH_JOB);
		if (query !== undefined)
			return library
				.filter((assessment) => matches(assessment, query))
				.slice(0, SEARCH_LIMIT)
				.map(assessmentView);
		return suggest(library, job).flatMap((id) =>
			library.filter((assessment) => assessment.id === id).map(assessmentView),
		);
	},
});

/** choose-assessment: makes an assessment from the library a draft's. */
export const chooseAssessment = tool({
	name: "choose-assessment",
	description:
		"Choose an assessment from find-assessments for a draft, in place of any it has. Only drafts can change.",
	input: z.strictObject({ jobId: JobId, assessmentId: z.uuid() }),
	async run({ session }, { jobId, assessmentId }) {
		if ((await models.assessments.get(session.orgId, assessmentId)) === null)
			throw new ToolError("No such assessment; find one with find-assessments.");
		if ((await models.jobs.update(session.orgId, jobId, { assessmentId })) === null)
			throw new ToolError(NOT_A_DRAFT);
		return readJobAndAssessment(session.orgId, jobId);
	},
});

/** edit-assessment: changes a draft's assessment, as the recruiter's own edit. */
export const editAssessment = tool({
	name: "edit-assessment",
	description:
		"Edit a draft's assessment, sending only what changes. Editing one of ours makes it the company's own copy, which the draft then uses. Only a draft with an assessment can change.",
	input: z.strictObject({
		jobId: JobId,
		title: shape.title,
		instructions: shape.instructions.describe("The whole brief candidates read, in Markdown."),
		durationMinutes: shape.durationMinutes.describe("The time candidates have, in minutes."),
		rubric: shape.rubric.describe(
			"Every check we grade submissions against, in order, replacing the list. Candidates never see them; publishing needs at least one.",
		),
	}),
	async run({ session }, { jobId, ...patch }) {
		const { orgId, userId } = session;
		const edited = await models.assessments.edit({ orgId, jobId, createdBy: userId, patch });
		if (edited === null)
			throw new ToolError("Only a draft with an assessment can be edited; choose one first.");
		return readJobAndAssessment(orgId, jobId);
	},
});
