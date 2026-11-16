import { DatabaseSync } from "node:sqlite";
import { log, type metrics } from "@livekit/agents";
import { migratedFile, seededApplication } from "@test/db";
import { job } from "@test/livekit";
import {
	ApplicationIdSchema,
	asJobId,
	newApplicationId,
	newInterviewId,
	newJobId,
	type OrgId,
	OrgIdSchema,
	PlaygroundCallIdSchema,
	pricesFor,
	type VoiceModels,
} from "@xhire/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { models } from "@/database";
import {
	buildCallUsage,
	buildUsageRow,
	type Charged,
	type LlmUsage,
	loadCallUsage,
	readChargedParty,
	type SpeechUsage,
	type UsageReport,
} from "@/usage";

/** The database every test here reads and writes: one migrated file, made once. */
const FILE = migratedFile();

/** A call on the models that bill each way: by the minute, by the token and by the character. */
const ELEVEN_MODELS = {
	stt: "elevenlabs/scribe-v2-realtime",
	llm: "claude-haiku-5-5",
	tts: "elevenlabs/eleven-v4-turbo",
} as const satisfies VoiceModels;

/** An organisation, job and application to charge, not in the database. */
const CHARGED: Charged = {
	orgId: OrgIdSchema.parse("org_test"),
	jobId: asJobId("6b1f0c1e-2a4d-4c7e-9a3b-5d8e7f6a1b2c"),
	applicationId: ApplicationIdSchema.parse("0b6f3d2a-1c4e-4f7a-8b9c-2d3e4f5a6b7c"),
};

/** When each metric here was reported, in ms. */
const AT = 1_700_000_000_000;

/** Speech-to-text's report of 5 s of the candidate's audio. */
const heard: metrics.STTMetrics = {
	type: "stt_metrics",
	label: "elevenlabs.STT",
	requestId: "stt-1",
	timestamp: AT,
	durationMs: 0,
	audioDurationMs: 5_000,
	streamed: true,
};

/** Anthropic's report of one request: 1,000 tokens at full price, 9,000 from the cache, 2,000 into it. */
const answered: LlmUsage = {
	type: "llm_usage",
	timestamp: AT,
	tokens: {
		inputTokens: 1_000,
		outputTokens: 300,
		cacheWriteTokens: 2_000,
		cacheReadTokens: 9_000,
	},
};

/** LiveKit's report of a cancelled request, which says it used nothing. */
const cancelled: metrics.LLMMetrics = {
	type: "llm_metrics",
	label: "anthropic.LLM",
	requestId: "",
	timestamp: AT,
	durationMs: 900,
	ttftMs: -1,
	cancelled: true,
	completionTokens: 0,
	promptTokens: 0,
	promptCachedTokens: 0,
	cacheCreationTokens: 0,
	totalTokens: 0,
	tokensPerSecond: 0,
};

/** Text-to-speech's report of one reply of 250 characters. */
const said: metrics.TTSMetrics = {
	type: "tts_metrics",
	label: "elevenlabs.TTS",
	requestId: "tts-1",
	timestamp: AT,
	ttfbMs: 300,
	durationMs: 1_200,
	audioDurationMs: 15_000,
	cancelled: false,
	charactersCount: 250,
	streamed: true,
};

/** The end of a turn: no model we pay for. */
const turned: metrics.EOUMetrics = {
	type: "eou_metrics",
	timestamp: AT,
	endOfUtteranceDelayMs: 500,
	transcriptionDelayMs: 100,
	onUserTurnCompletedDelayMs: 0,
	lastSpeakingTimeMs: AT,
};

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
});

