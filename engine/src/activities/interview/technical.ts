import { ApplicationFailure, heartbeat } from "@temporalio/activity";
import type { InterviewId } from "@xhire/common";
import { models } from "@xhire/db/node";

import type { Applicant } from "@/activities/application";
import { readArchivedPlanFiles } from "@/activities/assessment";
import { received, send } from "@/clients/anthropic";
import { putObject } from "@/clients/r2";
import type { FileText } from "@/github/repository";
import type { Feedback, Plan, ReviewedPlan, StoredPlan } from "@/interview/technical/plan";
import { renderPlanMessage } from "@/interview/technical/prompt";
import { buildPlanRequest, PLAN_FORMAT, readPlanAnswer } from "@/interview/technical/request";
import type { Asked } from "@/shared/attempts";
import { schemaKey } from "@/shared/prompts";

/**
 * The technical interview's activities, each one step of inviting the candidate, and each safe to
 * retry (workflows/application/technical.ts): reading what the assessment review's plan is written
 * from, storing the text Sonnet reads, asking Sonnet, collecting a batched answer, storing the plan,
 * and emailing the invitation. Saving, ending and expiring the interview are the screening
 * interview's own (activities/interview).
 *
 *   readTechnicalPlanSources → storeTechnicalPlanPrompt → askForTechnicalPlan ─┬─ answered (development)
 *                                                                              └─ batched → collectTechnicalPlan
 *                            → storeTechnicalPlan
 *
 * An answer comes back read and reviewed against the files Sonnet read: the workflow keeps a plan
 * that breaks no rule, and asks again otherwise.
 */

/** How the text Sonnet read, and the plan, are stored. */
const TEXT_TYPE = "text/plain; charset=utf-8";
const JSON_TYPE = "application/json";

/** The indent the stored schema and request are written with, for a person to read them. */
const JSON_INDENT = 2;

const encoder = new TextEncoder();

/** What the plan is written from: the text Sonnet reads, and the files its anchors are checked by. */
export type TechnicalPlanSources = { message: string; files: FileText[] };

/**
 * The text Sonnet writes the plan from (interview/technical/prompt.ts): the job, the assessment's
 * instructions and the repository's HEAD, never Clef's evaluation. Null when the archive holds no
 * repository. An application with no assessment assigned fails without retry. Reads only, so a retry
 * reads again.
 */
export async function readTechnicalPlanSources(
	applicant: Applicant,
): Promise<TechnicalPlanSources | null> {
	const [grading, files] = await Promise.all([
		models.assessments.submissions.grading(applicant.applicationId),
		readArchivedPlanFiles(applicant.applicationId),
	]);
	if (grading === null)
		throw ApplicationFailure.nonRetryable(
			`Application ${applicant.applicationId} has no assessment assigned`,
			"AssessmentNotAssigned",
		);
	if (files === null) return null;
	const message = renderPlanMessage({
		brief: applicant.brief,
		assessment: grading.instructions,
		repository: files,
	});
	return { message, files };
}

/**
 * Keeps the text Sonnet reads in the bucket, under the key the workflow names, and the JSON schema
 * it answers in next to it (shared/prompts.ts, `schemaKey`).
 */
export async function storeTechnicalPlanPrompt({
	key,
	text,
}: {
	key: string;
	text: string;
}): Promise<void> {
	const schema = JSON.stringify(PLAN_FORMAT.schema, null, JSON_INDENT);
	await Promise.all([
		putObject({ key, bytes: encoder.encode(text), contentType: TEXT_TYPE }),
		putObject({ key: schemaKey(key), bytes: encoder.encode(schema), contentType: JSON_TYPE }),
	]);
}

/**
 * Asks Sonnet for the plan, from `message`, as config.anthropic's mode says (clients/anthropic.ts):
 * in development the answer comes back read and reviewed against `files`; in production the request
 * goes in a batch, which collectTechnicalPlan collects. `interviewId` names the request in its batch.
 * The whole request is kept under `requestKey` first, one per attempt, so a request Claude refuses is
 * kept for debugging too.
 */
export async function askForTechnicalPlan({
	interviewId,
	message,
	feedback,
	requestKey,
	files,
}: {
	/** Names the request in its batch. */
	interviewId: InterviewId;
	/** The text Sonnet writes the plan from. */
	message: string;
	/** The last plan and the rules it broke; null the first time. */
	feedback: Feedback;
	/** Where to keep the request: prompts/<application>/interviews/<id>/plan-attempt-<n>.request.json. */
	requestKey: string;
	/** The files Sonnet read, which the plan's lines are checked against. */
	files: readonly FileText[];
}): Promise<Asked<Plan>> {
	const request = buildPlanRequest(message, feedback);

	/** Kept before it is sent, so a request Claude refuses is kept as well. */
	const kept = JSON.stringify(request, null, JSON_INDENT);
	await putObject({ key: requestKey, bytes: encoder.encode(kept), contentType: JSON_TYPE });
	/** Each event Sonnet streams is a heartbeat, so a slow answer runs on and a stalled one stops. */
	const sent = await send({ id: interviewId, request, see: () => heartbeat() });
	if (sent.kind === "batched") return sent;
	return { kind: "answered", reviewed: readPlanAnswer(sent.message, files) };
}

/**
 * The batched answer, read and reviewed against `files`, once its batch has ended. Throws the
 * retryable BatchPending while the batch runs: the activity's retry policy is the poll.
 */
export async function collectTechnicalPlan({
	batchId,
	files,
}: {
	/** The batch the request went in. */
	batchId: string;
	/** The files Sonnet read, which the plan's lines are checked against. */
	files: readonly FileText[];
}): Promise<ReviewedPlan> {
	return readPlanAnswer(await received(batchId), files);
}

/** Keeps the plan in the bucket, under the key the workflow names. */
export async function storeTechnicalPlan({
	key,
	plan,
}: {
	key: string;
	plan: StoredPlan;
}): Promise<void> {
	await putObject({ key, bytes: encoder.encode(JSON.stringify(plan)), contentType: JSON_TYPE });
}
