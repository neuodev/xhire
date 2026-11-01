/**
 * What a call spends on its models, recorded in model_usage as the call goes, one row for each
 * usage LiveKit reports (its metrics), so a call that ends abruptly keeps what it spent:
 *
 *   stt_metrics   speech-to-text listened: its audio, about every 5 s of the candidate's track
 *   llm_metrics   Claude answered one request: its tokens, cache reads and writes apart
 *   tts_metrics   text-to-speech spoke one reply: its characters
 *
 * Each row is charged to the application's job and organisation, in phase `interview`, under the
 * call's task (`screening-interview`, `technical-interview`), at the price list's prices now
 * (@xhire/common, MODELS). A request cancelled midway, as the candidate talks over the agent, was
 * billed all the same and is recorded too. A row that fails to record is tried again, three times
 * in all, then logged, and the call goes on: the interview matters more than its cost.
 */
import { randomUUID } from "node:crypto";
import { type JobContext, log, type metrics } from "@livekit/agents";
import {
	type CallTask,
	costOf,
	MODELS,
	type Model,
	type OrgId,
	type RetryPolicy,
	safeRetry,
	type Used,
	type VoiceModels,
} from "@xhire/common";
import type { ModelUsage } from "@xhire/db/schemas";

import { models } from "@/database";

/** Who a call's spending is charged to: its application, the job, and the job's organisation. */
export type Charged = { orgId: OrgId; jobId: string; applicationId: string };

/**
 * A call's usage: records what a metric LiveKit reports says a model used; a metric of no
 * model's usage is let go.
 */
export type CallUsage = (metric: metrics.AgentMetrics) => void;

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
export async function chargedTo(applicationId: string): Promise<Charged> {
	const application = await models.applications.byId(applicationId);
	if (application === null) throw new Error(`No application ${applicationId}`);
	const job = await models.jobs.byId(application.jobId);
	if (job === null) throw new Error(`No job ${application.jobId}`);
	return { orgId: job.orgId, jobId: job.id, applicationId };
}

/**
 * What a metric says a call's models used, by the model that reported it; null for a metric of
 * no model we pay for (voice activity, end of turn, the turn detector). `models` are the ones the
 * call runs on.
 */
function spentOf(metric: metrics.AgentMetrics, models: VoiceModels): Spent | null {
	if (metric.type === "stt_metrics")
		return { model: models.stt, used: { ...NOTHING, audioMs: metric.audioDurationMs } };
	if (metric.type === "llm_metrics") return { model: models.llm, used: claudeUsed(metric) };
	if (metric.type === "tts_metrics")
		return { model: models.tts, used: { ...NOTHING, characters: metric.charactersCount } };
	return null;
}

/**
 * Claude's tokens, as Anthropic bills them. LiveKit's prompt tokens are every token Claude read,
 * from the cache or not, so the input billed at the full price is what is left of them:
 *   prompt 12,000, cache reads 9,000, cache writes 2,000 → input 12,000 − 9,000 − 2,000 = 1,000
 */
function claudeUsed(metric: metrics.LLMMetrics): Used {
	const cacheWriteTokens = reported(metric.cacheCreationTokens);
	return {
		...NOTHING,
		inputTokens: metric.promptTokens - metric.promptCachedTokens - cacheWriteTokens,
		outputTokens: metric.completionTokens,
		cacheWriteTokens,
		cacheReadTokens: metric.promptCachedTokens,
	};
}

/**
 * A count LiveKit leaves out when the provider reports none: Anthropic's plugin gives its cache
 * writes on every request, and another provider's absence means it wrote none.
 */
function reported(count: number | undefined): number {
	if (count === undefined) return 0;
	return count;
}

/**
 * A metric's row, priced, or null for a metric of no model we pay for:
 *   stt_metrics of 5,000 ms on a screening call → elevenlabs/scribe-v2-realtime, audio 5,000 ms
 *   at $0.0065 a minute, 5,000 / 60,000 × 0.0065 = $0.000542
 */
export function usageRow({
	charged,
	task,
	metric,
	models,
}: {
	charged: Charged;
	task: CallTask;
	metric: metrics.AgentMetrics;
	models: VoiceModels;
}): ModelUsage | null {
	const spent = spentOf(metric, models);
	if (spent === null) return null;
	const { provider, prices } = MODELS[spent.model];
	return {
		id: randomUUID(),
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
export function callUsage({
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
		const row = usageRow({ charged, task, metric, models });
		if (row === null) return;
		const write = record(row).finally(() => writing.delete(write));
		writing.add(write);
	};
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
	const recorded = await safeRetry(() => models.usage.record([row]), RECORD_RETRY);
	if (recorded.errored())
		log().error({ err: recorded.error(), model: row.model }, "could not record the call's usage");
}