describe("buildUsageRow", () => {
	it("charges the minutes speech-to-text listened to", () => {
		const row = buildUsageRow({
			charged: CHARGED,
			task: "screening-interview",
			metric: heard,
			models: ELEVEN_MODELS,
		});

		// 5,000 / 60,000 × $0.39 / 60 = $0.000542
		expect(row).toEqual({
			id: expect.stringMatching(/^[0-9a-f-]{36}$/),
			...CHARGED,
			sessionId: null,
			phase: "interview",
			task: "screening-interview",
			provider: "elevenlabs",
			model: "elevenlabs/scribe-v2-realtime",
			mode: "direct",
			inputTokens: 0,
			outputTokens: 0,
			cacheWriteTokens: 0,
			cacheReadTokens: 0,
			audioMs: 5_000,
			characters: 0,
			inputPrice: 0,
			outputPrice: 0,
			cacheWritePrice: 0,
			cacheReadPrice: 0,
			audioPrice: 0.39 / 60,
			characterPrice: 0,
			costUsd: expect.closeTo((5_000 / 60_000) * (0.39 / 60), 12),
			prompt: null,
			createdAt: AT,
		});
	});

	it("charges Claude's input apart from what it read from or wrote into its cache", () => {
		const row = buildUsageRow({
			charged: CHARGED,
			task: "technical-interview",
			metric: answered,
			models: ELEVEN_MODELS,
		});
		const prices = pricesFor("claude-haiku-5-5");

		expect(row).toMatchObject({
			task: "technical-interview",
			provider: "anthropic",
			model: "claude-haiku-5-5",
			inputTokens: 1_000,
			outputTokens: 300,
			cacheWriteTokens: 2_000,
			cacheReadTokens: 9_000,
			audioMs: 0,
			characters: 0,
			inputPrice: prices.input,
			cacheReadPrice: prices.cacheRead,
		});
		// (1,000 × 0.1 + 300 × 0.5 + 2,000 × 0.125 + 9,000 × 0.01) / 1,000,000 = $0.00059
		expect(row?.costUsd).toBeCloseTo(0.00059, 12);
	});

	it("has no row for LiveKit's metric of Claude, which Anthropic's report replaces", () => {
		expect(
			buildUsageRow({
				charged: CHARGED,
				task: "screening-interview",
				metric: cancelled,
				models: ELEVEN_MODELS,
			}),
		).toBeNull();
	});

	it("charges a long prompt on Haiku at its higher prices, cached tokens counted", () => {
		const row = buildUsageRow({
			charged: CHARGED,
			task: "screening-interview",
			metric: {
				...answered,
				tokens: {
					inputTokens: 1,
					outputTokens: 0,
					cacheWriteTokens: 0,
					cacheReadTokens: 100_000,
				},
			},
			models: ELEVEN_MODELS,
		});

		// 1 + 100,000 = 100,001 prompt tokens, over the 100,000 where the higher prices start.
		expect(row).toMatchObject({ inputPrice: 0.5, cacheReadPrice: 0.05, outputPrice: 2.5 });
	});

	it("charges Claude as the model the call runs on, at its prices", () => {
		const row = buildUsageRow({
			charged: CHARGED,
			task: "screening-interview",
			metric: answered,
			models: { ...ELEVEN_MODELS, llm: "claude-sonnet-5-5" },
		});

		expect(row).toMatchObject({
			model: "claude-sonnet-5-5",
			inputPrice: pricesFor("claude-sonnet-5-5").input,
		});
	});

	it("charges the characters text-to-speech spoke", () => {
		const row = buildUsageRow({
			charged: CHARGED,
			task: "screening-interview",
			metric: said,
			models: ELEVEN_MODELS,
		});

		// 250 / 1,000 × $0.04 = $0.01
		expect(row).toMatchObject({
			provider: "elevenlabs",
			model: "elevenlabs/eleven-v4-turbo",
			characters: 250,
			characterPrice: 0.04,
			audioMs: 0,
		});
		expect(row?.costUsd).toBeCloseTo(0.01, 12);
	});

	describe("on Gemini's text-to-speech, which bills tokens", () => {
		const models = { ...ELEVEN_MODELS, tts: "google/gemini-3.8-flash-tts" } as const;
		/** Google's report of one sentence: 28 tokens of text, 147 of audio. */
		const spoken = (timestamp: number): SpeechUsage => ({
			type: "speech_usage",
			timestamp,
			tokens: { inputTokens: 28, outputTokens: 147, cacheWriteTokens: 0, cacheReadTokens: 0 },
		});
		const rowOf = (metric: UsageReport) =>
			buildUsageRow({ charged: CHARGED, task: "screening-interview", metric, models });

		it("charges the tokens Google reports, at the price of the day", () => {
			// (28 × $0.50 + 147 × $9) / 1,000,000 = $0.001337
			expect(rowOf(spoken(Date.UTC(2026, 10, 2)))).toMatchObject({
				provider: "google",
				model: "google/gemini-3.8-flash-tts",
				inputTokens: 28,
				outputTokens: 147,
				inputPrice: 0.5,
				outputPrice: 9,
				characters: 0,
				costUsd: expect.closeTo(0.001337, 12),
			});
		});

		it("charges a sentence after the price rise at the new price", () => {
			// (28 × $1 + 147 × $18) / 1,000,000 = $0.002674
			expect(rowOf(spoken(Date.UTC(2027, 0, 1)))).toMatchObject({
				inputPrice: 1,
				outputPrice: 18,
				costUsd: expect.closeTo(0.002674, 12),
			});
		});

		it("has no row for LiveKit's metric, which would count the sentence again", () => {
			expect(rowOf(said)).toBeNull();
		});
	});

	it("has no row for a metric of no model we pay for", () => {
		expect(
			buildUsageRow({
				charged: CHARGED,
				task: "screening-interview",
				metric: turned,
				models: ELEVEN_MODELS,
			}),
		).toBeNull();
	});
});

