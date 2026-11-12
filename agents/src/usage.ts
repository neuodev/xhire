/**
 * What a call spends on its models, recorded in model_usage as the call goes, one row for each
 * usage LiveKit reports (its metrics), so a call that ends abruptly keeps what it spent:
 *
 *   stt_metrics   speech-to-text listened: its audio, about every 5 s of the candidate's track
 *   tts_metrics   text-to-speech spoke one reply: its characters, for a model billing them
 *
 * and one for what a model billing tokens used on each request, as its response reports it
 * (meter.ts), never LiveKit's metric, which has a cancelled request to Claude use nothing though it
 * is billed in full, and has no tokens at all for Gemini's text-to-speech:
 *
 *   llm_usage     one request's tokens to the pipeline's LLM (Claude, or OpenAI's), cache reads
 *                 and writes apart
 *   speech_usage  one request's tokens of text in and audio out
 *
 * Each row is charged to the application's job and organisation, in phase `interview`, under the
 * call's task (`screening-interview`, `technical-interview`), at the price list's prices now
 * (@xhire/common, MODELS). A row that fails to record is tried again, three times in all, then
 * logged, and the call goes on: the interview matters more than its cost.
 *
 * Only an interview's call on our pipeline is recorded (loadCallUsage): a playground test call is our
 * own, about no application, so no one is charged for it.
 */
import { type JobContext, log, type metrics } from "@livekit/agents";
import {
	type AgentMetadata,
	type ApplicationId,
	type CallTask,
	costOf,
	type JobId,
	MODELS,
	type Model,
	newUsageId,
	type OrgId,
	pricesFor,
	type RetryPolicy,
	safe,
	type Tokens,
	type Used,
	type VoiceModels,
} from "@xhire/common";
import type { ModelUsage } from "@xhire/db/schemas";

import { models } from "@/database";

/** Who a call's spending is charged to: its application, the job, and the job's organisation. */
export type Charged = { orgId: OrgId; jobId: JobId; applicationId: ApplicationId };

/**
 * What the provider reports one request to the pipeline's LLM used (meter.ts: Anthropic for Claude,
 * OpenAI for its LLM), and when it finished.
 */
export type LlmUsage = { type: "llm_usage"; timestamp: number; tokens: Tokens };

/** What Google reports one request to Gemini's text-to-speech used (meter.ts), and when it ended. */
export type SpeechUsage = { type: "speech_usage"; timestamp: number; tokens: Tokens };

/** A report of what a model used: LiveKit's metric, or the provider's on one request. */
export type UsageReport = metrics.AgentMetrics | LlmUsage | SpeechUsage;

/**
 * A call's usage: records what a report says a model used; a report of no model's usage is let go.
 */
export type CallUsage = (report: UsageReport) => void;

/** What one metric says a model used. */
type Spent = { model: Model; used: Used };

/** No tokens, no audio, no characters: what a voice model's usage starts from. */
const NOTHING: Used = {
	inputTokens: 0,
	outputTokens: 0,
	cacheWriteTokens: 0,
	cacheReadTokens: 0,
	audioMs: 0,
	characters: 0,
};

/**
 * Who the application's calls are charged to, read once as the call starts. An application or
 * job that is gone throws: there is no one to charge, and no call to hold.
 */
export async function readChargedParty(applicationId: ApplicationId): Promise<Charged> {
	const application = await models.applications.byId(applicationId);
	if (application === null) throw new Error(`No application ${applicationId}`);
	const job = await models.jobs.readJob(application.jobId);
	if (job === null) throw new Error(`No job ${application.jobId}`);
	return { orgId: job.orgId, jobId: job.id, applicationId };
}

/**
 * What a report says a call's models used, by the model that reported it; null for one of no model
 * we pay for (voice activity, end of turn, the turn detector), for LiveKit's metric of the LLM, which
 * llm_usage replaces, and for its metric of a text-to-speech model billing tokens, which
 * speech_usage replaces. `models` are the ones the call runs on.
 */
