import { type OrgId, searchable } from "@xhire/common";
import { models, suggest } from "@xhire/db/node";
import {
	type Assessment,
	type AssessmentPatch,
	AssessmentPatchSchema,
	type AssessmentSummary,
} from "@xhire/db/schemas";
import { z } from "zod";

import { changesOf, editedTexts, editsInput, type TextField } from "@/agent/tools/edits";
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
 * ours over (models/assessments/edits.ts in @xhire/db). Choosing returns the job with its
 * assessment whole; editing returns it without the brief, and what changed in its title and
 * brief, which the model edits by exact text rather than rewriting them whole (edits.ts).
 */

/** The most assessments a search returns. */
const SEARCH_LIMIT = 10;

/** The fields an edit sets, as the recruiter's edits set them. */
const { shape } = AssessmentPatchSchema;

/** What edit-assessment tells the model when the draft has no assessment to edit. */
const NO_ASSESSMENT = "Only a draft with an assessment can be edited; choose one first.";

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

		/** With a query: the first matches, in the library's order (the company's own first). */
		if (query !== undefined)
			return library
				.filter((assessment) => matches(assessment, query))
				.slice(0, SEARCH_LIMIT)
				.map(assessmentView);

		/** Without one: the suggested fits, in suggest's order, best first. */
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

/** An assessment's text fields, which edit-assessment takes whole or as edits. */
const ASSESSMENT_TEXTS = ["title", "instructions"] as const;

/** An assessment's text field, as the model is told of it and as an edit leaves it. */
const ASSESSMENT_TEXT_FIELDS: Record<(typeof ASSESSMENT_TEXTS)[number], TextField> = {
	title: { name: "title", schema: shape.title.unwrap() },
	instructions: { name: "brief", schema: shape.instructions.unwrap() },
};

/** edit-assessment's input: the fields it sets, its title and brief sent whole or as edits. */
const EditInput = z.strictObject({
	jobId: JobId,
	title: shape.title.describe("The title, whole."),
	instructions: shape.instructions.describe(
		"The whole brief candidates read, in Markdown, only to rewrite it; for anything less, send edits.",
	),
	edits: editsInput(ASSESSMENT_TEXTS),
	durationMinutes: shape.durationMinutes.describe(
		"The time candidates have, in minutes, as whole hours from 1 to 20: 4 hours is 240.",
	),
	rubric: shape.rubric.describe(
		"Every check we grade submissions against, in order, replacing the list. Candidates never see them; publishing needs at least one.",
	),
});

/** The assessment the draft uses, whole; a ToolError when it has none to edit. */
async function assessmentOfDraft(orgId: OrgId, jobId: string): Promise<Assessment> {
	const job = await models.jobs.get(orgId, jobId);
	if (job === null || job.assessmentId === null) throw new ToolError(NO_ASSESSMENT);
	const assessment = await models.assessments.get(orgId, job.assessmentId);
	if (assessment === null) throw new ToolError(NO_ASSESSMENT);
	return assessment;
}

/**
 * edit-assessment: changes a draft's assessment, as the recruiter's own edit. It answers with the
 * job's id and what changed in the title and brief, nothing more: the model knows what it sent,
 * and get-job reads the assessment whole when it needs it.
 */
export const editAssessment = tool({
	name: "edit-assessment",
	description:
		"Edit a draft's assessment, sending only what changes. Change its title or brief with edits, each replacing text copied exactly from it; send one whole only to rewrite it. Editing one of ours makes it the company's own copy, which the draft then uses. Only a draft with an assessment can change. Returns what changed in its title and brief, line by line; get-job reads the assessment whole.",
	input: EditInput,
	async run({ session }, { jobId, title, instructions, edits, ...rest }) {
		const { orgId, userId } = session;
		const before = await assessmentOfDraft(orgId, jobId);

		/** The fields as sent, the title and brief whole or as the edits leave them. */
		const texts = editedTexts({
			fields: ASSESSMENT_TEXT_FIELDS,
			before,
			whole: { title, instructions },
			edits,
		});
		const patch: AssessmentPatch = { ...rest, ...texts };

		const edited = await models.assessments.edit({ orgId, jobId, createdBy: userId, patch });
		if (edited === null) throw new ToolError(NO_ASSESSMENT);
		return { jobId, changes: changesOf(ASSESSMENT_TEXTS, before, edited) };
	},
});
