import { gunzipSync } from "node:zlib";
import { ApplicationFailure, heartbeat } from "@temporalio/activity";
import {
	type ApplicationId,
	type ClaudeBatchId,
	type InterviewId,
	readTarball,
	storage,
} from "@xhire/common";
import { type InterviewSection, type InterviewSession, models } from "@xhire/db/node";

import { type Applicant, loadApplication } from "@/activities/application";
import { readArchivedPlanFiles } from "@/activities/assessment";
import { collectBatchAnswer, sendToClaude } from "@/clients/anthropic";
import { getObject, putObject } from "@/clients/r2";
import type { FileText } from "@/github/repository";
import type { Asked } from "@/interview/attempts";
import type { Feedback, Plan, PlanAnswer, StoredPlan } from "@/interview/technical/plan";
import { renderPlanMessage } from "@/interview/technical/prompt";
import { renderCodingQuestions, renderReviewQuestions } from "@/interview/technical/questions";
import { buildPlanRequest, PLAN_FORMAT, readPlanAnswer } from "@/interview/technical/request";
import {
	canJudgeCoding,
	canJudgeReview,
	renderCodingState,
	renderReviewState,
	type TechnicalEvidence,
} from "@/interview/technical/state";
import { type Halves, splitAtHandover, splitCalls } from "@/interview/transcript";
import { type Judgement, judge } from "@/shared/judge";

/**
 * The technical interview's activities, each one step of inviting the candidate or of evaluating the
 * interview once it is over, and each safe to retry (workflows/application/technical.ts). Saving, ending
 * and expiring the interview, and saving its evaluation, are the screening interview's own
 * (activities/interview).
 *
 * Inviting: reading what the assessment review's plan is written from, storing the text Sonnet reads,
 * asking Sonnet, collecting a batched answer, storing the plan, and emailing the invitation.
 *
 *   readTechnicalPlanSources → storeTechnicalPlanPrompt → askForTechnicalPlan ─┬─ answered (development)
 *                                                                              └─ batched → collectTechnicalPlan
 *                            → storeTechnicalPlan
 *
 * An answer comes back read and reviewed against the files Sonnet read: the workflow keeps a plan
 * that breaks no rule, and asks again otherwise.
 *
 * Evaluating (docs/interview/technical/evaluation.md): reading what the call left, then asking Clef about
 * each half. Reading and asking again change nothing. engine/scripts/technical.ts runs both alone, to read
 * over real interviews.
 *
 *   readTechnicalEvidence → judgeTechnical: the review, and the coding question
 */

/** How the text Sonnet read is stored. */
const TEXT_TYPE = "text/plain; charset=utf-8";

/** How the plan, its schema and its request are stored. */
const JSON_TYPE = "application/json";

/** The indent the stored schema and request are written with, for a person to read them. */
const JSON_INDENT = 2;

/** Turns the texts stored in the bucket into UTF-8 bytes. */
const encoder = new TextEncoder();

/** Turns the bucket's bytes back into text: a call's transcript, a repository's file. */
const decoder = new TextDecoder();

/** What the plan is written from: the text Sonnet reads, and the files its anchors are checked by. */
export type TechnicalPlanSources = {
	/** The text Sonnet reads. */
	message: string;
	/** The files it holds, which the plan's anchors are checked against. */
	files: FileText[];
};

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
		models.assessments.submissions.readGrading(applicant.applicationId),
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
 * Keeps the text Sonnet reads in the bucket, and the JSON schema it answers in beside it, under the keys
 * the workflow names (storage.applications.interviews.technical.prompts.plan, @xhire/common).
 */
export async function storeTechnicalPlanPrompt({
	prompt,
	schema,
	text,
}: {
	/** Where the text goes: …/interviews/technical/prompts/plan/prompt.txt. */
	prompt: string;
	/** Where the schema goes: …/interviews/technical/prompts/plan/schema.json. */
	schema: string;
	/** The text Sonnet reads. */
	text: string;
}): Promise<void> {
	const format = JSON.stringify(PLAN_FORMAT.schema, null, JSON_INDENT);
	await Promise.all([
		putObject({ key: prompt, bytes: encoder.encode(text), contentType: TEXT_TYPE }),
		putObject({ key: schema, bytes: encoder.encode(format), contentType: JSON_TYPE }),
	]);
}

