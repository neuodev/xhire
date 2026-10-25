import { applyEdits, type EditFailure, type OrgId, searchable, type TextEdit } from "@xhire/common";
import { models, suggest } from "@xhire/db/node";
import {
	type AssessmentPatch,
	AssessmentPatchSchema,
	type AssessmentSummary,
	MAX_INSTRUCTIONS_LENGTH,
} from "@xhire/db/schemas";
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
 * ours over (models/assessments/edits.ts in @xhire/db). Choosing returns the job with its
 * assessment whole; editing returns it without the brief, which the model changes by exact-text
 * edits rather than rewriting it whole.
 */

/** The most assessments a search returns. */
const SEARCH_LIMIT = 10;

/** The fields an edit sets, as the recruiter's edits set them. */
const { shape } = AssessmentPatchSchema;

/** What edit-assessment tells the model when the draft has no assessment to edit. */
const NO_ASSESSMENT = "Only a draft with an assessment can be edited; choose one first.";

/** What the model is told when its nth edit to the brief does not apply, by why. */
const EDIT_FAILURES: Record<EditFailure, (n: number) => string> = {
	"not-found": (n) =>
		`Edit ${n}'s oldText is not in the brief (after the edits before it), so nothing was saved. Read the brief with get-job and copy the text exactly.`,
	repeated: (n) =>
		`Edit ${n}'s oldText occurs more than once in the brief, so nothing was saved. Add the text around it until it occurs once.`,
};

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

/** One change to the brief, as Claude's own text editor makes them: exact text, and its replacement. */
const BriefEdit = z.strictObject({
	oldText: z
		.string()
		.min(1)
		.describe("Text copied exactly from the brief, with enough around it to occur only once."),
	newText: z.string().describe("The text that replaces it; empty to delete it."),
});

/** edit-assessment's input: the fields it sets, with the brief sent whole or as edits. */
const EditInput = z.strictObject({
	jobId: JobId,
	title: shape.title,
	instructions: shape.instructions.describe(
		"The whole brief candidates read, in Markdown, only to rewrite it; for anything less, send edits.",
	),
	edits: z
		.array(BriefEdit)
		.min(1)
		.optional()
		.describe(
			"Changes to the brief, made in order, each to the brief as the ones before it left it. All of them are saved, or none.",
		),
	durationMinutes: shape.durationMinutes.describe(
		"The time candidates have, in minutes, as whole hours from 1 to 20: 4 hours is 240.",
	),
	rubric: shape.rubric.describe(
		"Every check we grade submissions against, in order, replacing the list. Candidates never see them; publishing needs at least one.",
	),
});

/**
 * The brief of the draft's assessment, for edits to change; a ToolError when the draft has no
 * assessment, or its assessment no brief yet (a company's own, made from scratch).
 */
async function briefOf(orgId: OrgId, jobId: string): Promise<string> {
	const job = await models.jobs.get(orgId, jobId);
	if (job === null || job.assessmentId === null) throw new ToolError(NO_ASSESSMENT);
	const assessment = await models.assessments.get(orgId, job.assessmentId);
	if (assessment === null) throw new ToolError(NO_ASSESSMENT);
	if (assessment.instructions === null)
		throw new ToolError("The assessment has no brief yet; write it whole as instructions.");
	return assessment.instructions;
}

/**
 * The brief the edits leave; a ToolError naming the first edit that does not apply, or saying the
 * brief they leave is empty or too long, as the recruiter's own edits could not save it either.
 */
function editedBrief(brief: string, edits: readonly TextEdit[]): string {
	const result = applyEdits(brief, edits);
	if (!result.applied) throw new ToolError(EDIT_FAILURES[result.reason](result.index + 1));
	if (!shape.instructions.safeParse(result.text).success)
		throw new ToolError(
			`These edits leave the brief empty or over ${MAX_INSTRUCTIONS_LENGTH} characters, so nothing was saved.`,
		);
	return result.text;
}

/**
 * The patch an edit-assessment call saves: its fields as sent, and with edits, the brief they
 * leave. A ToolError, saving nothing, when it sends the brief both whole and as edits, or the
 * edits do not apply.
 *   brief "Limit each client to 10 requests a second.", edits [{ oldText: "10", newText: "20" }]
 *   → { instructions: "Limit each client to 20 requests a second." }
 */
async function patchOf(
	orgId: OrgId,
	{ jobId, edits, ...patch }: z.infer<typeof EditInput>,
): Promise<AssessmentPatch> {
	if (edits === undefined) return patch;
	if (patch.instructions !== undefined)
		throw new ToolError("Send the brief whole as instructions, or as edits, not both.");
	return { ...patch, instructions: editedBrief(await briefOf(orgId, jobId), edits) };
}

/**
 * The job as saved after an edit, and its assessment without the brief: the model knows what it
 * changed, and get-job reads the brief whole, so an edit adds no copy of it to the conversation.
 */
async function readEdited(orgId: OrgId, jobId: string) {
	const { job, assessment } = await readJobAndAssessment(orgId, jobId);
	if (assessment === null) return { job, assessment };
	const { instructions: _, ...rest } = assessment;
	return { job, assessment: rest };
}

/** edit-assessment: changes a draft's assessment, as the recruiter's own edit. */
export const editAssessment = tool({
	name: "edit-assessment",
	description:
		"Edit a draft's assessment, sending only what changes. Change the brief with edits, each replacing text copied exactly from it; send instructions only to rewrite it whole. Editing one of ours makes it the company's own copy, which the draft then uses. Only a draft with an assessment can change. Returns the assessment without its brief; get-job reads it whole.",
	input: EditInput,
	async run({ session }, input) {
		const { orgId, userId } = session;
		const { jobId } = input;
		const patch = await patchOf(orgId, input);
		const edited = await models.assessments.edit({ orgId, jobId, createdBy: userId, patch });
		if (edited === null) throw new ToolError(NO_ASSESSMENT);
		return readEdited(orgId, jobId);
	},
});
