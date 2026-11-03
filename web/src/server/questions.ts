"use server";

import { QuestionIdSchema } from "@xhire/common";
import {
	models,
	type QuestionFilters,
	QuestionFiltersSchema,
	type QuestionPage,
	type QuestionPatch,
} from "@xhire/db/worker";
import { notFound } from "next/navigation";

import { requireRecruiter } from "@/auth/recruiter";
import { type Solution, solutionOf } from "@/components/questions/languages";
import { type QuestionView, viewOf } from "@/server/questions/view";
import { parseId, withJob } from "@/server/scope";

/**
 * The question server actions: the library a recruiter chooses from, one question as its step
 * shows it, its solution in a language, and choosing, editing and restoring a draft's. Each is a
 * public endpoint, so each re-checks the recruiter and stays within their organization.
 */

/** A page of what the organization can choose from, its own first, as the filters narrow it. */
export async function listQuestions(filters: QuestionFilters): Promise<QuestionPage> {
	const { orgId } = await requireRecruiter();
	const parsed = QuestionFiltersSchema.safeParse(filters);
	if (!parsed.success) notFound();
	return models.questions.list(orgId, parsed.data);
}

/** Every topic, for the library's filter. */
export async function getTopics(): Promise<string[]> {
	await requireRecruiter();
	return models.questions.topics();
}

/** One of the organization's questions or ours. */
export async function getQuestion(id: string): Promise<QuestionView> {
	const { orgId } = await requireRecruiter();
	return viewOf(await models.questions.get(orgId, parseId(QuestionIdSchema, id)));
}

/** The question's solution in a language (see inLanguage); null for one without a solution. */
export async function getSolution(id: string, language: string): Promise<Solution | null> {
	const { orgId } = await requireRecruiter();
	const question = await models.questions.get(orgId, parseId(QuestionIdSchema, id));
	if (question === null) notFound();
	return solutionOf(question, language);
}

/** Sets the draft's question and returns it as chosen. */
export async function chooseQuestion(jobId: string, questionId: string): Promise<QuestionView> {
	const scope = await withJob(jobId);
	const id = parseId(QuestionIdSchema, questionId);
	const job = await models.jobs.update(scope.orgId, scope.jobId, { questionId: id });
	if (job === null) notFound();
	return viewOf(await models.questions.get(scope.orgId, id));
}

/**
 * Edits the draft's question, as the recruiter: one of ours, or one another job uses, becomes the
 * company's own copy, which the draft then uses.
 */
export async function editQuestion(jobId: string, patch: QuestionPatch): Promise<QuestionView> {
	const { orgId, userId, jobId: id } = await withJob(jobId);
	return viewOf(await models.questions.edit({ orgId, jobId: id, createdBy: userId, patch }));
}

/** Points the draft back at the question of ours its company's copy was made from. */
export async function restoreQuestion(jobId: string): Promise<QuestionView> {
	const scope = await withJob(jobId);
	return viewOf(await models.questions.restore(scope));
}