/**
 * Asks Sonnet for the plan, from `message`, as config.anthropic's mode says (clients/anthropic.ts):
 * asked directly (development, the preview deployment), the answer comes back read and reviewed
 * against `files`; for main in production, the request goes in a batch, which collectTechnicalPlan
 * collects. `interviewId` names the request in its batch.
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
	/** The interview the plan is for, which names the request in its batch. */
	interviewId: InterviewId;
	/** The text Sonnet reads. */
	message: string;
	/** What the attempt before broke, for Sonnet to fix; null on the first. */
	feedback: Feedback;
	/** Where the whole request goes in the bucket, before it is sent. */
	requestKey: string;
	/** The files Sonnet read, which the answer's anchors are checked against. */
	files: readonly FileText[];
}): Promise<Asked<Plan>> {
	const request = buildPlanRequest(message, feedback);
	const kept = JSON.stringify(request, null, JSON_INDENT);
	await putObject({ key: requestKey, bytes: encoder.encode(kept), contentType: JSON_TYPE });
	/** Each event Sonnet streams is a heartbeat, so a slow answer runs on and a stalled one stops. */
	const sent = await sendToClaude({ id: interviewId, request, see: () => heartbeat() });
	if (sent.kind === "batched") return sent;
	return { kind: "answered", answer: readPlanAnswer(sent.message, files) };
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
	batchId: ClaudeBatchId;
	/** The files Sonnet read, which the answer's anchors are checked against. */
	files: readonly FileText[];
}): Promise<PlanAnswer> {
	return readPlanAnswer(await collectBatchAnswer(batchId), files);
}

/** Keeps the plan in the bucket, under the key the workflow names. */
export async function storeTechnicalPlan({
	key,
	plan,
}: {
	/** Where the plan goes in the bucket. */
	key: string;
	/** The plan, with how it was made. */
	plan: StoredPlan;
}): Promise<void> {
	await putObject({ key, bytes: encoder.encode(JSON.stringify(plan)), contentType: JSON_TYPE });
}

/** An interview's evidence, and the interview it is of. */
export type ReadTechnical = { interviewId: InterviewId; evidence: TechnicalEvidence };

/** What Clef answered about each half; a half not judged was asked nothing. */
export type TechnicalJudgement = { review: Judgement; coding: Judgement };

/** What a half not judged comes to: no answers, and nothing sent or spent. */
const NOT_ASKED: Judgement = { answers: {}, prompt: null, request: null };

/**
 * Each call's lines, split at its handover, in the order given. A session with no file, as a call that
 * crashed before it wrote one has, is null.
 */
async function readCalls(
	applicationId: ApplicationId,
	sessions: readonly InterviewSession[],
): Promise<(Halves | null)[]> {
	const calls = storage.applications.interviews.technical.calls;
	return Promise.all(
		sessions.map(async (session) => {
			const key = calls.record(applicationId, "transcript", session.roomSid);
			const bytes = await getObject(key);
			if (bytes === null) return null;
			return splitAtHandover(decoder.decode(bytes));
		}),
	);
}

/**
 * The text of each file a question's lines are in, by path, from the repository as the call showed it
 * (head.tar.gz). Only those files are decoded; none when the archive is gone:
 *
 *   questions on src/limiter.ts:1-3 and src/limiter.ts:9-12, a repository of 40 files
 *   → { "src/limiter.ts": "export function refill(…" }
 */