function readSpent(report: UsageReport, models: VoiceModels): Spent | null {
	if (report.type === "stt_metrics")
		return { model: models.stt, used: { ...NOTHING, audioMs: report.audioDurationMs } };
	if (report.type === "llm_usage")
		return { model: models.llm, used: { ...NOTHING, ...report.tokens } };
	if (report.type === "speech_usage")
		return { model: models.tts, used: { ...NOTHING, ...report.tokens } };
	if (report.type === "tts_metrics" && MODELS[models.tts].pricing.bills === "characters")
		return { model: models.tts, used: { ...NOTHING, characters: report.charactersCount } };
	return null;
}

/**
 * A report's row, priced, or null for one of no model we pay for:
 *   stt_metrics of 5,000 ms on a screening call → elevenlabs/scribe-v2-realtime, audio 5,000 ms
 *   at $0.0065 a minute, 5,000 / 60,000 × 0.0065 = $0.000542
 */
export function buildUsageRow({
	charged,
	task,
	metric,
	models,
}: {
	charged: Charged;
	task: CallTask;
	metric: UsageReport;
	models: VoiceModels;
}): ModelUsage | null {
	const spent = readSpent(metric, models);
	if (spent === null) return null;
	const { provider } = MODELS[spent.model];
	const prices = pricesFor(spent.model, { tokens: spent.used, at: metric.timestamp });
	return {
		id: newUsageId(),
		...charged,
		sessionId: null,
		phase: "interview",
		task,
		provider,
		model: spent.model,
		mode: "direct",
		...spent.used,
		inputPrice: prices.input,
		outputPrice: prices.output,
		cacheWritePrice: prices.cacheWrite,
		cacheReadPrice: prices.cacheRead,
		audioPrice: prices.audio,
		characterPrice: prices.characters,
		costUsd: costOf(spent.used, prices, "direct"),
		prompt: null,
		createdAt: metric.timestamp,
	};
}

/**
 * The usage of the job's call, charged to `charged`, held as `task` on `models`. Each row
 * is recorded as its metric comes, without waiting for the one before; the job waits, as it shuts
 * down, for the rows still being written, so the last reply's cost is not lost with the process.
 */
export function buildCallUsage({
	ctx,
	charged,
	task,
	models,
}: {
	ctx: JobContext;
	charged: Charged;
	task: CallTask;
	models: VoiceModels;
}): CallUsage {
	/** The rows still being written. */
	const writing = new Set<Promise<void>>();
	ctx.addShutdownCallback(async () => {
		await Promise.all(writing);
	});

	return (metric) => {
		const row = buildUsageRow({ charged, task, metric, models });
		if (row === null) return;
		const write = record(row).finally(() => writing.delete(write));
		writing.add(write);
	};
}

/** A call's usage that records nothing, for a call no one is charged for. */
const recordNothing: CallUsage = () => {};

/**
 * What the call's models use, recorded, charged to the application's job (readChargedParty, read
 * once now). Recorded for nothing:
 *   a playground test call         ours, about no application: no one to charge
 *   a call on OpenAI's or Gemini's  model_usage has no such provider, and they are development's
 *   speech-to-speech models         experiment, never billed to a job
 */
export async function loadCallUsage(ctx: JobContext, metadata: AgentMetadata): Promise<CallUsage> {
	if (metadata.task === "playground-call") return recordNothing;
	if (metadata.voice.kind !== "pipeline") return recordNothing;
	return buildCallUsage({
		ctx,
		charged: await readChargedParty(metadata.applicationId),
		task: metadata.task,
		models: metadata.voice,
	});
}

/**
 * How a row is tried again before it is logged as lost: a D1 request that fails (a timeout, a
 * dropped connection) often goes through on the next. 3 attempts, waiting 500 ms after the
 * first failure and 1,000 after the second.
 */
const RECORD_RETRY: RetryPolicy = {
	maximumAttempts: 3,
	initialInterval: "500ms",
	backoffCoefficient: 2,
	maximumInterval: "2s",
};

/**
 * Records the row, trying again after a failure, and logs it once the last attempt fails. The
 * row's id is the same each attempt, so one that went through unseen is not counted twice
 * (models.usage.record keeps the first).
 *   fails, fails, fails → tried at 0, 500 and 500 + 1,000 = 1,500 ms, then logged
 */
async function record(row: ModelUsage): Promise<void> {
	const recorded = await safe(() => models.usage.record([row]), RECORD_RETRY);
	if (recorded.errored())
		log().error({ err: recorded.error(), model: row.model }, "could not record the call's usage");
}
