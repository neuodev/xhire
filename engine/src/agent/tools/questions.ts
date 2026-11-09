import { type JobId, type OrgId, QuestionIdSchema } from "@xhire/common";
import { models } from "@xhire/db/node";
import { QUESTION_DIFFICULTIES, type Question, QuestionPatchSchema } from "@xhire/db/schemas";
import { z } from "zod";

import { changesOf, editedTexts, editsInput, type TextField } from "@/agent/tools/edits";
import { JobIdInput, NOT_A_DRAFT, questionView, savedJob } from "@/agent/tools/jobs";
import { AfterInput } from "@/agent/tools/pages";
import { ToolError, tool } from "@/agent/tools/tool";

/**
 * The agent's tools for a draft's coding question, the one its technical interview asks: finding
 * one in the library, a page at a time, choosing it, and editing it, as the recruiter does on the
 * draft's Question step. An edit to one of ours makes it the company's own copy
 * (models/questions/edits.ts in @xhire/db). Choosing and editing tell the model only that they
 * did it; the page shows what an edit changed (edits.ts), and get-job reads the question whole.
 */

/** How many questions a page of find-questions holds. */
const SEARCH_LIMIT = 10;

/** The fields an edit sets, as the recruiter's edits set them. */
const { shape } = QuestionPatchSchema;

/** What edit-question tells the model when the draft has no question to edit. */
const NO_QUESTION = "Only a draft with a question can be edited; choose one first.";

/** find-questions: a page of the library's questions matching a search, the company's own first. */
export const findQuestions = tool({
	name: "find-questions",
	description: `Find coding questions for a draft's technical interview in the library: ours, and the company's own, its own first. A page of ${SEARCH_LIMIT} at most, each with its id, title, difficulty and topics, and the cursor of the next page (null after the last); narrow them with words of the title, a difficulty or a topic.`,
	input: z.strictObject({
		query: z.string().trim().min(1).optional().describe('Words of the title: "two sum".'),
		difficulty: z.enum(QUESTION_DIFFICULTIES).optional(),
		topic: z.string().min(1).optional().describe('One topic, as the questions name it: "Array".'),
		after: AfterInput,
	}),
	async run({ session }, { query, difficulty, topic, after }) {
		/** Each filter left out matches any question: no words, any difficulty, any topic. */
		const filters = { query: query ?? "", difficulty: difficulty ?? null, topic: topic ?? null };
		const page = await models.questions.search({
			orgId: session.orgId,
			filters,
			limit: SEARCH_LIMIT,
			after: after ?? null,
		});
		return { output: { questions: page.items.map(questionView), next: page.next } };
	},
});

/** choose-question: makes a question from the library a draft's. */
export const chooseQuestion = tool({
	name: "choose-question",
	description:
		"Choose a coding question from find-questions for a draft's technical interview, in place of any it has; get-job reads it whole. Only drafts can change.",
	input: z.strictObject({ jobId: JobIdInput, questionId: QuestionIdSchema }),
	async run({ session }, { jobId, questionId }) {
		if ((await models.questions.get(session.orgId, questionId)) === null)
			throw new ToolError("No such question; find one with find-questions.");
		if ((await models.jobs.update(session.orgId, jobId, { questionId })) === null)
			throw new ToolError(NOT_A_DRAFT);
		return savedJob(session.orgId, jobId);
	},
});

/** A question's text fields, which edit-question takes whole or as edits. */
const QUESTION_TEXTS = ["title", "statement"] as const;

/** A question's text field, as the model is told of it and as an edit leaves it. */
const QUESTION_TEXT_FIELDS: Record<(typeof QUESTION_TEXTS)[number], TextField> = {
	title: { name: "title", schema: shape.title.unwrap() },
	statement: { name: "statement", schema: shape.statement.unwrap() },
};

/** The question the draft uses, whole; a ToolError when it has none to edit. */
async function questionOfDraft(orgId: OrgId, jobId: JobId): Promise<Question> {
	const job = await models.jobs.readOrgJob(orgId, jobId);
	if (job === null || job.questionId === null) throw new ToolError(NO_QUESTION);
	const question = await models.questions.get(orgId, job.questionId);
	if (question === null) throw new ToolError(NO_QUESTION);
	return question;
}

/**
 * edit-question: changes a draft's question, as the recruiter's own edit. The page shows what
 * changed in the title and statement (display); the model knows what it sent, and get-job reads
 * the question whole when it needs it.
 */
export const editQuestion = tool({
	name: "edit-question",
	description:
		"Edit a draft's coding question, sending only what changes. Change its title or statement with edits, each replacing text copied exactly from it; send one whole only to rewrite it. Editing one of ours makes it the company's own copy, which the draft then uses. Only a draft with a question can change; get-job reads it whole.",
	input: z.strictObject({
		jobId: JobIdInput,
		title: shape.title.describe("The title, whole."),
		statement: shape.statement.describe(
			"The whole statement candidates solve, in Markdown, its examples and constraints included, only to rewrite it; for anything less, send edits.",
		),
		edits: editsInput(QUESTION_TEXTS),
	}),
	async run({ session }, { jobId, title, statement, edits }) {
		const { orgId, userId } = session;
		const before = await questionOfDraft(orgId, jobId);
		const patch = editedTexts({
			fields: QUESTION_TEXT_FIELDS,
			before,
			whole: { title, statement },
			edits,
		});
		const edited = await models.questions.edit({ orgId, jobId, createdBy: userId, patch });
		if (edited === null) throw new ToolError(NO_QUESTION);
		return savedJob(orgId, jobId, { changes: changesOf(QUESTION_TEXTS, before, edited) });
	},
});
