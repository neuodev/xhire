import type { Message } from "@anthropic-ai/sdk/resources/messages";
import type { FailedCheck, InterviewEndReason, Model, RequestMode } from "@xhire/common";
import { models } from "@xhire/db/node";
import type { NewInterview } from "@xhire/db/schemas";
import { z } from "zod";

import type { Applicant } from "@/activities/application";
import { readPdf } from "@/activities/cv/pdf";
import { answerOf, type ClaudeRequest, outputFormat, received, send } from "@/clients/anthropic";
import { getObject, putObject } from "@/clients/r2";
import { PLAN_VERSION, PlanSchema, review } from "@/interview/plan";
import { instructions, type Screened, sources } from "@/interview/prompt";
import { promptKey } from "@/screening/prompts";
import type { ModelRequest } from "@/screening/screened";

/**
 * The interview activities: writing the screening interview's plan with Sonnet (interview/plan.ts)
 * and keeping it in the bucket, where the agent reads it during the call; then inviting the
 * candidate, and ending or expiring the interview, in D1 (`saveInterview`, `endInterview`,
 * `expireInterview`).
 *
 * Writing it takes one activity in development and two in production, as the Anthropic client
 * sends the request (clients/anthropic.ts):
 *
 *   requestPlan → { kind: "planned" | "rejected" }                 (direct: answered at once)
 *   requestPlan → { kind: "batched", batchId } → collectPlan → …    (batch: answered later)
 *
 * Either way the answer is reviewed (plan.ts, `review`): a plan that breaks a rule comes back
 * `rejected`, with the rules it broke, for the workflow to ask again; a kept one is saved under
 * `planKey`. Both report the request they took, which the workflow records as spent.
 */

/** The model that writes the plan. */
export const PLAN_MODEL: Model = "claude-sonnet-5-5";

/** Room for the plan, some 4,000 tokens, and the thinking before it. */
const PLAN_MAX_TOKENS = 16_000;

/**
 * How hard Sonnet thinks before answering: the ARQ schema already walks it through the
 * reasoning, so medium is enough.
 */
const PLAN_EFFORT = "medium";

/** How the text Sonnet read, and the plan, are stored. */
const TEXT_TYPE = "text/plain; charset=utf-8";
const JSON_TYPE = "application/json";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Where an interview's plan is kept: interviews/<application id>/<interview id>/plan.json.
 */
export function planKey(applicationId: string, interviewId: string): string {
	return `interviews/${applicationId}/${interviewId}/plan.json`;
}

/** A plan as it is kept in the bucket: the plan, and how it was made. */
export const StoredPlanSchema = z.strictObject({
	version: z.number().int().positive(),
	model: z.string(),
	/** The key of the text the model read: prompts/<application id>/interviews/<id>/plan.txt. */
	prompt: z.string(),
	/** When it was written, in ms since the epoch: the workflow's clock. */
	createdAt: z.number().int(),
	plan: PlanSchema,
});

export type StoredPlan = z.infer<typeof StoredPlanSchema>;

/** What writing a plan came to, and the request it took. */
export type Planned =
	| { kind: "planned"; key: string; request: ModelRequest }
	| { kind: "rejected"; failed: FailedCheck[]; request: ModelRequest };

/** What asking for a plan did: answered it (`Planned`), or put it in a batch. */
export type PlanRequested = Planned | { kind: "batched"; batchId: string };

/** The interview a plan is for. */
type PlanFor = {
	applicationId: string;
	interviewId: string;
	/** Now, in ms since the epoch: the workflow's clock. */
	now: number;
};

/**
 * Asks Sonnet for the interview's plan, from the application's sources (`gather`), and keeps
 * the text it reads in the bucket. In development the answer comes back at once and is kept or
 * rejected here; in production the request is batched, and collectPlan takes it from there.
 */
export async function requestPlan({
	applicant,
	interviewId,
	now,
}: {
	applicant: Applicant;
	interviewId: string;
	now: number;
}): Promise<PlanRequested> {
	const { applicationId } = applicant;
	const message = sources({ ...(await gather(applicant)), now });
	const prompt = promptKey(applicationId, "interviews", interviewId, "plan");
	await putObject({ key: prompt, bytes: encoder.encode(message), contentType: TEXT_TYPE });

	const sent = await send({ id: interviewId, request: planRequest(message) });
	if (sent.kind === "batched") return sent;
	return keep({ answer: sent.message, mode: "direct", prompt, applicationId, interviewId, now });
}