describe("readChargedParty", () => {
	it("charges an application's calls to its job and the job's organisation", async () => {
		const seeded = seededApplication(FILE);

		expect(await readChargedParty(seeded.applicationId)).toEqual({
			orgId: seeded.orgId,
			jobId: seeded.jobId,
			applicationId: seeded.applicationId,
		});
	});

	it("has no one to charge for an application that is gone", async () => {
		const missing = ApplicationIdSchema.parse("9e8d7c6b-5a49-4382-9716-0f1e2d3c4b5a");

		await expect(readChargedParty(missing)).rejects.toThrow(`No application ${missing}`);
	});

	it("has no one to charge for an application whose job is gone", async () => {
		const seeded = seededApplication(FILE);
		// D1 keeps a job while it has applications; only a write past the foreign keys loses it.
		const sqlite = new DatabaseSync(FILE, { enableForeignKeyConstraints: false });
		sqlite.prepare("DELETE FROM jobs WHERE id = ?").run(seeded.jobId);
		sqlite.close();

		await expect(readChargedParty(seeded.applicationId)).rejects.toThrow(`No job ${seeded.jobId}`);
	});
});

describe("buildCallUsage", () => {
	it("records each metric's usage as it comes, and the job waits for it as it shuts down", async () => {
		const seeded = seededApplication(FILE);
		const { ctx, later } = job({ name: "screening-interview-1", people: [] });
		const charged = await readChargedParty(seeded.applicationId);
		const usage = buildCallUsage({
			ctx,
			charged,
			task: "screening-interview",
			models: ELEVEN_MODELS,
		});

		usage(heard);
		usage(turned);
		usage(answered);
		usage(said);
		await Promise.all(later.shutdown.map((callback) => callback()));

		const recorded = await models.usage.ofApplication(seeded.applicationId);
		expect(recorded.map((row) => row.model).sort()).toEqual([
			"claude-haiku-5-5",
			"elevenlabs/eleven-v4-turbo",
			"elevenlabs/scribe-v2-realtime",
		]);
		expect(recorded.every((row) => row.orgId === seeded.orgId)).toBe(true);
	});

	it("tries a row again after it fails, and records it once it goes through", async () => {
		const seeded = seededApplication(FILE);
		const { ctx, later } = job({ name: "screening-interview-2", people: [] });
		const charged = await readChargedParty(seeded.applicationId);
		// A job not there yet: the first attempt's foreign key refuses the row.
		const jobId = newJobId();
		const usage = buildCallUsage({
			ctx,
			charged: { ...charged, jobId },
			task: "screening-interview",
			models: ELEVEN_MODELS,
		});

		usage(said);
		// The first attempt has failed by now; the second comes 500 ms after it.
		await new Promise((resolve) => setTimeout(resolve, BEFORE_RETRY_MS));
		expect(await models.usage.ofApplication(seeded.applicationId)).toEqual([]);
		addJob({ id: jobId, orgId: seeded.orgId });
		await Promise.all(later.shutdown.map((callback) => callback()));

		expect(await models.usage.ofApplication(seeded.applicationId)).toEqual([
			expect.objectContaining({ jobId, model: "elevenlabs/eleven-v4-turbo" }),
		]);
	});

	it("logs a row it could not record after three attempts, and the call goes on", async () => {
		const error = vi.spyOn(log(), "error");
		const { ctx, later } = job({ name: "screening-interview-3", people: [] });
		// A job that is not there: the row's foreign key refuses it, each attempt.
		const orgId: OrgId = OrgIdSchema.parse("org_nowhere");
		const usage = buildCallUsage({
			ctx,
			charged: { ...CHARGED, orgId },
			task: "screening-interview",
			models: ELEVEN_MODELS,
		});

		usage(said);
		await Promise.all(later.shutdown.map((callback) => callback()));

		expect(error).toHaveBeenCalledOnce();
		expect(error).toHaveBeenCalledWith(
			expect.objectContaining({ model: "elevenlabs/eleven-v4-turbo" }),
			"could not record the call's usage",
		);
	});
});

