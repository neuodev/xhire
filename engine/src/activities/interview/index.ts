import type { Message, MessageParam } from "@anthropic-ai/sdk/resources/messages";
import { ApplicationFailure, heartbeat } from "@temporalio/activity";
import type {
	ApplicationId,
	ClaudeBatchId,
	InterviewEndReason,
	InterviewId,
	InterviewKind,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import type { NewInterview } from "@xhire/db/schemas";
import type { InterviewReminderType } from "@xhire/email";

import type { Applicant } from "@/activities/application";
import { readPdf } from "@/activities/cv/pdf";
import { type StagePage, sendStageEmail } from "@/activities/email";
import {
	buildOutputFormat,
	type ClaudeRequest,
	collectBatchAnswer,
	readAnswer,
	sendToClaude,
} from "@/clients/anthropic";
import { countActiveRecordings, type RoomId } from "@/clients/livekit";
import { getObject, putObject } from "@/clients/r2";
import {
	type Feedback,
	type PlanAnswer,
	PlanSchema,
	review,
	type StoredPlan,
} from "@/interview/screening/plan";
import {
	instructions,
	type ReportBySource,
	renderSourcesMessage,
} from "@/interview/screening/prompt";
import { PLAN_MODEL, revision } from "@/interview/shared";

/**
 * The interview activities, each one step the workflow (workflows/application/interview.ts)
 * strings together, and each safe to retry: reading what the plan is written from, storing the
 * text Sonnet reads, asking Sonnet, collecting a batched answer, storing the plan; then inviting
 * the candidate, in D1 and by email, and ending the interview, in D1. What a probe does is in probe.ts.
 *
 *   readPlanSources → storePlanPrompt → askForPlan ─┬─ answered (development)
 *                                                   └─ batched → collectPlan (production)
 *                   → storePlan → saveInterview → sendInterviewInvitation
 *
 * An answer comes back read and reviewed (interview/screening/plan.ts, `review`): the workflow keeps a
 * plan that breaks no rule, and asks again otherwise.
 */

/** Room for the plan, some 4,000 tokens, and the thinking before it. */
const PLAN_MAX_TOKENS = 16_000;

/**
 * How hard Sonnet thinks before answering: the ARQ schema already walks it through the
 * reasoning, so medium is enough.
 */
const PLAN_EFFORT = "medium";

/** How the text Sonnet read is stored. */
const TEXT_TYPE = "text/plain; charset=utf-8";

/** How the plan, its schema and each request are stored. */
const JSON_TYPE = "application/json";

/** The indent the stored schema is written with, for a person to read it. */
const JSON_INDENT = 2;

/**
 * The format Sonnet answers in, every time: the plan's JSON schema as the SDK sends it, which is
 * also what is kept next to the text it reads (`storePlanPrompt`).
 */
const PLAN_FORMAT = buildOutputFormat(PlanSchema);

/** Turns what is stored into the bytes the bucket keeps. */
const encoder = new TextEncoder();

/** Turns the bytes the bucket keeps back into text. */
const decoder = new TextDecoder();

/**
 * The text Sonnet writes the plan from (interview/screening/prompt.ts): the job, the CV's text, the texts
 * Clef read about the LinkedIn and the GitHub (their keys in the analysis's reports), and what
 * analysis found. Reads only, so a retry reads again.
 */
export async function readPlanSources({
	applicant,
	now,
}: {
	/** The candidate and the job the plan is for. */
	applicant: Applicant;
	/** Today, in ms since the epoch: the workflow's clock. */
	now: number;
}): Promise<string> {
	const analyzed = await readAnalyzed(applicant.applicationId);

	/** The texts themselves, from the bucket: the CV's by its key, the others by their reports'. */
	const [cvText, linkedinText, githubText] = await Promise.all([
		readCvText(applicant.cvKey),
		readText(analyzed.linkedin?.prompt),
		readText(analyzed.github?.pick?.prompt),
	]);
	return renderSourcesMessage({
		brief: applicant.brief,
		cv: cvText,
		linkedin: linkedinText,
		github: githubText,
		analyzed,
		now,
	});
}

/**
 * What analysis found about the application, in one query, each report under its own source, or null when
 * that source has none:
 *
 *   a CV and a GitHub analysed → { cv: report, linkedin: null, github: report }
 */
export async function readAnalyzed(applicationId: ApplicationId): Promise<ReportBySource> {
	const analyses = await models.analyses.ofApplication(applicationId);
	const cv = analyses.find(({ source }) => source === "cv");
	const linkedin = analyses.find(({ source }) => source === "linkedin");
	const github = analyses.find(({ source }) => source === "github");
	return {
		cv: cv?.source === "cv" ? cv.report : null,
		linkedin: linkedin?.source === "linkedin" ? linkedin.report : null,
		github: github?.source === "github" ? github.report : null,
	};
}

/** The CV's text; null when the bucket has no such CV, or its PDF cannot be read. */
export async function readCvText(key: string): Promise<string | null> {
	const bytes = await getObject(key);
	if (bytes === null) return null;
	const document = await readPdf(bytes);
	if (document === null) return null;
	return document.text;
}

/**
 * A text kept in the bucket; null for no key (a source not analyzed, or analyzed with nothing
 * to read), or a key the bucket does not hold.
 */
async function readText(key: string | null | undefined): Promise<string | null> {
	if (key === null || key === undefined) return null;
	const bytes = await getObject(key);
	if (bytes === null) return null;
	return decoder.decode(bytes);
}

/**
 * Keeps the text Sonnet reads in the bucket, and the JSON schema it answers in beside it, under the keys
 * the workflow names (storage.applications.interviews.screening.prompts.plan, @xhire/common).
 */
export async function storePlanPrompt({
	prompt,
	schema,
	text,
}: {
	/** Where the text goes: …/interviews/screening/prompts/plan/prompt.txt. */
	prompt: string;
	/** Where the schema goes: …/interviews/screening/prompts/plan/schema.json. */
	schema: string;
	/** What Sonnet reads. */
	text: string;
}): Promise<void> {
	const format = JSON.stringify(PLAN_FORMAT.schema, null, JSON_INDENT);
	await Promise.all([
		putObject({ key: prompt, bytes: encoder.encode(text), contentType: TEXT_TYPE }),
		putObject({ key: schema, bytes: encoder.encode(format), contentType: JSON_TYPE }),
	]);
}

/** What asking Sonnet for the plan did: answered at once (`direct`), or put it in a batch. */
export type Asked =
	| { kind: "answered"; answer: PlanAnswer }
	| { kind: "batched"; batchId: ClaudeBatchId };

/**
 * Asks Sonnet for the plan, from `message`, as config.anthropic's mode says
 * (clients/anthropic.ts): asked directly (development, the preview deployment), the answer comes
 * back read and reviewed; for main in production, the request goes in a batch, which collectPlan
 * collects. `interviewId` names the request in its
 * batch. With `feedback`, Sonnet writes the plan again, fixing the rules its last plan broke
 * (`planRequest`).
 *
 * The whole request, as sent (the instructions, the conversation and the schema), is kept under
 * `requestKey` first, one per attempt, so a request Claude refuses is kept for debugging too.
 */
export async function askForPlan({
	interviewId,
	message,
	feedback,
	requestKey,
}: {
	/** Names the request in its batch. */
	interviewId: InterviewId;
	/** The text Sonnet writes the plan from. */
	message: string;
	/** The last plan and the rules it broke; null the first time. */
	feedback: Feedback;
	/** Where to keep the request: …/interviews/screening/prompts/plan/attempt-<n>.json. */
	requestKey: string;
}): Promise<Asked> {
	const request = planRequest(message, feedback);

	/** Kept before it is sent, so a request Claude refuses is kept as well. */
	const kept = JSON.stringify(request, null, JSON_INDENT);
	await putObject({ key: requestKey, bytes: encoder.encode(kept), contentType: JSON_TYPE });

	/**
	 * A batched request has no answer yet: collectPlan collects it. Each event Sonnet streams is a
	 * heartbeat, so a slow answer runs on and a stalled one stops.
	 */
	const sent = await sendToClaude({ id: interviewId, request, see: () => heartbeat() });
	if (sent.kind === "batched") return sent;
	return { kind: "answered", answer: read(sent.message) };
}

/**
 * The batched answer, read and reviewed, once its batch has ended. Throws the retryable
 * BatchPending while the batch runs: the activity's retry policy is the poll.
 */
export async function collectPlan({ batchId }: { batchId: ClaudeBatchId }): Promise<PlanAnswer> {
	return read(await collectBatchAnswer(batchId));
}

/**
 * The request for the plan: the cached instructions, this candidate, and the plan's schema. Asked
 * again, the conversation goes on from there: Sonnet's last plan, as its own answer, then the
 * rules it broke (interview/shared.ts, `revision`), answered in the same schema.
 *
 *   first:  user: <sources>                                       → PlanSchema
 *   again:  user: <sources>, assistant: <last plan>, user: <rules> → PlanSchema
 */
function planRequest(message: string, feedback: Feedback): ClaudeRequest {
	return {
		model: PLAN_MODEL,
		max_tokens: PLAN_MAX_TOKENS,
		system: [{ type: "text", text: instructions.render(), cache_control: { type: "ephemeral" } }],
		messages: conversation(message, feedback),
		output_config: { effort: PLAN_EFFORT, format: PLAN_FORMAT },
	};
}

/** The conversation so far: the sources, and when asked again, the last plan and its broken rules. */
function conversation(message: string, feedback: Feedback): MessageParam[] {
	/**
	 * Cached up to the sources, the bulk of the input, so asking again within the cache's five
	 * minutes (development, direct) reads them at a tenth of the price.
	 */
	const sources: MessageParam = {
		role: "user",
		content: [{ type: "text", text: message, cache_control: { type: "ephemeral" } }],
	};
	if (feedback === null) return [sources];
	return [
		sources,
		{ role: "assistant", content: JSON.stringify(feedback.plan) },
		{ role: "user", content: revision.render({ failed: feedback.failed }) },
	];
}

/** The plan in Sonnet's answer, the rules it breaks, and the tokens it took. */
function read(message: Message): PlanAnswer {
	const answered = readAnswer(message, PlanSchema);
	return { plan: answered.answer, failed: review(answered.answer), tokens: answered.tokens };
}

/** Keeps the plan in the bucket, under the key the workflow names, for the agent to read. */
export async function storePlan({
	key,
	plan,
}: {
	/** Where the plan goes: interviews/<application>/<id>/plan.json. */
	key: string;
	/** The plan, with the call it makes and how it was made. */
	plan: StoredPlan;
}): Promise<void> {
	await putObject({ key, bytes: encoder.encode(JSON.stringify(plan)), contentType: JSON_TYPE });
}

/** Invites the candidate to the interview, its plan written: once, however often retried. */
export async function saveInterview(interview: NewInterview): Promise<void> {
	await models.interviews.invite(interview);
}

/** The page each kind of interview is held on, which its emails link to. */
const INTERVIEW_PAGES: Record<InterviewKind, StagePage> = {
	screening: "cScreeningInterview",
	technical: "cTechnicalInterview",
};

/**
 * Emails the candidate their invitation to the interview, with the link to it. Cloudflare keeps no
 * idempotency keys, so a send retried after a timeout may arrive twice (activities/email.ts).
 *
 *   technical → "Your Backend Engineer technical interview is ready", linking to its page
 */
export async function sendInterviewInvitation({
	applicationId,
	kind,
}: {
	/** The application the interview belongs to. */
	applicationId: ApplicationId;
	/** The interview they are invited to. */
	kind: InterviewKind;
}): Promise<void> {
	await sendStageEmail({
		applicationId,
		email: { template: "interview-invitation", kind },
		page: INTERVIEW_PAGES[kind],
	});
}

/**
 * Emails the candidate a reminder of their interview, with the link to it: to start it, or to continue
 * it once it stopped before it finished. A send retried after a timeout may arrive twice, as for any
 * stage's email (activities/email.ts).
 *
 *   technical, resume → "Your Backend Engineer technical interview isn't finished", linking to its page
 */
export async function sendInterviewReminder({
	applicationId,
	kind,
	type,
}: {
	/** The application the interview belongs to. */
	applicationId: ApplicationId;
	/** The interview it is about. */
	kind: InterviewKind;
	/** What they are reminded to do. */
	type: InterviewReminderType;
}): Promise<void> {
	await sendStageEmail({
		applicationId,
		email: { template: "interview-reminder", kind, type },
		page: INTERVIEW_PAGES[kind],
	});
}

/** The interview ended, for this reason: completed, once. */
export async function endInterview(ended: {
	/** The interview. */
	id: InterviewId;
	/** Why it ended. */
	reason: InterviewEndReason;
	/** When, in ms since the epoch: the workflow's clock. */
	endedAt: number;
}): Promise<void> {
	await models.interviews.end(ended);
}

/**
 * Waits for every recording of the call in this room to end, each in its own file by then: an
 * interview's, or a playground call's (the playground workflow). Throws the retryable
 * RecordingsPending while any runs: the activity's retry policy is the poll.
 *
 *   2 still uploading → RecordingsPending, tried again
 *   none              → returns
 */
export async function awaitRecordings(id: RoomId): Promise<void> {
	const active = await countActiveRecordings(id);
	if (active > 0)
		throw ApplicationFailure.retryable(`${active} recordings of ${id} run`, "RecordingsPending");
}

/** Keeps the key of the interview's final video: the same, however often retried. */
export async function saveVideo(saved: {
	/** The interview. */
	id: InterviewId;
	/** Its final video's key in the bucket. */
	video: string;
}): Promise<void> {
	await models.interviews.saveVideo(saved);
}