/**
 * Collects the batched plan once its batch has ended, and keeps or rejects it. Throws the
 * retryable BatchPending while the batch runs: the activity's retry policy is the poll.
 */
export async function collectPlan({
	batchId,
	applicationId,
	interviewId,
	now,
}: PlanFor & { batchId: string }): Promise<Planned> {
	const answer = await received(batchId);
	const prompt = promptKey(applicationId, "interviews", interviewId, "plan");
	return keep({ answer, mode: "batch", prompt, applicationId, interviewId, now });
}

/** The request for the plan: the cached instructions, this candidate, and the plan's schema. */
function planRequest(message: string): ClaudeRequest {
	return {
		model: PLAN_MODEL,
		max_tokens: PLAN_MAX_TOKENS,
		system: [{ type: "text", text: instructions.render(), cache_control: { type: "ephemeral" } }],
		messages: [{ role: "user", content: message }],
		output_config: { effort: PLAN_EFFORT, format: outputFormat(PlanSchema) },
	};
}

/**
 * What the plan is written from: the CV's text, the texts Clef read about the LinkedIn and the
 * GitHub (their keys in the screenings' reports), and the reports themselves.
 */
async function gather(applicant: Applicant) {
	const { applicationId } = applicant;
	const [cv, linkedin, github] = await Promise.all([
		models.screenings.get(applicationId, "cv"),
		models.screenings.get(applicationId, "linkedin"),
		models.screenings.get(applicationId, "github"),
	]);
	const screened: Screened = {
		cv: cv?.source === "cv" ? cv.report : null,
		linkedin: linkedin?.source === "linkedin" ? linkedin.report : null,
		github: github?.source === "github" ? github.report : null,
	};
	const [cvText, linkedinText, githubText] = await Promise.all([
		readCvText(applicant.cv),
		readText(screened.linkedin?.prompt),
		readText(screened.github?.pick?.prompt),
	]);
	return {
		brief: applicant.brief,
		cv: cvText,
		linkedin: linkedinText,
		github: githubText,
		screened,
	};
}

/** The CV's text; null when the bucket has no such CV, or its PDF cannot be read. */
async function readCvText(key: string): Promise<string | null> {
	const bytes = await getObject(key);
	if (bytes === null) return null;
	const document = await readPdf(bytes);
	if (document === null) return null;
	return document.text;
}

/**
 * A text kept in the bucket; null for no key (a source not screened, or screened with nothing
 * to read), or a key the bucket does not hold.
 */
async function readText(key: string | null | undefined): Promise<string | null> {
	if (key === null || key === undefined) return null;
	const bytes = await getObject(key);
	if (bytes === null) return null;
	return decoder.decode(bytes);
}

/**
 * Reads the plan in Sonnet's answer and reviews it: a plan that breaks a rule is rejected, a
 * kept one is saved under planKey.
 */
async function keep({
	answer,
	mode,
	prompt,
	applicationId,
	interviewId,
	now,
}: PlanFor & { answer: Message; mode: RequestMode; prompt: string }): Promise<Planned> {
	const { answer: plan, tokens } = answerOf(answer, PlanSchema);
	const request: ModelRequest = { model: PLAN_MODEL, mode, prompt, ...tokens };
	const failed = review(plan);
	if (failed.length > 0) return { kind: "rejected", failed, request };

	const key = planKey(applicationId, interviewId);
	const stored: StoredPlan = {
		version: PLAN_VERSION,
		model: PLAN_MODEL,
		prompt,
		createdAt: now,
		plan,
	};
	await putObject({ key, bytes: encoder.encode(JSON.stringify(stored)), contentType: JSON_TYPE });
	return { kind: "planned", key, request };
}

/** Invites the candidate to the interview, its plan written: once, however often retried. */
export async function saveInterview(interview: NewInterview): Promise<void> {
	await models.interviews.invite(interview);
}

/** The agent ended the interview, for this reason: completed, once. */
export async function endInterview(ended: {
	id: string;
	reason: InterviewEndReason;
	endedAt: number;
}): Promise<void> {
	await models.interviews.end(ended);
}

/** The interview's time to join ran out: expired, unless it was completed meanwhile. */
export async function expireInterview(expired: { id: string; endedAt: number }): Promise<void> {
	await models.interviews.expire(expired);
}
