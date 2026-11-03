/** Drafts and jobs asking questions, and edits to them, for the tests. */

import { newUserId } from "@test/fixtures";
import { job } from "@test/seed";
import type { OrgId, QuestionId } from "@xhire/common";

import type { JobScope } from "@/models/drafts";
import { Jobs } from "@/models/jobs";
import { Questions } from "@/models/questions";
import type { Question, QuestionPatch } from "@/schemas/questions";

const jobs = new Jobs();
const questions = new Questions();

/** A new draft in the organization asking the question. */
export async function draftAsking(orgId: OrgId, questionId: QuestionId) {
	const draft = await jobs.create(orgId, newUserId());
	await jobs.update(orgId, draft.id, { questionId });
	return draft;
}

/** A complete job in the organization, published asking the question. */
export async function publishedAsking(orgId: OrgId, questionId: QuestionId) {
	const draft = await job(orgId, { publish: false });
	await jobs.update(orgId, draft.id, { questionId });
	await jobs.publish(orgId, draft.id);
	return draft;
}

/** An edit to the draft's question by a new recruiter. */
export function edit(scope: JobScope, patch: QuestionPatch): Promise<Question | null> {
	return questions.edit({ ...scope, createdBy: newUserId(), patch });
}

/** The draft's question, made the company's own by an edit retitling it "Ours now". */
export async function companyCopy(scope: JobScope): Promise<Question> {
	const copy = await edit(scope, { title: "Ours now" });
	if (copy === null) throw new Error("the edit should have copied the question");
	return copy;
}
