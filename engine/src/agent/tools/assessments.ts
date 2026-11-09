import { AssessmentIdSchema, type JobId, type OrgId } from "@xhire/common";
import { type JobTerms, models } from "@xhire/db/node";
import { type Assessment, type AssessmentPatch, AssessmentPatchSchema } from "@xhire/db/schemas";
import { z } from "zod";

import { changesOf, editedTexts, editsInput, type TextField } from "@/agent/tools/edits";
import { assessmentView, JobIdInput, NO_SUCH_JOB, NOT_A_DRAFT, savedJob } from "@/agent/tools/jobs";
import { AfterInput } from "@/agent/tools/pages";
import { ToolError, tool } from "@/agent/tools/tool";

/**
 * The agent's tools for a draft's assessment: finding one in the library, choosing it, and
 * editing it, as the recruiter does on the draft's Assessment step, where its changes show at
 * once. An edit to one of ours makes it the company's own copy, which the recruiter can restore
 * ours over (models/assessments/edits.ts in @xhire/db). Choosing and editing tell the model only
 * that they did it; the page shows what an edit changed in the title and brief, which the model
 * edits by exact text rather than rewriting them whole (edits.ts).
 */

/** How many assessments a page of find-assessments holds. */
const SEARCH_LIMIT = 10;

/** The fields an edit sets, as the recruiter's edits set them. */
const { shape } = AssessmentPatchSchema;

/** What edit-assessment tells the model when the draft has no assessment to edit. */
const NO_ASSESSMENT = "Only a draft with an assessment can be edited; choose one first.";

/** find-assessments: a page of the library's best fits for a draft, or of those matching a search. */
export const findAssessments = tool({
	name: "find-assessments",
	description: `Find assessments for a draft in the library: ours, and the company's own. Without a query, the few that fit the job best, from its role, seniority and skills, best first; with one, those whose title, focus, category or tags hold every word of it. A page of ${SEARCH_LIMIT} at most, and the cursor of the next page, null after the last.`,
	input: z.strictObject({
		jobId: JobIdInput,
		query: z.string().trim().min(1).optional().describe('Words to search for: "rate limiter".'),
		after: AfterInput,
	}),
	async run({ session }, { jobId, query, after }) {
		const { orgId } = session;
		const job = await models.jobs.readOrgJobDetails(orgId, jobId);
		if (job === null) throw new ToolError(NO_SUCH_JOB);

		const page = await found({ orgId, job, query, after: after ?? null });
		return { output: { assessments: page.items.map(assessmentView), next: page.next } };
	},
});

/**
 * A page of what find-assessments finds, from the cursor: with a query, the database's matches,
 * the company's own first; without one, its ranking of those that fit the job, best first.
 */
function found({
	orgId,
	job,
	query,
	after,
}: {
	orgId: OrgId;
	job: JobTerms;
	query: string | undefined;
	after: string | null;
}) {
	if (query === undefined)
		return models.assessments.listSuggested({ orgId, job, limit: SEARCH_LIMIT, after });
	return models.assessments.searchLibrary({ orgId, query, limit: SEARCH_LIMIT, after });
}

/** choose-assessment: makes an assessment from the library a draft's. */
export const chooseAssessment = tool({
	name: "choose-assessment",
	description:
		"Choose an assessment from find-assessments for a draft, in place of any it has. Only drafts can change.",
	input: z.strictObject({ jobId: JobIdInput, assessmentId: AssessmentIdSchema }),
	async run({ session }, { jobId, assessmentId }) {
		if ((await models.assessments.readOrgAssessment(session.orgId, assessmentId)) === null)
			throw new ToolError("No such assessment; find one with find-assessments.");
		if ((await models.jobs.update(session.orgId, jobId, { assessmentId })) === null)
			throw new ToolError(NOT_A_DRAFT);
		return savedJob(session.orgId, jobId);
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
	jobId: JobIdInput,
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
async function assessmentOfDraft(orgId: OrgId, jobId: JobId): Promise<Assessment> {
	const job = await models.jobs.readOrgJob(orgId, jobId);
	if (job === null || job.assessmentId === null) throw new ToolError(NO_ASSESSMENT);
	const assessment = await models.assessments.readOrgAssessment(orgId, job.assessmentId);
	if (assessment === null) throw new ToolError(NO_ASSESSMENT);
	return assessment;
}

/**
 * edit-assessment: changes a draft's assessment, as the recruiter's own edit. The page shows what
 * changed in the title and brief (display); the model knows what it sent, and get-job reads the
 * assessment whole when it needs it.
 */
export const editAssessment = tool({
	name: "edit-assessment",
	description:
		"Edit a draft's assessment, sending only what changes. Change its title or brief with edits, each replacing text copied exactly from it; send one whole only to rewrite it. Editing one of ours makes it the company's own copy, which the draft then uses. Only a draft with an assessment can change; get-job reads it whole.",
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
		return savedJob(orgId, jobId, { changes: changesOf(ASSESSMENT_TEXTS, before, edited) });
	},
});
