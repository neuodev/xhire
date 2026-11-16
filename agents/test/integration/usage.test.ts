/**
 * A call's usage in the web's local D1 file, as agents/.env names it: an application seeded into
 * it for these tests alone, charged and recorded against, and taken out again after. Needs the
 * file migrated (`pnpm web migrate:local`).
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { log, type metrics } from "@livekit/agents";
import { removeApplication, type Seeded, seededApplication } from "@test/db";
import { job } from "@test/livekit";
import {
	ApplicationIdSchema,
	asJobId,
	newInterviewId,
	OrgIdSchema,
	PlaygroundCallIdSchema,
	type VoiceModels,
} from "@xhire/common";
import { afterAll, describe, expect, it, vi } from "vitest";

import { config } from "@/config";
import { models } from "@/database";
import {
	buildCallUsage,
	buildUsageRow,
	type LlmUsage,
	loadCallUsage,
	readChargedParty,
	type UsageReport,
} from "@/usage";

/** The agents workspace, which a relative D1_FILE is resolved from. */
const AGENTS = path.join(import.meta.dirname, "../..");

/** A call on the models that bill each way: by the minute, by the token and by the character. */
const ELEVEN_MODELS = {
	stt: "elevenlabs/scribe-v2-realtime",
	llm: "claude-haiku-5-5",
	tts: "elevenlabs/eleven-v4-turbo",
} as const satisfies VoiceModels;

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

/** The web's local D1 file, as agents/.env names it, resolved from agents/. */
function resolveLocalFile(): string {
	const settings = config.database();
	if (settings.kind !== "local") throw new Error("agents/.env should name a local D1_FILE");
	return path.resolve(AGENTS, settings.file);
}

/** The applications seeded here, each taken out after the tests. */
const seeded: Seeded[] = [];

/** A new application in the local file, taken out after the tests. */
function seed(): Seeded {
	const application = seededApplication(resolveLocalFile());
	seeded.push(application);
	return application;
}

afterAll(() => {
	for (const application of seeded) removeApplication(resolveLocalFile(), application);
});

describe("buildUsageRow", () => {
	it("prices each model by what it bills, and lets a metric of no model go", () => {
		const charged = {
			orgId: OrgIdSchema.parse("org_test"),
			jobId: asJobId("6b1f0c1e-2a4d-4c7e-9a3b-5d8e7f6a1b2c"),
			applicationId: ApplicationIdSchema.parse("0b6f3d2a-1c4e-4f7a-8b9c-2d3e4f5a6b7c"),
		};
		const row = (metric: UsageReport) =>
			buildUsageRow({ charged, task: "screening-interview", metric, models: ELEVEN_MODELS });

		expect(row(heard)).toMatchObject({ audioMs: 5_000, model: "elevenlabs/scribe-v2-realtime" });
		expect(row(answered)).toMatchObject({ inputTokens: 1_000, cacheWriteTokens: 2_000 });
		expect(row(said)).toMatchObject({ characters: 250, model: "elevenlabs/eleven-v4-turbo" });
		expect(row(turned)).toBeNull();
	});
});

describe("readChargedParty", () => {
	it("charges an application's calls to its job and the job's organisation", async () => {
		const application = seed();

		expect(await readChargedParty(application.applicationId)).toEqual({
			orgId: application.orgId,
			jobId: application.jobId,
			applicationId: application.applicationId,
		});
	});

	it("has no one to charge for an application that is gone", async () => {
		const missing = ApplicationIdSchema.parse("9e8d7c6b-5a49-4382-9716-0f1e2d3c4b5a");

		await expect(readChargedParty(missing)).rejects.toThrow(`No application ${missing}`);
	});

	it("has no one to charge for an application whose job is gone", async () => {
		const application = seed();
		// D1 keeps a job while it has applications; only a write past the foreign keys loses it.
		const sqlite = new DatabaseSync(resolveLocalFile(), { enableForeignKeyConstraints: false });
		sqlite.prepare("DELETE FROM jobs WHERE id = ?").run(application.jobId);
		sqlite.close();

		await expect(readChargedParty(application.applicationId)).rejects.toThrow(
			`No job ${application.jobId}`,
		);
	});
});

describe("buildCallUsage", () => {
	it("records each metric's usage in the local D1, and the job waits for it as it shuts down", async () => {
		const application = seed();
		const { ctx, later } = job({ name: "screening-interview-1", people: [] });
		const charged = await readChargedParty(application.applicationId);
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

		const recorded = await models.usage.ofApplication(application.applicationId);
		expect(recorded.map((row) => row.model).sort()).toEqual([
			"claude-haiku-5-5",
			"elevenlabs/eleven-v4-turbo",
			"elevenlabs/scribe-v2-realtime",
		]);
		expect(recorded.every((row) => row.task === "screening-interview")).toBe(true);
	});

	it("logs a row the local D1 refuses, and the call goes on", async () => {
		const error = vi.spyOn(log(), "error");
		const application = seed();
		const { ctx, later } = job({ name: "screening-interview-2", people: [] });
		const charged = await readChargedParty(application.applicationId);
		// A job that is not there: the row's foreign key refuses it.
		const usage = buildCallUsage({
			ctx,
			charged: { ...charged, jobId: asJobId("1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d") },
			task: "technical-interview",
			models: ELEVEN_MODELS,
		});

		usage(said);
		await Promise.all(later.shutdown.map((callback) => callback()));

		expect(error).toHaveBeenCalledWith(
			expect.objectContaining({ model: "elevenlabs/eleven-v4-turbo" }),
			"could not record the call's usage",
		);
	});
});

describe("loadCallUsage", () => {
	it("records an interview's call on our pipeline in the local D1, charged to its application", async () => {
		const application = seed();
		const { ctx, later } = job({ name: "screening-interview-3", people: [] });
		const usage = await loadCallUsage(ctx, {
			task: "screening-interview",
			deployment: "main",
			applicationId: application.applicationId,
			interviewId: newInterviewId(),
			locale: "ar",
			voice: { kind: "pipeline", ...ELEVEN_MODELS },
			container: null,
			candidate: { name: "Galal" },
		});

		usage(said);
		await Promise.all(later.shutdown.map((callback) => callback()));

		expect(await models.usage.ofApplication(application.applicationId)).toEqual([
			expect.objectContaining({ orgId: application.orgId, model: "elevenlabs/eleven-v4-turbo" }),
		]);
	});

	it("records nothing of a call on a speech-to-speech model", async () => {
		const application = seed();
		const { ctx, later } = job({ name: "technical-interview-1", people: [] });
		const usage = await loadCallUsage(ctx, {
			task: "technical-interview",
			deployment: "main",
			applicationId: application.applicationId,
			interviewId: newInterviewId(),
			locale: "en",
			voice: { kind: "realtime", voice: "cedar" },
			container: null,
			candidate: { name: null },
		});

		usage(heard);

		expect(later.shutdown).toEqual([]);
		expect(await models.usage.ofApplication(application.applicationId)).toEqual([]);
	});

	it("records nothing of a playground call, which no one is charged for", async () => {
		const { ctx, later } = job({ name: "playground-call-1", people: [] });
		const usage = await loadCallUsage(ctx, {
			task: "playground-call",
			deployment: "main",
			callId: PlaygroundCallIdSchema.parse(randomUUID()),
			locale: "en",
			voice: { kind: "pipeline", ...ELEVEN_MODELS },
			container: null,
			caller: { name: "Galal" },
		});

		usage(heard);

		expect(later.shutdown).toEqual([]);
	});
});
