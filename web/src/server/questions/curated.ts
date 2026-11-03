"use server";

import { QuestionIdSchema } from "@xhire/common";
import {
	type CuratedQuestion,
	CuratedQuestionPatchSchema,
	type CuratedQuestionPublishResult,
} from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";

import { requireManagement } from "@/auth/management";
import { found, parseId } from "@/server/scope";

/**
 * Management's actions on our technical questions, from /admin/questions, as server/curated.ts
 * does for our assessments: each checks the caller is in management and parses what it is sent;
 * one of ours that does not exist (deleted in another tab) is a 404.
 */

/** One of ours without its solution, as its editor opens; the solution loads on its own. */
export type CuratedQuestionView = Omit<CuratedQuestion, "solution">;

/** The question of ours an action was sent; not found for an id that is not one. */
function questionIdOf(id: string) {
	return parseId(QuestionIdSchema, id);
}

/** The question without its solution. */
function viewOf({ solution, ...view }: CuratedQuestion): CuratedQuestionView {
	return view;
}

/** Starts a custom draft of ours with the patch: a new question's first save. */
export async function createCuratedQuestion(patch: unknown): Promise<CuratedQuestionView> {
	await requireManagement();
	return viewOf(await models.questions.curated.create(CuratedQuestionPatchSchema.parse(patch)));
}

/**
 * Saves an edit to one of ours, live at once on a published one. A 404 too for an edit emptying a
 * published one's text, which its editor never sends.
 */
export async function updateCuratedQuestion({
	id,
	patch,
}: {
	id: string;
	patch: unknown;
}): Promise<CuratedQuestionView> {
	await requireManagement();
	const patched = CuratedQuestionPatchSchema.parse(patch);
	return viewOf(found(await models.questions.curated.update(questionIdOf(id), patched)));
}

/** Publishing one of ours: done, the question without its solution, or what it lacks. */
export type CuratedQuestionPublished =
	| { published: true; question: CuratedQuestionView }
	| Extract<CuratedQuestionPublishResult, { published: false }>;

/** Publishes a draft of ours, or says what it lacks. */
export async function publishCuratedQuestion(id: string): Promise<CuratedQuestionPublished> {
	await requireManagement();
	const result = found(await models.questions.curated.publish(questionIdOf(id)));
	if (!result.published) return result;
	return { published: true, question: viewOf(result.question) };
}

/** Takes one of ours back to a draft; the jobs using it keep it. */
export async function unpublishCuratedQuestion(id: string): Promise<CuratedQuestionView> {
	await requireManagement();
	return viewOf(found(await models.questions.curated.unpublish(questionIdOf(id))));
}

/** Deletes a draft of ours that nothing uses; false when a job started using it since. */
export async function removeCuratedQuestion(id: string): Promise<boolean> {
	await requireManagement();
	return models.questions.curated.remove(questionIdOf(id));
}

/** One of ours' solution, Markdown in every language it has; null for none. */
export async function getCuratedSolution(id: string): Promise<string | null> {
	await requireManagement();
	return found(await models.questions.curated.get(questionIdOf(id))).solution;
}
