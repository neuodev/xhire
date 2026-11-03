/** Assessments for the tests, and the jobs that use them. */

import { newCuratedAssessment, newUserId } from "@test/fixtures";
import { job } from "@test/seed";
import type { AssessmentId, JobId, OrgId } from "@xhire/common";
import { Assessments } from "@/models/assessments";
import { Jobs } from "@/models/jobs";
import type { Assessment, AssessmentPatch } from "@/schemas/assessments";

const assessments = new Assessments();
const jobs = new Jobs();

/** An organization's job, by id. */
type Scope = { orgId: OrgId; jobId: JobId };

/** A curated assessment with three checks, indexed. */
export async function curated() {
	const assessment = { ...newCuratedAssessment(), rubric: ["Returns 429", "Refills", "Tests"] };
	await assessments.curated.add([assessment]);
	return assessment;
}

/** A new draft in the organization using the assessment. */
export async function draftUsing(orgId: OrgId, assessmentId: AssessmentId) {
	const draft = await jobs.create(orgId, newUserId());
	await jobs.update(orgId, draft.id, { assessmentId });
	return draft;
}

/** A complete job in the organization, published with the assessment. */
export async function publishedUsing(orgId: OrgId, assessmentId: AssessmentId) {
	const draft = await job(orgId, { publish: false });
	await jobs.update(orgId, draft.id, { assessmentId });
	await jobs.publish(orgId, draft.id);
	return draft;
}

/** An edit to the draft's assessment by a new recruiter. */
export function edit(scope: Scope, patch: AssessmentPatch): Promise<Assessment | null> {
	return assessments.edit({ ...scope, createdBy: newUserId(), patch });
}

/** The draft's assessment, made a custom one by an edit retitling it "Ours now". */
export async function customCopy(scope: Scope): Promise<Assessment> {
	const copy = await edit(scope, { title: "Ours now" });
	if (copy === null) throw new Error("the edit should have copied the assessment");
	return copy;
}