describe("loadCallUsage", () => {
	it("records an interview's call on our pipeline, charged to its application", async () => {
		const seeded = seededApplication(FILE);
		const { ctx, later } = job({ name: "screening-interview-4", people: [] });
		const usage = await loadCallUsage(ctx, {
			task: "screening-interview",
			deployment: "main",
			applicationId: seeded.applicationId,
			interviewId: newInterviewId(),
			locale: "ar",
			voice: { kind: "pipeline", ...ELEVEN_MODELS },
			container: null,
			candidate: { name: "Galal" },
		});

		usage(heard);
		await Promise.all(later.shutdown.map((callback) => callback()));

		expect(await models.usage.ofApplication(seeded.applicationId)).toEqual([
			expect.objectContaining({
				orgId: seeded.orgId,
				task: "screening-interview",
				model: "elevenlabs/scribe-v2-realtime",
			}),
		]);
	});

	it("records nothing of an interview's call on a speech-to-speech model, charging no one", async () => {
		/** An application that is not there: reading who to charge would throw. */
		const applicationId = newApplicationId();
		const { ctx, later } = job({ name: "technical-interview-1", people: [] });
		const usage = await loadCallUsage(ctx, {
			task: "technical-interview",
			deployment: "main",
			applicationId,
			interviewId: newInterviewId(),
			locale: "en",
			voice: { kind: "live", voice: "cinder" },
			container: null,
			candidate: { name: null },
		});

		usage(heard);

		expect(later.shutdown).toEqual([]);
		expect(await models.usage.ofApplication(applicationId)).toEqual([]);
	});

	it("records nothing of a playground call, which no one is charged for", async () => {
		const { ctx, later } = job({ name: "playground-call-1", people: [] });
		const usage = await loadCallUsage(ctx, {
			task: "playground-call",
			deployment: "main",
			callId: PlaygroundCallIdSchema.parse("5d1c8e2a-3b4f-4a6d-9c7e-1f2a3b4c5d6e"),
			locale: "en",
			voice: { kind: "pipeline", ...ELEVEN_MODELS },
			container: null,
			caller: { name: "Galal" },
		});

		expect(usage(heard)).toBeUndefined();
		expect(later.shutdown).toEqual([]);
	});
});

/** How long to wait for a row's first attempt to fail, in ms: well before the retry at 500. */
const BEFORE_RETRY_MS = 100;

/** A draft job of the organisation, written straight into the database, with the id given. */
function addJob({ id, orgId }: { id: string; orgId: string }): void {
	const sqlite = new DatabaseSync(FILE);
	sqlite
		.prepare(
			"INSERT INTO jobs (id, org_id, code, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
		)
		.run(id, orgId, id.slice(0, CODE_LENGTH), "user_test", AT, AT);
	sqlite.close();
}

/** A job's code: seven characters, as jobs.code checks. */
const CODE_LENGTH = 7;