async function readShownFiles(
	applicationId: ApplicationId,
	sections: readonly InterviewSection[],
): Promise<Record<string, string>> {
	const shown = new Set(
		sections.flatMap((section) =>
			section.questions.flatMap((question) => (question.code === null ? [] : [question.code.path])),
		),
	);
	if (shown.size === 0) return {};
	const tarball = await getObject(storage.applications.assessment.head(applicationId));
	if (tarball === null) return {};
	return Object.fromEntries(
		readTarball(new Uint8Array(gunzipSync(tarball)))
			.filter((file) => shown.has(file.path))
			.map((file) => [file.path, decoder.decode(file.bytes)]),
	);
}

/**
 * Everything the evaluation reads of the application's technical interview. An unknown application, or one
 * with no technical interview, fails without retry, as reading again finds nothing more.
 *
 *   3 sessions, the second's transcript gone, the handover in the third
 *   → the review: the first, and the third up to the handover; the coding question: the rest; lost 1
 */
export async function readTechnicalEvidence(applicationId: ApplicationId): Promise<ReadTechnical> {
	const [interview, applicant] = await Promise.all([
		models.interviews.readByKind({ applicationId, kind: "technical" }),
		loadApplication(applicationId),
	]);
	if (interview === null)
		throw ApplicationFailure.nonRetryable(
			`Application ${applicationId} has no technical interview`,
			"InterviewNotFound",
		);

	const [sessions, sections] = await Promise.all([
		models.interviews.readSessions(interview.id),
		models.interviews.readSections(interview.id),
	]);
	const [notes, calls, files, grading, question, solutions, talkedMs] = await Promise.all([
		models.interviews.readNotes(interview.id),
		readCalls(applicationId, sessions),
		readShownFiles(applicationId, sections),
		models.assessments.submissions.readGrading(applicationId),
		models.questions.readJudged(applicationId),
		models.interviews.readSolutions(interview.id),
		models.interviews.readTalkedMs(interview.id),
	]);
	const kept = calls.filter((call) => call !== null);
	return {
		interviewId: interview.id,
		evidence: {
			brief: applicant.brief,
			instructions: grading === null ? null : grading.instructions,
			sections,
			files,
			notes: notes.map((note) => note.text),
			question,
			solutions,
			calls: splitCalls(kept),
			handover: kept.some((call) => call.handover),
			transcripts: { read: kept.length, lost: calls.length - kept.length },
			/**
			 * From the first question on, as the agent's clock counts it: a call of 50 minutes whose first
			 * question came 2 minutes in, then one of 10 → 48 + 10 = 58 minutes, 3,480,000.
			 */
			talkedMs,
		},
	};
}

/** The interview to judge, by its application, and what it left. */
type Judged = {
	/** The application the interview belongs to. */
	applicationId: ApplicationId;
	/** What it left. */
	evidence: TechnicalEvidence;
};

/** What evaluating the technical interview sends Clef, a text per half. */
const EVALUATION = storage.applications.interviews.technical.prompts.evaluation;

/**
 * Asks Clef about each half in its own request (interview/technical/questions.ts), at once, keeping what
 * each is sent under applications/<application>/interviews/technical/prompts/evaluation/<half>.txt first,
 * so a request it refuses is kept as well as one it answers. A half that cannot be judged is asked nothing.
 */
export async function judgeTechnical(judged: Judged): Promise<TechnicalJudgement> {
	const [review, coding] = await Promise.all([judgeReview(judged), judgeCoding(judged)]);
	return { review, coding };
}

/** Asks Clef about the review, or nothing when it cannot be judged. */
async function judgeReview({ applicationId, evidence }: Judged): Promise<Judgement> {
	if (!canJudgeReview(evidence)) return NOT_ASKED;
	return judge({
		files: EVALUATION.review.files(applicationId),
		state: renderReviewState(evidence),
		questions: renderReviewQuestions(evidence),
	});
}

/** Asks Clef about the coding question, or nothing when it cannot be judged. */
async function judgeCoding({ applicationId, evidence }: Judged): Promise<Judgement> {
	if (!canJudgeCoding(evidence)) return NOT_ASKED;
	return judge({
		files: EVALUATION.coding.files(applicationId),
		state: renderCodingState(evidence),
		questions: renderCodingQuestions(),
	});
}
